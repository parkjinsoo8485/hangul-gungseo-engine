const { spawn, execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const http = require('http');

// Usage: node tools/record_vowel_verify.js <outDir> <char1,char2,...>
const outDir = process.argv[2] || 'C:/Users/user/.gemini/antigravity/brain/e484d3fa-3293-4630-9c5c-5a9112326426/verify_test';
const chars = (process.argv[3] || 'ㅕ,ㅖ,ㅑ,ㅒ').split(',').filter(Boolean);

const PORT = 9985 + Math.floor(Math.random() * 100);
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', [
    '--headless=new', '--disable-gpu',
    '--remote-debugging-port=' + PORT,
    '--window-size=1280,900',
    '--user-data-dir=' + process.env.TEMP + '/cdp_rec_v_' + PORT,
    'about:blank'
], { stdio: 'ignore' });

const get = u => new Promise((res, rej) => http.get(u, r => {
    let b = ''; r.on('data', d => b += d); r.on('end', () => res(b));
}).on('error', rej));
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
    fs.mkdirSync(outDir, { recursive: true });
    let list;
    for (let i = 0; i < 40; i++) {
        try { list = JSON.parse(await get('http://127.0.0.1:' + PORT + '/json/list')); if (list && list.length) break; } catch (e) {}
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
            const chk = await send('Runtime.evaluate', { expression: 'typeof Engine !== "undefined" && !!Engine.loadText', returnByValue: true });
            if (chk.result && chk.result.value) break;
        } catch (e) {}
        await sleep(200);
    }

    const evalJs = async expr => {
        const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
        if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
        return r.result.value;
    };

    // Enable guide + glyph overlay for visual inspection
    await evalJs(`
        const chkG = document.getElementById('chk-glyph'); if (chkG) chkG.checked = true;
        const chkC = document.getElementById('chk-centerline'); if (chkC) chkC.checked = true;
        Engine.stopDemo();
    `);

    const manifest = [];

    for (let ci = 0; ci < chars.length; ci++) {
        const ch = chars[ci];
        const charDir = path.join(outDir, `char_${String(ci).padStart(2, '0')}_${ch}`);
        fs.mkdirSync(charDir, { recursive: true });

        const info = await evalJs(`(() => {
            const inp = document.getElementById('char-input');
            if (inp) inp.value = '${ch}';
            Engine.loadText('${ch}');
            Engine.stopDemo();
            const svg = document.getElementById('calligraphy-svg');
            const r = svg.getBoundingClientRect();
            const jungIdxs = [];
            (Engine.strokeMeta || []).forEach((m, i) => { if (m && m.part === 'jung') jungIdxs.push(i); });
            return {
                clip: { x: r.left, y: r.top, width: r.width, height: r.height, scale: 1 },
                totalStrokes: Engine.strokes.length,
                jungIdxs
            };
        })()`);

        // 1. Capture initial guide view (all centerlines + stroke numbers)
        await sleep(120);
        const guideSnap = await send('Page.captureScreenshot', { format: 'png', clip: info.clip });
        fs.writeFileSync(path.join(charDir, '00_guide.png'), Buffer.from(guideSnap.data, 'base64'));

        // 2. Run live playDemo() and record frames
        await evalJs(`Engine.playDemo();`);
        const frames = [];
        const tStart = Date.now();
        let fIdx = 0;
        let midJungFrame = null;
        const targetJungIdx = info.jungIdxs.length ? info.jungIdxs[Math.floor(info.jungIdxs.length / 2)] : Math.floor(info.totalStrokes / 2);

        while (Date.now() - tStart < 15000) {
            const st = await evalJs(`({
                sIdx: Engine.currentStroke,
                isDemo: !!Engine.demoTimer || !!Engine.isPlayingDemo
            })`);
            const snap = await send('Page.captureScreenshot', { format: 'png', clip: info.clip });
            const fname = `frame_${String(fIdx).padStart(3, '0')}.png`;
            fs.writeFileSync(path.join(charDir, fname), Buffer.from(snap.data, 'base64'));
            frames.push({ fname, sIdx: st.sIdx });
            if (midJungFrame === null && st.sIdx >= targetJungIdx) {
                midJungFrame = fname;
            }
            fIdx++;
            if (!st.isDemo && fIdx > 10) break;
            if (fIdx >= 90) break;
            await sleep(80);
        }
        await evalJs(`Engine.stopDemo();`);

        const finalFrame = frames.length ? frames[frames.length - 1].fname : '00_guide.png';
        manifest.push({
            ch,
            dir: charDir,
            guide: '00_guide.png',
            mid: midJungFrame || frames[Math.floor(frames.length / 2)]?.fname || '00_guide.png',
            final: finalFrame,
            frameCount: frames.length,
            totalStrokes: info.totalStrokes,
            jungIdxs: info.jungIdxs
        });
        console.log(`Recorded '${ch}': ${frames.length} frames (strokes=${info.totalStrokes}, jung=${JSON.stringify(info.jungIdxs)})`);
    }

    fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));

    // Build animated WebP videos + single contact_sheet.png via Python PIL
    const pyScript = `
import json, os
from PIL import Image, ImageDraw

out_dir = r"${outDir.replace(/\\/g, '/')}"
manifest = json.load(open(os.path.join(out_dir, "manifest.json"), encoding="utf-8"))

tile_w, tile_h = 260, 260
cols = 3
rows = len(manifest)
header_h = 28
sheet = Image.new("RGB", (cols * tile_w, rows * (tile_h + header_h)), (245, 245, 245))
draw = ImageDraw.Draw(sheet)

for ri, item in enumerate(manifest):
    d = item["dir"]
    # 1. Create animated webp video from all frames
    frame_files = sorted([f for f in os.listdir(d) if f.startswith("frame_") and f.endswith(".png")])
    if frame_files:
        imgs = [Image.open(os.path.join(d, f)).convert("RGB").resize((360, 360), Image.Resampling.LANCZOS) for f in frame_files]
        imgs[0].save(os.path.join(out_dir, f"video_{ri:02d}_{item['ch']}.webp"), save_all=True, append_images=imgs[1:], duration=90, loop=0)

    # 2. Add 3 key tiles (Guide, Mid-Jung, Final) to contact sheet
    y0 = ri * (tile_h + header_h)
    labels = [f"{item['ch']} [Guide] ({item['totalStrokes']}s)", f"{item['ch']} [Mid-Jung]", f"{item['ch']} [Final]"]
    keys = [item["guide"], item["mid"], item["final"]]
    for ci, (lbl, kf) in enumerate(zip(labels, keys)):
        x0 = ci * tile_w
        im = Image.open(os.path.join(d, kf)).convert("RGB").resize((tile_w, tile_h), Image.Resampling.LANCZOS)
        sheet.paste(im, (x0, y0 + header_h))
        draw.rectangle([x0, y0, x0 + tile_w, y0 + header_h], fill=(30, 35, 45))
        draw.text((x0 + 8, y0 + 7), lbl, fill=(255, 255, 255))

sheet.save(os.path.join(out_dir, "contact_sheet.png"))
print("Saved contact_sheet.png and animated .webp videos to", out_dir)
`;
    const pyPath = path.join(outDir, 'make_sheet.py');
    fs.writeFileSync(pyPath, pyScript, 'utf8');
    execSync(`python "${pyPath}"`, { stdio: 'inherit' });

    ws.close();
    chrome.kill();
    process.exit(0);
}

main().catch(err => {
    console.error('Recorder error:', err);
    try { chrome.kill(); } catch (e) {}
    process.exit(1);
});
