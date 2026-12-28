// Session-only studio light, in centimetres, percent and kelvin.
// One perspective shadow view covers the actual scene bounds.
(() => {
  "use strict";
  const G=globalThis.Curtain3DGeometry;
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
  const temperaturePresets=[3200,5000,6500];
  function temperature(k){
    // Approximate black-body RGB, white-balanced against 5000 K.
    function rgb(t){
      t=clamp(t,2700,7500)/100;
      return [
        t<=66?255:329.698727446*Math.pow(t-60,-.1332047592),
        t<=66?99.4708025861*Math.log(t)-161.1195681661:288.1221695283*Math.pow(t-60,-.0755148492),
        t>=66?255:138.5177312231*Math.log(t-10)-305.0447927307
      ].map(v=>clamp(v,0,255));
    }
    const neutral=rgb(5000), color=rgb(k).map((v,i)=>v/neutral[i]);
    return G.mul(color,1/Math.max(...color,1));
  }
  function create(model){
    const {min,max}=G.bounds(model.meshes),center=min.map((v,i)=>(v+max[i])/2);
    const span=max.map((v,i)=>v-min[i]),scale=Math.max(40,...span);
    const radius=Math.hypot(...span)/2;
    const minDistance=Math.max(30,Math.ceil(radius+5));
    const ranges={
      x:[-Math.ceil(scale),Math.ceil(scale)],distance:[minDistance,Math.max(minDistance+1,Math.ceil(scale*3))],
      height:[-Math.ceil(scale*.5),Math.ceil(span[1]+scale)],
      intensity:[0,200],temperature:[2700,7500],size:[1,150],softness:[0,100]
    };
    const defaults={
      x:Math.round(-scale*.55),distance:Math.max(minDistance,Math.round(scale*1.35)),
      height:Math.round(span[1]*.5+scale*.65),intensity:110,temperature:5000,size:65,softness:65
    };
    let values;
    function reset(){values={...defaults};}
    function set(key,value){
      if(!Object.hasOwn(ranges,key)||!Number.isFinite(value))return;
      values[key]=clamp(Math.round(value),...ranges[key]);
    }
    function position(){return [center[0]+values.x,min[1]+values.height,max[2]+values.distance];}
    function drag(x,z){
      set("x",x-center[0]);set("distance",z-max[2]);
    }
    function pose(){
      const eye=position(),forward=G.unit(G.sub(center,eye));
      const right=G.unit(G.cross(forward,[0,1,0])),up=G.cross(right,forward);
      let near=Infinity,far=0,ratio=0;
      for(const x of [min[0],max[0]])for(const y of [min[1],max[1]])for(const z of [min[2],max[2]]){
        const d=G.sub([x,y,z],eye),depth=G.dot(d,forward);
        near=Math.min(near,depth);far=Math.max(far,depth);
        ratio=Math.max(ratio,Math.abs(G.dot(d,right))/depth,Math.abs(G.dot(d,up))/depth);
      }
      return {eye,target:center.slice(),near:Math.max(.1,near*.85),far:far+Math.max(10,scale*.1),
        fov:2*Math.atan(Math.max(.05,ratio*1.1)),
        color:temperature(values.temperature), intensity:values.intensity/100,
        size:values.size,softness:values.softness/100,referenceDistance:scale*1.6};
    }
    function planBounds(){
      return {minX:center[0]+ranges.x[0],maxX:center[0]+ranges.x[1],
        minZ:min[2],maxZ:max[2]+ranges.distance[1]};
    }
    reset();
    return {set,reset,drag,position,pose,planBounds,ranges:()=>Object.fromEntries(
      Object.entries(ranges).map(([k,v])=>[k,v.slice()])),params:()=>({...values})};
  }
  globalThis.Curtain3DLighting={create,temperature,temperaturePresets};
})();
