// Optional cloth settings adapter. Does not load or implement fabric geometry.
// Works with the independent fabric module once present in the studio.
(() => {
  "use strict";
  function capture(cloth){
    return {version:1,panels:cloth.panels.map(({name,width,height,count,depth,transparency,color,visible})=>
      ({name,width,height,count,depth,transparency,color,visible}))};
  }
  function restore(cloth,saved){
    const F=globalThis.Curtain3DFabric;
    if(saved.version!==1||saved.panels.length!==cloth.panels.length)
      throw Error("Несовместимые настройки ткани.");
    // Validate all panels first, preserving the geometry module's own limits.
    const panels=saved.panels.map((p,i)=>{
      const original=cloth.panels[i];
      if(p.name!==original.name||p.width>original.maxWidth||p.width<Math.min(.2,original.maxWidth)||
          p.depth>F.limit(p)+1e-8)throw Error("Некорректные размеры ткани.");
      return {...p};
    });
    panels.forEach((p,i)=>Object.assign(cloth.panels[i],p));
    cloth.update();
  }
  globalThis.Curtain3DFabricSnapshot={capture,restore};
})();
