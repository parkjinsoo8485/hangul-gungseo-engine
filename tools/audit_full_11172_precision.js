const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');

const WORKERS = 6;
const BASE_PORT = 9920;
const TOTAL = 11172;
const START_CODE = 0xAC00;

const ksxSet = new Set(fs.readFileSync('tools/ksx1001_2350.txt', 'utf8').trim().split(''));

const get = u => new Promise((res, rej) => http.get(u, r => {
    let b = ''; r.on('data', d => b += d); r.on('end', () => res(b));
}).on('error', rej));
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function runWorker(workerIdx, startOffset, endOffset) {
    const port = BASE_PORT + workerIdx;
    const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [
        '--headless=new', '--disable-gpu',
        '--remote-debugging-port=' + port,
        '--user-data-dir=' + process.env.TEMP + '/cdp_full_' + port,
        'about:blank'
    ], { stdio: 'ignore' });

    try {
        let list;
        for (let i = 0; i < 80; i++) {
            try { list = JSON.parse(await get('http://127.0.0.1:' + port + '/json/list')); if (list && list.length) break; } catch (e) {}
            await sleep(250);
        }
        const ws = new WebSocket(list.find(t => t.type === 'page').webSocketDebuggerUrl);
        let id = 1;
        const send = (m, p = {}) => new Promise((res, rej) => {
            const rid = id++;
            const f = ({ data }) => {
                const r = JSON.parse(data);
                if (r.id === rid) { ws.removeEventListener('message', f); if (r.error) rej(r.error); else res(r.result); }
            };
            ws.addEventListener('message', f);
            ws.send(JSON.stringify({ id: rid, method: m, params: p }));
        });
        await new Promise(r => ws.onopen = r);
        await send('Page.enable');
        await send('Network.setCacheDisabled', { cacheDisabled: true });
        await send('Page.navigate', { url: 'http://localhost:8080/index.html?t=' + Date.now() + '&w=' + workerIdx });

        for (let i = 0; i < 60; i++) {
            try {
                const chk = await send('Runtime.evaluate', { expression: 'typeof Engine !== "undefined" && !!Engine.buildGlyphData', returnByValue: true });
                if (chk.result && chk.result.value) break;
            } catch (e) {}
            await sleep(200);
        }

        const evalJs = async expr => {
            const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
            if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
            return r.result.value;
        };

        await evalJs(`
            const chk = document.getElementById('chk-glyph'); if (chk) chk.checked = true;
            Engine.stopDemo();
        `);

        const BATCH = 60;
        const results = [];
        for (let off = startOffset; off < endOffset; off += BATCH) {
            const cnt = Math.min(BATCH, endOffset - off);
            const batchRows = await evalJs(`(() => {
                const out = [];
                for (let k = 0; k < ${cnt}; k++) {
                    const code = ${START_CODE + off} + k;
                    const ch = String.fromCharCode(code);
                    const info = decomposeHangul(ch);
                    const vType = VOWEL_TYPE[info.jung] || 'V';
                    const hasJong = !!info.jong;

                    Engine.charCount = 1;
                    Engine.charsInfo = [info];
                    Engine.jamoEntries = WH.buildEntries(info, 0, vType, hasJong);
                    Engine.fitKey = null;
                    Engine.fitEntriesToGlyph();
                    Engine.entriesToRaw();
                    const flatRaw = Engine.rawCharStrokes.flat();
                    Engine.strokes = flatRaw.map(rawCtrl => buildProceduralStrokePoints(rawCtrl, Engine.styleParams));
                    Engine.buildGlyphData();

                    const g = Engine.glyphData;
                    if (!g) continue;
                    const R = g.R, W = g.W, H = g.H;
                    const ownerGrid = new Int16Array(W * H).fill(-1);
                    const pixCounts = new Int32Array(Engine.strokes.length);
                    for (let i = 0; i < g.idx.length; i++) {
                        const st = (g.key[i] / 4096) | 0;
                        ownerGrid[g.idx[i]] = st;
                        if (st >= 0 && st < pixCounts.length) pixCounts[st]++;
                    }

                    const defects = [];
                    const isDoubleCho = ['ㄲ','ㄸ','ㅃ','ㅆ','ㅉ'].includes(info.cho);
                    const isDoubleVertVowel = ['ㅐ','ㅒ','ㅔ','ㅖ'].includes(info.jung);
                    const minChoW = isDoubleVertVowel ? 30 : 38;
                    const choE = Engine.jamoEntries.find(e => e.part === 'cho');
                    if (isDoubleCho && vType === 'V' && choE && choE.fbox && choE.fbox[2] < minChoW) {
                        defects.push({ type: 'DOUBLE_CHO_SQUASHED', sev: 'critical', part: 'cho', detail: 'w=' + choE.fbox[2].toFixed(1) });
                    }

                    Engine.strokes.forEach((pts, sIdx) => {
                        const meta = Engine.strokeMeta[sIdx] || {};
                        const n = pts.length;
                        if (n === 0 || pixCounts[sIdx] < 80) {
                            defects.push({ type: 'ZERO_OR_TINY_PIX', sev: 'critical', s: sIdx + 1, part: meta.part, pix: pixCounts[sIdx] });
                            return;
                        }
                        let offInk = 0, stolenLater = 0, stolenEarlier = 0, crossPart = 0;
                        for (let i = 0; i < n; i++) {
                            const px = Math.round(pts[i][0] * R / 100), py = Math.round(pts[i][1] * R / 100);
                            const o = (px >= 0 && px < W && py >= 0 && py < H) ? ownerGrid[py * W + px] : -1;
                            if (o === -1) offInk++;
                            else if (o !== sIdx) {
                                const oPart = Engine.strokeMeta[o]?.part;
                                if (oPart !== meta.part) crossPart++;
                                else if (o > sIdx) stolenLater++;
                                else stolenEarlier++;
                            }
                        }
                        const offPct = offInk / n;
                        const laterPct = stolenLater / n;
                        const earlierPct = stolenEarlier / n;
                        const crossPct = crossPart / n;

                        if (crossPct >= 0.20) {
                            defects.push({ type: 'CROSS_PART_BLEED', sev: 'critical', s: sIdx + 1, part: meta.part, pct: Math.round(crossPct * 100) });
                        }
                        if (offPct >= 0.30) {
                            defects.push({ type: 'OFF_INK_STROKE', sev: 'critical', s: sIdx + 1, part: meta.part, pct: Math.round(offPct * 100) });
                        }
                        if (laterPct >= 0.25) {
                            defects.push({ type: 'STOLEN_BY_LATER', sev: 'major', s: sIdx + 1, part: meta.part, pct: Math.round(laterPct * 100) });
                        }
                        if (earlierPct >= 0.35) {
                            defects.push({ type: 'STOLEN_BY_EARLIER', sev: 'major', s: sIdx + 1, part: meta.part, pct: Math.round(earlierPct * 100) });
                        }
                    });

                    if (defects.length > 0) {
                        out.push({ ch, cho: info.cho, jung: info.jung, jong: info.jong || '', vType, defects });
                    }
                }
                return out;
            })()`);
            results.push(...batchRows);
        }

        ws.close();
        chrome.kill();
        return results;
    } catch (e) {
        try { chrome.kill(); } catch (_) {}
        throw e;
    }
}

async function main() {
    const t0 = Date.now();
    const chunk = Math.ceil(TOTAL / WORKERS);
    console.log(`Starting FULL 11,172-syllable R=360 Voronoi Precision Audit across ${WORKERS} parallel Chrome workers...`);

    const promises = [];
    for (let w = 0; w < WORKERS; w++) {
        const s = w * chunk;
        const e = Math.min(TOTAL, s + chunk);
        promises.push(runWorker(w, s, e).then(res => {
            console.log(`Worker ${w} (${s}..${e - 1}) done in ${((Date.now() - t0) / 1000).toFixed(1)}s — ${res.length} defect syllables`);
            return res;
        }));
    }

    const allDefectRows = (await Promise.all(promises)).flat();
    const elapsed = ((Date.now() - t0) / 1000).toFixed(1);

    const summarize = (rows, totalCount) => {
        const byType = {};
        const byCho = {};
        const byJung = {};
        const byPart = { cho: 0, jung: 0, jong: 0 };
        let criticalSyl = 0, majorOnlySyl = 0;

        for (const r of rows) {
            let hasCrit = false;
            const seenTypes = new Set();
            for (const d of r.defects) {
                if (d.sev === 'critical') hasCrit = true;
                if (!byType[d.type]) byType[d.type] = { strokes: 0, syllables: 0, samples: [] };
                byType[d.type].strokes++;
                if (!seenTypes.has(d.type)) {
                    seenTypes.add(d.type);
                    byType[d.type].syllables++;
                    if (byType[d.type].samples.length < 12) byType[d.type].samples.push(`${r.ch}(s${d.s||''})`);
                }
                if (d.part && byPart[d.part] !== undefined) byPart[d.part]++;
            }
            if (hasCrit) criticalSyl++; else majorOnlySyl++;
            byCho[r.cho] = (byCho[r.cho] || 0) + 1;
            byJung[r.jung] = (byJung[r.jung] || 0) + 1;
        }
        return {
            totalCount,
            defectSyllables: rows.length,
            passSyllables: totalCount - rows.length,
            passRate: +((totalCount - rows.length) / totalCount * 100).toFixed(2),
            criticalSyllables: criticalSyl,
            majorOnlySyllables: majorOnlySyl,
            byType,
            byPart,
            byCho,
            byJung
        };
    };

    const ksxRows = allDefectRows.filter(r => ksxSet.has(r.ch));
    const allSummary = summarize(allDefectRows, TOTAL);
    const ksxSummary = summarize(ksxRows, ksxSet.size);

    console.log('\n======================================================================');
    console.log(`  FULL 11,172-SYLLABLE R=360 VORONOI PRECISION AUDIT (${elapsed}s)`);
    console.log('======================================================================');
    console.log(`[전체 11,172자] 정상: ${allSummary.passSyllables} (${allSummary.passRate}%) | 결함: ${allSummary.defectSyllables} (Critical: ${allSummary.criticalSyllables}, Major: ${allSummary.majorOnlySyllables})`);
    console.log(`[상용  2,350자] 정상: ${ksxSummary.passSyllables} (${ksxSummary.passRate}%) | 결함: ${ksxSummary.defectSyllables} (Critical: ${ksxSummary.criticalSyllables}, Major: ${ksxSummary.majorOnlySyllables})`);

    console.log('\n--- 오류 유형별 (전체 11,172자) ---');
    for (const [t, v] of Object.entries(allSummary.byType)) {
        console.log(`  ${t.padEnd(20)} | 음절 ${String(v.syllables).padStart(4)} | 획 ${String(v.strokes).padStart(4)} | 예: ${v.samples.slice(0, 8).join(', ')}`);
    }
    console.log('\n--- 오류 유형별 (KS X 1001 상용 2,350자) ---');
    for (const [t, v] of Object.entries(ksxSummary.byType)) {
        console.log(`  ${t.padEnd(20)} | 음절 ${String(v.syllables).padStart(4)} | 획 ${String(v.strokes).padStart(4)} | 예: ${v.samples.slice(0, 8).join(', ')}`);
    }

    console.log('\n--- 초성별 결함 음절 수 (전체 / 상용) ---');
    const CHOS = ['ㄱ','ㄲ','ㄴ','ㄷ','ㄸ','ㄹ','ㅁ','ㅂ','ㅃ','ㅅ','ㅆ','ㅇ','ㅈ','ㅉ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'];
    console.log(CHOS.map(c => `${c}:${allSummary.byCho[c]||0}(${ksxSummary.byCho[c]||0})`).join('  '));

    console.log('\n--- 중성별 결함 음절 수 (전체 / 상용) ---');
    const JUNGS = ['ㅏ','ㅐ','ㅑ','ㅒ','ㅓ','ㅔ','ㅕ','ㅖ','ㅗ','ㅘ','ㅙ','ㅚ','ㅛ','ㅜ','ㅝ','ㅞ','ㅟ','ㅠ','ㅡ','ㅢ','ㅣ'];
    console.log(JUNGS.map(j => `${j}:${allSummary.byJung[j]||0}(${ksxSummary.byJung[j]||0})`).join('  '));

    fs.writeFileSync('tools/full_11172_voronoi_audit.json', JSON.stringify({
        timestamp: new Date().toISOString(),
        elapsedSeconds: Number(elapsed),
        allSummary,
        ksxSummary,
        ksxDefectRows: ksxRows,
        allDefectRows
    }, null, 2));
    console.log('\nSaved full report to tools/full_11172_voronoi_audit.json');
    process.exit(0);
}

main().catch(err => {
    console.error('Fatal audit error:', err);
    process.exit(1);
});
