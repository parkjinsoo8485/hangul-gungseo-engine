const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');

const PORT = 9981;
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [
    '--headless=new', '--disable-gpu',
    '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + process.env.TEMP + '/cdp_v21_' + PORT,
    'about:blank'
], { stdio: 'ignore' });

const get = u => new Promise((res, rej) => http.get(u, r => {
    let b = ''; r.on('data', d => b += d); r.on('end', () => res(b));
}).on('error', rej));
const sleep = ms => new Promise(r => setTimeout(r, ms));

const ALL_21_VOWELS = ['ㅏ','ㅐ','ㅑ','ㅒ','ㅓ','ㅔ','ㅕ','ㅖ','ㅗ','ㅘ','ㅙ','ㅚ','ㅛ','ㅜ','ㅝ','ㅞ','ㅟ','ㅠ','ㅡ','ㅢ','ㅣ'];

async function main() {
    let list;
    for (let i = 0; i < 40; i++) {
        try {
            list = JSON.parse(await get('http://127.0.0.1:' + PORT + '/json/list'));
            if (list && list.length) break;
        } catch (e) {}
        await sleep(250);
    }
    const ws = new WebSocket(list.find(t => t.type === 'page').webSocketDebuggerUrl);
    let id = 1;
    const send = (m, p = {}) => new Promise((res, rej) => {
        const reqId = id++;
        const onMsg = ({ data }) => {
            const r = JSON.parse(data);
            if (r.id === reqId) {
                ws.removeEventListener('message', onMsg);
                if (r.error) rej(r.error); else res(r.result);
            }
        };
        ws.addEventListener('message', onMsg);
        ws.send(JSON.stringify({ id: reqId, method: m, params: p }));
    });
    await new Promise(r => ws.onopen = r);
    await send('Page.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Page.navigate', { url: 'http://localhost:8080/index.html?t=' + Date.now() });

    for (let i = 0; i < 60; i++) {
        try {
            const chk = await send('Runtime.evaluate', { expression: 'typeof Engine !== "undefined" && !!Engine.fitEntriesToGlyph', returnByValue: true });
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
        window.__auditCanvas = document.createElement('canvas');
        window.__auditCanvas.width = 150;
        window.__auditCanvas.height = 150;
        window.__auditCtx = window.__auditCanvas.getContext('2d', { willReadFrequently: true });
        Engine.stopDemo();
    `);

    const TOTAL = 11172;
    const START_CODE = 0xAC00;
    const BATCH = 300;
    const t0 = Date.now();

    const perVowel = {};
    for (const v of ALL_21_VOWELS) {
        perVowel[v] = {
            vowel: v,
            total: 0,
            noJongTotal: 0,
            hasJongTotal: 0,
            syllablesWithDefect: 0,
            noJongDefects: 0,
            hasJongDefects: 0,
            jungLowInk: 0,       // jung stroke untrimmed onInk(r=2) < 70%
            jungStrictInk: 0,    // jung stroke trimmed onInk(r=3) < 70%
            choLowInk: 0,        // cho stroke trimmed onInk(r=3) < 70%
            jongLowInk: 0,       // jong stroke trimmed onInk(r=3) < 70%
            choOvershoot: 0,     // cho crosses into jung
            jungJongOverlap: 0,  // jung crosses below jongY1 + 2.5
            jungTickOverlap: 0,  // for ㅕ,ㅖ,ㅑ,ㅒ,ㅛ,ㅠ: parallel double ticks/stems too close
            collapsedStroke: 0,  // arcLen < 2.0
            invalidCoord: 0,
            worstExamples: []    // top worst syllables
        };
    }

    for (let offset = 0; offset < TOTAL; offset += BATCH) {
        const count = Math.min(BATCH, TOTAL - offset);
        const batchData = await evalJs(`(() => {
            const R = 150, s = R / 100;
            const ff = Engine.styleParams.fontFamily;
            const ctx = window.__auditCtx;
            const rows = [];

            for (let k = 0; k < ${count}; k++) {
                const code = ${START_CODE + offset} + k;
                const ch = String.fromCharCode(code);
                const info = decomposeHangul(ch);
                const v = info.jung;
                const vType = VOWEL_TYPE[v] || 'V';
                const hasJong = !!info.jong;

                Engine.charCount = 1;
                Engine.charsInfo = [info];
                Engine.jamoEntries = WH.buildEntries(info, 0, vType, hasJong);
                Engine.fitKey = null;
                Engine.fitEntriesToGlyph();
                Engine.entriesToRaw();
                const flatRaw = Engine.rawCharStrokes.flat();
                Engine.strokes = flatRaw.map(rawCtrl => buildProceduralStrokePoints(rawCtrl, Engine.styleParams));

                // Render font at R=150
                ctx.clearRect(0, 0, R, R);
                ctx.fillStyle = '#000';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.font = 'normal ' + Math.round(R * 0.81) + 'px ' + ff;
                ctx.fillText(ch, R / 2, R / 2);
                const d = ctx.getImageData(0, 0, R, R).data;

                const jb = computeDynamicJamoBounds(d, 0, 1, R, info, vType, hasJong);

                const hitAt = (p, rad) => {
                    const px = Math.round(p[0] * s), py = Math.round(p[1] * s);
                    for (let dy = -rad; dy <= rad; dy++) {
                        for (let dx = -rad; dx <= rad; dx++) {
                            const x = px + dx, y = py + dy;
                            if (x >= 0 && x < R && y >= 0 && y < R && d[(y * R + x) * 4 + 3] > 50) return true;
                        }
                    }
                    return false;
                };

                let jungLowInk = 0, jungStrictInk = 0, choLowInk = 0, jongLowInk = 0;
                let choOvershoot = 0, jungJongOverlap = 0, collapsedStroke = 0, invalidCoord = 0;
                let minJungRatio = 100;
                let minOverallRatio = 100;
                const defectDetails = [];
                const jungStrokes = [];

                Engine.strokes.forEach((rawPts, sIdx) => {
                    const meta = Engine.strokeMeta[sIdx] || {};
                    const part = meta.part;
                    const len0 = rawPts.length;
                    if (len0 === 0) { invalidCoord++; defectDetails.push('ZERO_PTS:' + part + '#' + (sIdx+1)); return; }

                    let arcLen = 0;
                    for (let i = 0; i < len0; i++) {
                        const pt = rawPts[i];
                        if (isNaN(pt[0]) || isNaN(pt[1]) || pt[0] < -20 || pt[0] > 150 || pt[1] < -20 || pt[1] > 150) {
                            invalidCoord++;
                            defectDetails.push('BAD_COORD:' + part + '#' + (sIdx+1));
                            return;
                        }
                        if (i > 0) arcLen += Math.hypot(pt[0] - rawPts[i-1][0], pt[1] - rawPts[i-1][1]);
                    }
                    if (arcLen < 2.0) {
                        collapsedStroke++;
                        defectDetails.push('COLLAPSED:' + part + '#' + (sIdx+1) + '(' + arcLen.toFixed(1) + ')');
                    }

                    // Untrimmed r=2 on-ink (strict for short ticks/stems)
                    let onInk2 = 0;
                    for (let i = 0; i < len0; i++) if (hitAt(rawPts[i], 2)) onInk2++;
                    const ratio2 = Math.round((onInk2 / len0) * 1000) / 10;

                    // Trimmed r=3 on-ink (legacy comprehensive metric)
                    let iStart = 0;
                    const maxStartTrim = Math.floor(len0 * 0.22);
                    while (iStart < maxStartTrim && !hitAt(rawPts[iStart], 3)) iStart++;
                    let iEnd = len0 - 1;
                    const minEndTrim = Math.max(iStart + 4, Math.floor(len0 * 0.78));
                    while (iEnd > minEndTrim && !hitAt(rawPts[iEnd], 3)) iEnd--;
                    const pts3 = (iEnd - iStart + 1 >= Math.max(4, Math.floor(len0 * 0.70))) ? rawPts.slice(iStart, iEnd + 1) : rawPts;
                    let onInk3 = 0;
                    for (let i = 0; i < pts3.length; i++) if (hitAt(pts3[i], 3)) onInk3++;
                    const ratio3 = Math.round((onInk3 / pts3.length) * 1000) / 10;

                    if (ratio3 < minOverallRatio) minOverallRatio = ratio3;

                    if (part === 'jung') {
                        jungStrokes.push({ sIdx, pts: rawPts, ratio2, ratio3, arcLen });
                        if (ratio2 < minJungRatio) minJungRatio = ratio2;
                        if (ratio2 < 70) {
                            jungLowInk++;
                            defectDetails.push('JUNG_INK2:' + (sIdx+1) + '=' + ratio2 + '%');
                        }
                        if (ratio3 < 70) {
                            jungStrictInk++;
                            defectDetails.push('JUNG_INK3:' + (sIdx+1) + '=' + ratio3 + '%');
                        }
                        // Check jung penetrating into jong
                        if (hasJong && jb && jb.jongY1) {
                            const jongY1_100 = jb.jongY1 / s;
                            const maxY = Math.max(...rawPts.map(p => p[1]));
                            // For V/C vowels with right vertical stem, the right vertical stem can slightly descend near jongY1,
                            // whereas for H vowels (ㅗ,ㅛ,ㅜ,ㅠ,ㅡ), jung should NOT cross jongY1 + 2.5
                            const tol = (vType === 'H') ? 2.5 : 4.5;
                            if (maxY > jongY1_100 + tol) {
                                jungJongOverlap++;
                                defectDetails.push('JUNG_JONG:' + (sIdx+1) + '(maxY=' + maxY.toFixed(1) + '>jongY1=' + jongY1_100.toFixed(1) + ')');
                            }
                        }
                    } else if (part === 'cho') {
                        if (ratio3 < 70) {
                            choLowInk++;
                            defectDetails.push('CHO_INK3:' + (sIdx+1) + '=' + ratio3 + '%');
                        }
                        if (jb && (vType === 'V' || vType === 'C') && jb.splitX) {
                            const splitX100 = jb.splitX / s;
                            const maxX = Math.max(...rawPts.map(p => p[0]));
                            if (maxX > splitX100 + 4.5) {
                                choOvershoot++;
                                defectDetails.push('CHO_OVER_X:' + (sIdx+1) + '(' + maxX.toFixed(1) + '>' + splitX100.toFixed(1) + ')');
                            }
                        }
                    } else if (part === 'jong') {
                        if (ratio3 < 70) {
                            jongLowInk++;
                            defectDetails.push('JONG_INK3:' + (sIdx+1) + '=' + ratio3 + '%');
                        }
                    }
                });

                // Check double-tick / double-stem separation
                let jungTickOverlap = 0;
                if (v === 'ㅕ' || v === 'ㅖ' || v === 'ㅑ' || v === 'ㅒ') {
                    // Find horizontal ticks (dx > dy)
                    const hTicks = jungStrokes.filter(st => {
                        const xs = st.pts.map(p => p[0]), ys = st.pts.map(p => p[1]);
                        return (Math.max(...xs) - Math.min(...xs)) > (Math.max(...ys) - Math.min(...ys)) * 1.1;
                    });
                    if (hTicks.length >= 2) {
                        const y0 = hTicks[0].pts.reduce((a, p) => a + p[1], 0) / hTicks[0].pts.length;
                        const y1 = hTicks[1].pts.reduce((a, p) => a + p[1], 0) / hTicks[1].pts.length;
                        if (Math.abs(y1 - y0) < 4.5) {
                            jungTickOverlap++;
                            defectDetails.push('TICK_CLOSE:dy=' + Math.abs(y1 - y0).toFixed(1));
                        }
                    }
                } else if (v === 'ㅛ' || v === 'ㅠ') {
                    const vStems = jungStrokes.filter(st => {
                        const xs = st.pts.map(p => p[0]), ys = st.pts.map(p => p[1]);
                        return (Math.max(...ys) - Math.min(...ys)) > (Math.max(...xs) - Math.min(...xs)) * 1.0;
                    });
                    if (vStems.length >= 2) {
                        const x0 = vStems[0].pts.reduce((a, p) => a + p[0], 0) / vStems[0].pts.length;
                        const x1 = vStems[1].pts.reduce((a, p) => a + p[0], 0) / vStems[1].pts.length;
                        if (Math.abs(x1 - x0) < 5.0) {
                            jungTickOverlap++;
                            defectDetails.push('STEM_CLOSE:dx=' + Math.abs(x1 - x0).toFixed(1));
                        }
                    }
                }

                const hasDefect = (jungLowInk + jungStrictInk + choLowInk + jongLowInk + choOvershoot + jungJongOverlap + jungTickOverlap + collapsedStroke + invalidCoord) > 0;
                rows.push({
                    ch, v, hasJong, hasDefect,
                    jungLowInk, jungStrictInk, choLowInk, jongLowInk,
                    choOvershoot, jungJongOverlap, jungTickOverlap, collapsedStroke, invalidCoord,
                    minJungRatio, minOverallRatio,
                    defectDetails: hasDefect ? defectDetails.slice(0, 4) : null
                });
            }
            return rows;
        })()`);

        for (const r of batchData) {
            const st = perVowel[r.v];
            st.total++;
            if (r.hasJong) st.hasJongTotal++; else st.noJongTotal++;
            if (r.hasDefect) {
                st.syllablesWithDefect++;
                if (r.hasJong) st.hasJongDefects++; else st.noJongDefects++;
            }
            if (r.jungLowInk) st.jungLowInk++;
            if (r.jungStrictInk) st.jungStrictInk++;
            if (r.choLowInk) st.choLowInk++;
            if (r.jongLowInk) st.jongLowInk++;
            if (r.choOvershoot) st.choOvershoot++;
            if (r.jungJongOverlap) st.jungJongOverlap++;
            if (r.jungTickOverlap) st.jungTickOverlap++;
            if (r.collapsedStroke) st.collapsedStroke++;
            if (r.invalidCoord) st.invalidCoord++;

            if (r.hasDefect) {
                const score = (100 - r.minJungRatio) * 2 + (100 - r.minOverallRatio) + r.jungJongOverlap * 25 + r.jungTickOverlap * 30 + r.choOvershoot * 15;
                st.worstExamples.push({ ch: r.ch, hasJong: r.hasJong, score: Math.round(score), minJungRatio: r.minJungRatio, details: r.defectDetails });
            }
        }

        const done = offset + count;
        if (done % 1800 === 0 || done === TOTAL) {
            const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
            console.log(`Progress: ${done} / ${TOTAL} (${elapsed}s)`);
        }
    }

    // Sort worst examples and keep top 10 per vowel
    let grandTotalDefects = 0;
    let grandJungLowInk = 0;
    let grandJungStrictInk = 0;
    let grandJungJong = 0;
    let grandChoOver = 0;

    for (const v of ALL_21_VOWELS) {
        const st = perVowel[v];
        st.worstExamples.sort((a, b) => b.score - a.score);
        st.worstExamples = st.worstExamples.slice(0, 10);
        st.passRate = Number(((st.total - st.syllablesWithDefect) / st.total * 100).toFixed(2));
        grandTotalDefects += st.syllablesWithDefect;
        grandJungLowInk += st.jungLowInk;
        grandJungStrictInk += st.jungStrictInk;
        grandJungJong += st.jungJongOverlap;
        grandChoOver += st.choOvershoot;
    }

    const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
    console.log('\n=========================================================================================================');
    console.log(`  21-VOWEL FULL AUDIT (11,172 SYLLABLES) — Completed in ${elapsed}s`);
    console.log('=========================================================================================================');
    console.log('Vowel | Total | Defect(%)     | NoJong | HasJong | JungInk2 | JungInk3 | ChoInk | JongInk | ChoOver | JungJong | TickCls | Worst');
    console.log('------|-------|---------------|--------|---------|----------|----------|--------|---------|---------|----------|---------|------');
    for (const v of ALL_21_VOWELS) {
        const s = perVowel[v];
        const pct = (s.syllablesWithDefect / s.total * 100).toFixed(1);
        const worst = s.worstExamples.slice(0, 5).map(w => w.ch).join(',');
        console.log(
            `  ${v}   |  ${String(s.total).padStart(3)}  | ${String(s.syllablesWithDefect).padStart(4)} (${pct.padStart(5)}%) |  ${String(s.noJongDefects).padStart(4)}  |  ${String(s.hasJongDefects).padStart(5)}  |   ${String(s.jungLowInk).padStart(4)}   |   ${String(s.jungStrictInk).padStart(4)}   |  ${String(s.choLowInk).padStart(4)}  |  ${String(s.jongLowInk).padStart(5)}  |  ${String(s.choOvershoot).padStart(5)}  |   ${String(s.jungJongOverlap).padStart(5)}  |  ${String(s.jungTickOverlap).padStart(5)}  | ${worst}`
        );
    }
    console.log('---------------------------------------------------------------------------------------------------------');
    console.log(`TOTAL | 11172 | ${grandTotalDefects} (${(grandTotalDefects/11172*100).toFixed(2)}%) | JungInk2=${grandJungLowInk}, JungInk3=${grandJungStrictInk}, JungJong=${grandJungJong}, ChoOver=${grandChoOver}`);

    const outPath = process.argv[2] || 'tools/audit_21_vowels_report.json';
    fs.writeFileSync(outPath, JSON.stringify({
        timestamp: new Date().toISOString(),
        elapsedSeconds: Number(elapsed),
        summary: {
            total: 11172,
            totalDefects: grandTotalDefects,
            passRate: Number(((11172 - grandTotalDefects) / 11172 * 100).toFixed(2)),
            jungLowInk: grandJungLowInk,
            jungStrictInk: grandJungStrictInk,
            jungJongOverlap: grandJungJong,
            choOvershoot: grandChoOver
        },
        perVowel
    }, null, 2));
    console.log('Saved report to ' + outPath);

    ws.close();
    chrome.kill();
    process.exit(0);
}

main().catch(err => {
    console.error('Fatal error:', err);
    try { chrome.kill(); } catch (e) {}
    process.exit(1);
});
