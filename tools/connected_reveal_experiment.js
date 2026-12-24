// Experimental only: not integrated into main. Unresolved ownership is always diagnostic.
function connectedReveal({R,ci,P,K,pxX,pxY,pxA,owners,rawStep,pathX,pathY,starts}) {
  const pos = new Int32Array(R*R).fill(-1), out = Int16Array.from(rawStep), diagnostics=[];
  const ids=Array.from({length:K},()=>[]);
  for(let p=0;p<P;p++){const x=pxX[p]-ci*R,y=pxY[p];if(x<0||y<0||x>=R||y>=R)throw Error('out-of-cell');pos[y*R+x]=p;ids[owners[p]].push(p);if(!Number.isInteger(rawStep[p])||rawStep[p]<0||rawStep[p]>=4096)throw Error('bad step');}
  const INF=0x3fffffff;
  const neigh=(p,fn)=>{const x=pxX[p]-ci*R,y=pxY[p];for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){if(!dx&&!dy)continue;const xx=x+dx,yy=y+dy;if(xx>=0&&yy>=0&&xx<R&&yy<R){const q=pos[yy*R+xx];if(q>=0)fn(q)}}};
  for(let k=0;k<K;k++){
    const own=ids[k];if(!own.length)continue;let seed=-1,best=Infinity,last=0;
    for(const p of own){last=Math.max(last,rawStep[p]);if(pxA[p]<128)continue;const d=(pxX[p]-ci*R-pathX[starts[k]])**2+(pxY[p]-pathY[starts[k]])**2;if(d<best){best=d;seed=p}}
    if(seed<0){diagnostics.push({stroke:k,error:'NO_CORE'});continue;}
    const dist=new Int32Array(P).fill(INF), buckets=Array.from({length:last+1},()=>[]);
    dist[seed]=rawStep[seed];buckets[dist[seed]].push(seed);
    for(let t=dist[seed];t<=last;t++){const queue=buckets[t];for(let h=0;h<queue.length;h++){const p=queue[h];if(dist[p]!==t)continue;neigh(p,q=>{if(owners[q]>k||pxA[q]<128)return;const nt=Math.max(t,owners[q]===k?rawStep[q]:0);if(nt<dist[q]){dist[q]=nt;buckets[nt].push(q)}})}}
    let unresolved=0;for(const p of own){if(pxA[p]>=128){if(dist[p]===INF){unresolved++;out[p]=last}else out[p]=dist[p]}else{let gate=INF;neigh(p,q=>{if(owners[q]===k&&dist[q]!==INF)gate=Math.min(gate,dist[q])});out[p]=gate===INF?last:Math.max(rawStep[p],gate)}}
    if(unresolved)diagnostics.push({stroke:k,error:'DISJOINT_AT_COMPLETION',corePixels:unresolved});
  }
  return {steps:out,diagnostics};
}
if(typeof module!=='undefined')module.exports={connectedReveal};
