// Centimetres. A panel spans N complete periods. Depth is crest-to-trough.
(() => {
  "use strict";
  const G=globalThis.Curtain3DGeometry;
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
  const names=["veil","drape-left","drape-right"];
  const segments=32;
  // Slightly narrower troughs than crests. The analytic slope keeps highlights smooth.
  const wave=t=>.5*(1-Math.cos(t))+.08*(1-Math.cos(2*t));
  const slope=t=>.5*Math.sin(t)+.16*Math.sin(2*t);
  const samples=Array.from({length:segments+1},(_,i)=>wave(i*2*Math.PI/segments));
  const pitch=p=>p.width/p.count;
  function gather(p,depth=p.depth) {
    // Developed length / hung width, measured along the actual top edge.
    const dx=pitch(p)/segments;
    let length=0;
    for(let i=1;i<=segments;i++)length+=Math.hypot(dx,depth*(samples[i]-samples[i-1]));
    return length/pitch(p);
  }
  function limit(p){return Math.min(10,pitch(p)*.85);}
  function set(p,key,value){
    if(!Number.isFinite(value))return;
    if(key==="pitch")p.count=clamp(Math.round(p.width/Math.max(.1,value)),1,36);
    else if(key==="gather"){
      let lo=0,hi=limit(p);
      for(let i=0;i<20;i++){
        const mid=(hi+lo)/2;
        if(gather(p,mid)<value)lo=mid;else hi=mid;
      }
      p.depth=value<=1?0:hi;
    }else if(key==="count")p.count=clamp(Math.round(value),1,36);
    else if(key==="width")p.width=clamp(value,Math.min(.2,p.maxWidth),p.maxWidth);
    else if(key==="height")p.height=clamp(value,.2,432);
    else if(key==="depth")p.depth=value;
    else if(key==="transparency")p[key]=clamp(value,0,100);
    p.depth=clamp(p.depth,0,limit(p));
  }
  function surface(p,x,top,z){
    const nx=p.count*segments,ny=8;
    const vertices=new Float32Array(nx*ny*36);
    let offset=0;
    function point(i,j){
      const u=i/nx,v=j/ny,t=u*p.count*Math.PI*2;
      const dz=p.depth*wave(t),scale=1+.06*v*v;
      const dx=p.depth*slope(t)*2*Math.PI/pitch(p)*scale;
      const normal=G.unit([-dx,.12*v*dz/p.height,1]);
      return [x+u*p.width,top-v*p.height,z+dz*scale,...normal];
    }
    const row=j=>Array.from({length:nx+1},(_,i)=>point(i,j));
    let a=row(0);
    for(let j=1;j<=ny;j++){
      const b=row(j);
      for(let i=0;i<nx;i++){
        for(const v of [a[i],b[i],a[i+1],a[i+1],b[i],b[i+1]]){
          vertices.set(v,offset);offset+=6;
        }
      }
      a=b;
    }
    return vertices;
  }
  function create(model,layers){
    const source=layers[4].hidden||!layers[4].a?layers[5]:layers[4];
    const w=source.w*.2,h=source.h*.2,center=(source.x+source.w/2-540)*.2;
    const top=(540-source.y)*.2;
    const initial=model.meshes.some(m=>m.name==="veil");
    const fixed=model.meshes.filter(m=>m.name!=="veil");
    const z=G.bounds(fixed).max[2]+.7;
    const rod=layers[3], span=rod.w*.2, left=(rod.x-540)*.2;
    const defaults=names.map((name,i)=>{
      const width=i?span*.26:w;
      const p={name,width,maxWidth:i?span/2:432,height:h,count:i?5:clamp(Math.round(w/12),3,18),
        depth:i?4:3,visible:!i&&initial,color:i?"#aaaeb3":"#ffffff",
        transparency:i?0:Math.round(100-source.a*.88)};
      p.depth=Math.min(p.depth,limit(p));
      return p;
    });
    let panels;
    const cache=new Map();
    function reset(){panels=defaults.map(p=>({...p}));}
    function update(){
      const meshes=[];
      panels.forEach((p,i)=>{
        if(!p.visible||p.transparency===100)return;
        const x=i===0?center-p.width/2:i===1?left:left+span-p.width;
        const key=[p.width,p.height,p.count,p.depth].join("/");
        let entry=cache.get(p.name);
        if(entry?.key!==key){
          // Reserve the entire veil depth range so its edits never move a side.
          entry={key,vertices:surface(p,x,top,z+(i?11:0))};
          cache.set(p.name,entry);
        }
        meshes.push({name:p.name,vertices:entry.vertices,material:G.material(p.color,1-p.transparency/100,.015)});
      });
      model.meshes=[...fixed,...meshes];
      return meshes;
    }
    reset();update();
    return {get panels(){return panels;},reset,update};
  }
  globalThis.Curtain3DFabric={create,set,pitch,gather,limit};
})();
