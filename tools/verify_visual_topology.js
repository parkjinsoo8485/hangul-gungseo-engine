const fs=require('fs'),zlib=require('zlib');
const path=require('path');
const root=process.argv[2]||'.';
function pngAlpha(file){
 const b=fs.readFileSync(path.join(root,file));if(b.toString('hex',0,8)!=='89504e470d0a1a0a')throw Error('Not PNG');
 let w,h,depth,typ,interlace,parts=[];
 for(let i=8;i<b.length;){const n=b.readUInt32BE(i),t=b.toString('ascii',i+4,i+8),d=b.subarray(i+8,i+8+n);i+=12+n;if(t==='IHDR'){w=d.readUInt32BE(0);h=d.readUInt32BE(4);depth=d[8];typ=d[9];interlace=d[12];}else if(t==='IDAT')parts.push(d);else if(t==='IEND')break;}
 if(depth!==8||typ!==6||interlace!==0)throw Error('Expected noninterlaced RGBA8: '+file+' '+depth+'/'+typ+'/'+interlace);
 const raw=zlib.inflateSync(Buffer.concat(parts)), stride=w*4, out=new Uint8Array(w*h), p=new Uint8Array(stride), c=new Uint8Array(stride);
 const paeth=(a,b,c)=>{const q=a+b-c,pa=Math.abs(q-a),pb=Math.abs(q-b),pc=Math.abs(q-c); return pa<=pb&&pa<=pc?a:pb<=pc?b:c;};
 let k=0;for(let y=0;y<h;y++){const f=raw[k++];for(let x=0;x<stride;x++){const a=x>=4?c[x-4]:0,b=p[x],e=x>=4?p[x-4]:0;const v=f===0?0:f===1?a:f===2?b:f===3?((a+b)>>1):f===4?paeth(a,b,e):NaN;if(!Number.isFinite(v))throw Error('Invalid PNG filter');c[x]=(raw[k++]+v)&255;}for(let x=0;x<w;x++)out[y*w+x]=c[x*4+3]>=128?1:0;p.set(c);}
 return {w,h,a:out};
}
function components(a,w,h){const seen=new Uint8Array(a.length),q=new Int32Array(a.length),out=[];for(let i=0;i<a.length;i++){if(!a[i]||seen[i])continue;let n=0,end=1,x0=w,x1=0,y0=h,y1=0;q[0]=i;seen[i]=1;while(n<end){const k=q[n++],x=k%w,y=Math.floor(k/w);x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const xx=x+dx,yy=y+dy;if(xx<0||yy<0||xx>=w||yy>=h)continue;const j=yy*w+xx;if(a[j]&&!seen[j]){seen[j]=1;q[end++]=j;}}}out.push({area:n,bbox:[x0,y0,x1,y1]});}return out.sort((a,b)=>b.area-a.area);}
const manifest=JSON.parse(fs.readFileSync(path.join(root,'frames.json'),'utf8'));
const groups=new Map();for(const f of manifest){if(!groups.has(f.char))groups.set(f.char,[]);groups.get(f.char).push(f);}
const obs=[];for(const [glyph,frames] of groups){let prev,before,shape;for(const f of frames){const {w,h,a}=pngAlpha(f.file);if(!prev){prev=new Uint8Array(a.length);before=prev;shape=[w,h]}if(w!==shape[0]||h!==shape[1])throw Error('Changing geometry');const d=new Uint8Array(a.length);let lost=0;for(let i=0;i<a.length;i++){d[i]=a[i]&&!before[i]?1:0;lost+=prev[i]&&!a[i]?1:0;}const comps=components(d,w,h).filter(x=>x.area>=3);if((f.stroke===1&&comps.length>1)||lost||comps.length>1)obs.push({glyph,file:f.file,stroke:f.stroke,phase:f.phase,newInkComponents:comps.length,largest:comps.slice(0,8),lostPreviousPixels:lost,classification: f.stroke===1&&comps.length>1?'FIRST_STROKE_DISJOINT_REVIEW':lost?'PAST_INK_LOSS_REVIEW':'MULTIPLE_NEW_INK_REGIONS_REVIEW'});prev=a;if(f.phase===1)before=a;}}
console.log(JSON.stringify({status:'REVIEW_SIGNAL_ONLY',glyphs:groups.size,frames:manifest.length,observations:obs,notes:'Components of delta ink can be legitimately separated by already-painted intersections; review against independent stroke masks. Threshold alpha >=128 and min component area 3 used solely for triage; not a complete pass/fail test.'},null,2));
