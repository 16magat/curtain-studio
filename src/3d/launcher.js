// Only the small launcher is loaded in 2D. Classic local scripts also work on file://.
(() => {
  "use strict";
  const toggle=$("studio-toggle"), editor=$("editor-2d"), exportControls=$("editor-export");
  const studio=$("studio-3d"),preview=$("studio-preview"),status=$("studio-status");
  const notice=$("studio-notice"),buttons=[...studio.querySelectorAll("[data-camera-preset]")];
  let active=false, generation=0, loading=null, renderer=null, canvas=null, lossHandler=null, controls=null, lighting=null, fabrics=null,room=null,roomControls=null;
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
      if(!globalThis.Curtain3DLighting)await script("src/3d/lighting.js");
      if(!globalThis.Curtain3DShadows)await script("src/3d/shadows.js");
      if(!globalThis.Curtain3DRoomMaterials)await script("src/3d/room-materials.js");
      if(!globalThis.Curtain3DRoom)await script("src/3d/room.js");
      if(!globalThis.Curtain3DRoomControls)await script("src/3d/room-controls.js");
      if(!globalThis.Curtain3DRenderer)await script("src/3d/renderer.js");
      if(!globalThis.Curtain3DCamera)await script("src/3d/camera.js");
      if(!globalThis.Curtain3DCameraPresets)await script("src/3d/camera-presets.js");
      if(!globalThis.Curtain3DFabric)await script("src/3d/fabric.js");
      if(!globalThis.Curtain3DFabricControls)await script("src/3d/fabric-controls.js");
      if(!globalThis.Curtain3DLightingControls)await script("src/3d/lighting-controls.js");
      if(!globalThis.Curtain3DCameraControls)await script("src/3d/camera-controls.js");
    })().catch(err=>{loading=null;throw err;});
    return loading;
  }
  function enablePresets(enabled){
    for(const button of buttons){
      const available=enabled&&controls?.hasPreset(button.dataset.cameraPreset);
      button.disabled=!available;
      if(button.dataset.cameraPreset==="detail")
        button.title=enabled&&!available?"Включите вуаль или штору в 2D":"";
      if(!enabled)button.setAttribute("aria-pressed","false");
    }
  }
  function renderCamera(pose,preset) {
    if(!renderer)return;
    try {
      renderer.render(pose,lighting.pose());
      for(const button of buttons)button.setAttribute("aria-pressed",String(button.dataset.cameraPreset===preset));
    } catch(err) {
      enablePresets(false);
      controls?.disable();
      lighting?.disable();roomControls?.disable();fabrics?.disable();
      status.textContent=err.message;
    }
  }
  function close() {
    active=false;++generation;
    if(canvas&&lossHandler)canvas.removeEventListener("webglcontextlost",lossHandler);
    fabrics?.dispose();fabrics=null;
    if(controls)controls.dispose();
    lighting?.dispose();lighting=null;
    roomControls?.dispose();roomControls=room=null;
    controls=null;
    if(renderer)renderer.dispose();
    renderer=canvas=lossHandler=null;
    preview.replaceChildren();
    studio.hidden=true;
    editor.hidden=exportControls.hidden=false;
    toggle.textContent="3D-студия";
    toggle.setAttribute("aria-expanded","false");
    enablePresets(false);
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
    enablePresets(false);
    try{
      await load();
      if(!active||ticket!==generation)return;
      const snapshot=globalThis.Curtain3DGeometry.snapshot(copy);
      const model=globalThis.Curtain3DGeometry.build(snapshot);
      const cloth=globalThis.Curtain3DFabric.create(model,snapshot);
      notice.textContent="Пробная геометрия: каталожный фон или интерьер комнаты и однотонная вуаль вместо реальной ткани. "+
        "Размеры и положения перенесены в относительном масштабе (5 px = 1 см)."+
        (snapshot.some(o=>o.photo||o.exterior||o.texture)?
          " Загруженные фото, пейзаж и текстуры заменены демонстрационными материалами; в 2D они сохранены.":"");
      canvas=document.createElement("canvas");
      canvas.width=canvas.height=1080;
      canvas.setAttribute("aria-label","Трёхмерная сцена окна");
      preview.replaceChildren(canvas);
      lossHandler=e=>{
        e.preventDefault();
        enablePresets(false);
        controls?.disable();
        lighting?.disable();roomControls?.disable();fabrics?.disable();
        status.textContent="Контекст WebGL потерян. Вернитесь в 2D и откройте студию снова.";
      };
      canvas.addEventListener("webglcontextlost",lossHandler);
      room=globalThis.Curtain3DRoom.create(model,snapshot[1]);
      renderer=globalThis.Curtain3DRenderer.create(canvas,model,room);
      lighting=globalThis.Curtain3DLightingControls.create(model,()=>controls?.refresh());
      roomControls=globalThis.Curtain3DRoomControls.create(room,()=>controls?.refresh());
      controls=globalThis.Curtain3DCameraControls.create(model,renderCamera,lighting,room);
      fabrics=globalThis.Curtain3DFabricControls.create(cloth,()=>{
        renderer.syncFabric();
        controls.fabricChanged();
        enablePresets(true);
      });
      status.textContent="";
      enablePresets(true);
      controls.preset("front");
    }catch(err){
      if(ticket!==generation)return;
      status.textContent=err.message;
      enablePresets(false);
      lighting?.disable();roomControls?.disable();fabrics?.disable();controls?.disable();
    }
  }
  toggle.addEventListener("click",()=>active?close():open());
  for(const button of buttons)button.addEventListener("click",()=>controls?.preset(button.dataset.cameraPreset));
})();
