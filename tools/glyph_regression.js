// Load after the engine in index.html. Only the test page's canvas is changed.
window.addEventListener('DOMContentLoaded', () => {
    const e = window.Engine;
    const result = [];
    const params = new URLSearchParams(location.search);
    const compare = params.has('compare');
    const reference = params.has('reference');
    const signatures = [];
    const start = Number(params.get('start'));
    const end = Number(params.get('end'));
    const batches = [];
    for (let i=start; i<end; i+=6) {
        batches.push(Array.from({length:Math.min(6,end-i)},(_,j)=>String.fromCharCode(0xac00+i+j)).join(''));
    }
    let tested = 0, strokes = 0;
    try {
        document.getElementById('chk-bg').checked = false;
        if (params.has('sample')) batches.push(params.get('sample'));
        for (const text of batches.length ? batches : ['왜웨웽뵀췐', '과되워위의', '닮읽값앉많', '넓곬핥읊싫넋', '괆웖왥', '갊팖홅삶', '회의']) {
            e.loadText(text);
            e.stopDemo();
            const g = e.glyphData;
            const ctx = document.getElementById('glyph-canvas').getContext('2d');
            const ref = document.createElement('canvas');
            ref.width = g.W;
            ref.height = g.R;
            const r = ref.getContext('2d', { willReadFrequently: true });
            r.textAlign = 'center';
            r.textBaseline = 'middle';
            r.font = 'normal ' + Math.round(g.R * .81) + 'px ' + e.styleParams.fontFamily;
            Array.from(text).forEach((c,i) => r.fillText(c,(i+.5)*g.R,g.R/2));
            const mask = r.getImageData(0,0,g.W,g.R).data;
            const counts = new Int32Array(e.strokes.length);
            for (let i=0; i<g.idx.length; i++) {
                const s = g.sid[i];
                counts[s]++;
                if (Math.floor((g.idx[i]%g.W)/g.R) !== e.strokeMeta[s].ci) result.push(text[e.strokeMeta[s].ci]+' cell '+s);
            }
            const balance = new Map();
            const jongIndex = new Map();
            e.strokeMeta.forEach((m,s) => {
                let group = m.ci + m.subPart;
                if (m.part === 'jong' && /[ㄳㄵㄶㄺㄻㄼㄽㄾㄿㅀㅄ]/.test(m.jongChar)) {
                    const n = jongIndex.get(m.ci) || 0;
                    jongIndex.set(m.ci,n+1);
                    group += n < (m.jongChar === 'ㅄ' ? 4 : /[ㄳㄵㄶ]/.test(m.jongChar) ? 1 : 3) ? 'L' : 'R';
                }
                balance.set(group,(balance.get(group)||0)+counts[s]-(e._glyphDataRawCounts[s]||0));
            });
            for (const [group,n] of balance) if (n) result.push(text[Number(group[0])]+' transfer '+group+' '+n);
            // Independently project each pixel onto the actual animation path.
            // Check intermediate canvas frames, including pixels scheduled for later strokes.
            let first = 0;
            const expected = new Uint8Array(g.W*g.R);
            let previous = 0;
            for (let s=0; s<counts.length; s++) {
                e.currentStroke = s;
                const cell = e.strokeMeta[s].ci;
                const pts = e.strokes[s];
                const xs = pts.map(p => (p[0]-cell*100)*g.R/100);
                const ys = pts.map(p => p[1]*g.R/100);
                const last = first+counts[s];
                const timing = new Int32Array(counts[s]);
                // Ascending blocks preserve first-point tie breaking. A block whose
                // box is no closer than the current best cannot improve it.
                const boxes=[];
                for (let lo=0; lo<pts.length; lo+=12) {
                    const hi=Math.min(lo+12,pts.length);
                    const bx=xs.slice(lo,hi), by=ys.slice(lo,hi);
                    boxes.push({lo,hi,x0:Math.min(...bx),x1:Math.max(...bx),
                        y0:Math.min(...by),y1:Math.max(...by)});
                }
                for (let i=first; i<last; i++) {
                    const x = g.idx[i]%g.W-cell*g.R, y = Math.floor(g.idx[i]/g.W);
                    let best = Infinity;
                    if (!reference) {
                        for (const b of boxes) {
                            const dx=Math.max(0,b.x0-x,x-b.x1);
                            const dy=Math.max(0,b.y0-y,y-b.y1);
                            if (dx*dx+dy*dy >= best) continue;
                            for (let j=b.lo; j<b.hi; j++) {
                                const d=(x-xs[j])**2+(y-ys[j])**2;
                                if (d<best) { best=d; timing[i-first]=j; }
                            }
                        }
                    }
                    if (reference || compare) {
                        let nearest=0, distance=Infinity;
                        for (let j=0; j<pts.length; j++) {
                            const d=(x-xs[j])**2+(y-ys[j])**2;
                            if (d<distance) { distance=d; nearest=j; }
                        }
                        if (reference) timing[i-first]=nearest;
                        else if (nearest!==timing[i-first]) throw Error(text+' projection '+s+' '+x+','+y);
                    }
                }
                let early=0, late=0;
                for (const fraction of [.25,.5,.75]) {
                    const step = Math.max(1,Math.floor((pts.length-1)*fraction));
                    e.currentStep=step;
                    e.updateActiveRender();
                    for (let i=first; i<last; i++) {
                        if (timing[i-first]<=step) expected[g.idx[i]]=g.a[i];
                    }
                    let actualHash=2166136261, expectedHash=2166136261;
                    const pixels=ctx.getImageData(cell*g.R,0,g.R,g.R).data;
                    for (let y=0; y<g.R; y++) {
                        const base=y*g.W+cell*g.R;
                        for (let x=0; x<g.R; x++) {
                            const actual=pixels[(y*g.R+x)*4+3];
                            if (compare || reference) {
                                actualHash=Math.imul(actualHash^actual,16777619);
                                expectedHash=Math.imul(expectedHash^expected[base+x],16777619);
                            }
                            if (actual>expected[base+x]) early++;
                            if (actual<expected[base+x]) late++;
                        }
                    }
                    if (compare || reference) signatures.push([s,step,actualHash>>>0,expectedHash>>>0].join(':'));
                }
                if (early || late) result.push(text[cell]+' strokeIndex='+s+' early='+early+' late='+late);
                for (let i=first; i<last; i++) expected[g.idx[i]]=g.a[i];
                first=last;
                e.currentStep = 4095;
                e.renderGlyphInk();
                const ci = e.strokeMeta[s].ci;
                const frame = ctx.getImageData(ci*g.R,0,g.R,g.R).data;
                let ink = 0;
                for (let i=3; i<frame.length; i+=4) if (frame[i]) ink++;
                if (!s || e.strokeMeta[s-1].ci !== ci) previous = 0;
                if (ink-previous !== counts[s] || !counts[s]) result.push(text[ci]+' stroke '+s+' delta '+(ink-previous)+' expected '+counts[s]);
                previous = ink;
            }
            const final = ctx.getImageData(0,0,g.W,g.R).data;
            const discrepancies = new Set();
            for (let i=3; i<mask.length; i+=4) {
                if (final[i] !== (mask[i]>=12 ? mask[i] : 0)) discrepancies.add(text[Math.floor(((i>>2)%g.W)/g.R)]+(mask[i]>=12?' missing':' leak'));
            }
            result.push(...discrepancies);
            tested += text.length;
            strokes += counts.length;
        }
        if (compare || reference) {
            if (signatures.length !== strokes*3) throw Error('incomplete frame signatures');
            result.unshift('MASK '+signatures.join(','));
        }
        result.push('DONE '+tested+' '+strokes);
    } catch (err) { result.push(String(err),err.stack); }
    document.body.textContent = result.join(' | ');
});
