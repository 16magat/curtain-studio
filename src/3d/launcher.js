// Only the small launcher is loaded in 2D. Classic local scripts also work on file://.
(() => {
  "use strict";
  const toggle=$("studio-toggle"), editor=$("editor-2d"), exportControls=$("editor-export");
  const studio=$("studio-3d"),preview=$("studio-preview"),status=$("studio-status");
  const notice=$("studio-notice"),front=$("studio-front"),side=$("studio-side");
  let active=false, generation=0, loading=null, renderer=null, canvas=null, lossHandler=null, controls=null;
  function script(path){
    return new Promise((resolve,reject)=>{
      const tag=document.createElement("script");
      tag.src=path;tag.onload=resolve;
      tag.onerror=()=>{tag.remove();reject(Error("Не удалось загрузить локальный модуль 3D."));};
      document.head.append(tag);
    });
  }
  function load(){
    if(!loading)loading=(async()=>{
      if(!globalThis.Curtain3DGeometry)await script("src/3d/geometry.js");
      if(!globalThis.Curtain3DRenderer)await script("src/3d/renderer.js");
      if(!globalThis.Curtain3DCamera)await script("src/3d/camera.js");
      if(!globalThis.Curtain3DCameraControls)await script("src/3d/camera-controls.js");
    })().catch(err=>{loading=null;throw err;});
    return loading;
  }
  function renderCamera(pose,degrees) {
    if(!renderer)return;
    try {
      renderer.render(pose);
      front.setAttribute("aria-pressed",String(degrees===0));
      side.setAttribute("aria-pressed",String(degrees===30));
    } catch(err) {
      front.disabled=side.disabled=true;
      controls?.disable();
      status.textContent=err.message;
    }
  }
  function close() {
    active=false;++generation;
    if(canvas&&lossHandler)canvas.removeEventListener("webglcontextlost",lossHandler);
    if(controls)controls.dispose();
    controls=null;
    if(renderer)renderer.dispose();
    renderer=canvas=lossHandler=null;
    preview.replaceChildren();
    studio.hidden=true;
    editor.hidden=exportControls.hidden=false;
    toggle.textContent="3D-студия";
    toggle.setAttribute("aria-expanded","false");
    front.disabled=side.disabled=true;
    status.textContent=notice.textContent="";
    toggle.focus();
  }
  async function open(){
    active=true;
    const ticket=++generation;
    // Freeze scalar settings immediately. Image references are only checked for presence.
    const copy=state.map(o=>({...o}));
    editor.hidden=exportControls.hidden=true;
    studio.hidden=false;
    toggle.textContent="Вернуться в 2D";
    toggle.setAttribute("aria-expanded","true");
    status.textContent="Загрузка 3D-студии…";
    front.disabled=side.disabled=true;
    try{
      await load();
      if(!active||ticket!==generation)return;
      const snapshot=globalThis.Curtain3DGeometry.snapshot(copy);
      const model=globalThis.Curtain3DGeometry.build(snapshot);
      notice.textContent="Пробная геометрия: белый фон и однотонная вуаль вместо реальной ткани. "+
        "Размеры и положения перенесены в относительном масштабе (5 px = 1 см)."+
        (snapshot.some(o=>o.photo||o.exterior||o.texture)?
          " Загруженные фото, пейзаж и текстуры заменены демонстрационными материалами; в 2D они сохранены.":"");
      canvas=document.createElement("canvas");
      canvas.width=canvas.height=1080;
      canvas.setAttribute("aria-label","Трёхмерная сцена окна");
      preview.replaceChildren(canvas);
      lossHandler=e=>{
        e.preventDefault();
        front.disabled=side.disabled=true;
        controls?.disable();
        status.textContent="Контекст WebGL потерян. Вернитесь в 2D и откройте студию снова.";
      };
      canvas.addEventListener("webglcontextlost",lossHandler);
      renderer=globalThis.Curtain3DRenderer.create(canvas,model);
      controls=globalThis.Curtain3DCameraControls.create(model,renderCamera);
      status.textContent="";
      front.disabled=side.disabled=false;
      controls.preset(0);
    }catch(err){
      if(ticket!==generation)return;
      status.textContent=err.message;
      front.disabled=side.disabled=true;
    }
  }
  toggle.addEventListener("click",()=>active?close():open());
  front.addEventListener("click",()=>controls?.preset(0));
  side.addEventListener("click",()=>controls?.preset(30));
})();
