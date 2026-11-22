const { spawn } = require('child_process');
const http = require('http');

// Automated Voronoi Ownership + Double-Consonant Audit Harness
// Automatically detects:
//  1) Unfilled stroke gaps / pixel theft (centerline points owned by a different stroke)
//  2) Double-consonant (ㄲ,ㄸ,ㅃ,ㅆ,ㅉ) box squashing / valley mis-split
//  3) Zero-pixel or tiny-pixel strokes
const PORT = 9998;
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [
    '--headless=new', '--disable-gpu',
    '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + process.env.TEMP + '/cdp_vharness_' + PORT,
    'about:blank'
], { stdio: 'ignore' });

const get = u => new Promise((res, rej) => http.get(u, r => {
    let b = ''; r.on('data', d => b += d); r.on('end', () => res(b));
}).on('error', rej));
const sleep = ms => new Promise(r => setTimeout(r, ms));

const TEST_SYLLABLES = [
    // ㅈ/ㅊ/ㅅ + V/H/C (trunk-branch junction coverage)
    '자','잔','잘','저','전','절','지','진','질','조','존','주','준','즈','즌','좌','쥐','줜',
    '차','찬','찰','처','천','철','치','친','칠','초','촌','추','춘','츠','츤','쳰','쳔',
    '사','산','살','서','선','설','시','신','실','소','손','수','순','스','슨','숸',
    // ALL 5 double consonants (ㄲ, ㄸ, ㅃ, ㅆ, ㅉ) across V/H/C + 받침
    '까','깐','깔','꺼','껀','껄','끼','낀','낄','꼬','꼰','꾸','꾼','끄','끈','뀍','꿘',
    '따','딴','딸','떠','떤','떨','띠','띤','띨','또','똔','뚜','뚠','뜨','뜬','뙌',
    '빠','빤','빨','뻐','뻔','뻘','삐','삔','삘','뽀','뽄','뿌','뿐','쁘','쁜','뽠','뿻',
    '싸','싼','쌀','써','썬','썰','씨','씬','씰','쏘','쏜','쑤','쑨','쓰','쓴','씍','쏵',
    '짜','짠','짤','쩌','쩐','쩔','찌','찐','찔','쪼','쫀','쭈','쭌','쯔','쯘','쪌','쪠'
];

(async () => {
    let list;
    for (let i = 0; i < 30; i++) {
        try { list = JSON.parse(await get('http://127.0.0.1:' + PORT + '/json/list')); if (list && list.length) break; } catch (e) {}
        await sleep(200);
    }
    const ws = new WebSocket(list.find(t => t.type === 'page').webSocketDebuggerUrl);
    let id = 1;
    const send = (m, p = {}) => new Promise((res, rej) => {
        const rid = id++;
        const f = ({ data }) => { const r = JSON.parse(data); if (r.id === rid) { ws.removeEventListener('message', f); res(r.result); } };
        ws.addEventListener('message', f);
        ws.send(JSON.stringify({ id: rid, method: m, params: p }));
    });
    await new Promise(r => ws.onopen = r);
    await send('Page.enable');
    await send('Network.setCacheDisabled', { cacheDisabled: true });
    await send('Page.navigate', { url: 'http://localhost:8080/index.html?t=' + Date.now() });
    await sleep(1500);

    const r = await send('Runtime.evaluate', {
        returnByValue: true,
        expression: `(() => {
            const defects = [];
            for (const ch of ${JSON.stringify(TEST_SYLLABLES)}) {
                Engine.loadText(ch); Engine.stopDemo();
                const g = Engine.glyphData;
                if (!g) continue;
                const R = g.R, W = g.W, H = g.H;
                const ownerGrid = new Int16Array(W * H).fill(-1);
                const pixCounts = new Int32Array(Engine.strokes.length);
                for (let k = 0; k < g.idx.length; k++) {
                    const st = (g.key[k] / 4096) | 0;
                    ownerGrid[g.idx[k]] = st;
                    if (st >= 0 && st < pixCounts.length) pixCounts[st]++;
                }
                const info = Engine.charsInfo[0];
                const choE = Engine.jamoEntries.find(e => e.part === 'cho');
                const isDoubleCho = ['ㄲ','ㄸ','ㅃ','ㅆ','ㅉ'].includes(info.cho);
                const isDoubleVertVowel = ['ㅐ','ㅒ','ㅔ','ㅖ'].includes(info.jung);
                const minChoW = isDoubleVertVowel ? 30 : 38;
                const vType = VOWEL_TYPE[info.jung] || 'V';
                if (isDoubleCho && vType === 'V' && choE && choE.fbox && choE.fbox[2] < minChoW) {
                    defects.push({ ch, type: 'DOUBLE_CHO_SQUASHED', choW: +choE.fbox[2].toFixed(1) });
                }
                Engine.strokes.forEach((pts, sIdx) => {
                    const meta = Engine.strokeMeta[sIdx] || {};
                    if (pixCounts[sIdx] < 100) {
                        defects.push({ ch, s: sIdx + 1, part: meta.part, type: 'TINY_OR_ZERO_PIX', pix: pixCounts[sIdx] });
                    }
                    let selfOwned = 0, stolenByLater = 0;
                    for (let i = 0; i < pts.length; i++) {
                        const px = Math.round(pts[i][0] * R / 100), py = Math.round(pts[i][1] * R / 100);
                        const o = (px >= 0 && px < W && py >= 0 && py < H) ? ownerGrid[py * W + px] : -1;
                        if (o === sIdx) selfOwned++;
                        else if (o > sIdx && Engine.strokeMeta[o]?.part === meta.part) stolenByLater++;
                    }
                    const selfPct = Math.round(selfOwned / Math.max(1, pts.length) * 100);
                    if (meta.part === 'cho' && selfPct < 55) {
                        defects.push({ ch, s: sIdx + 1, part: meta.part, type: 'CHO_STOLEN_OR_OFFINK', selfPct, stolenByLater });
                    }
                });
            }
            return defects;
        })()`
    });

    const defects = r.result.value || [];
    console.log(`\n=== AUTOMATED VORONOI & DOUBLE-CONSONANT HARNESS (${TEST_SYLLABLES.length} syllables) ===`);
    console.log(`Total defects: ${defects.length}`);
    defects.forEach(d => console.log(' ⚠️', JSON.stringify(d)));
    ws.close(); chrome.kill(); process.exit(defects.length === 0 ? 0 : 1);
})();
