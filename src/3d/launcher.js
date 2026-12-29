// Only the small launcher is loaded in 2D. Classic local scripts also work on file://.
(() => {
  "use strict";
  const toggle=$("studio-toggle"), editor=$("editor-2d"), exportControls=$("editor-export");
  const studio=$("studio-3d"),preview=$("studio-preview"),status=$("studio-status");
  const notice=$("studio-notice"),buttons=[...studio.querySelectorAll("[data-camera-preset]")];
  let active=false, generation=0, loading=null, renderer=null, canvas=null, lossHandler=null, controls=null, lighting=null, room=null,roomControls=null;
  let output=null,sceneSnapshot=null,cloth=null,fabricControls=null;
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
      if(!globalThis.Curtain3DLightingControls)await script("src/3d/lighting-controls.js");
      if(!globalThis.Curtain3DCameraControls)await script("src/3d/camera-controls.js");
      if(!globalThis.Curtain3DSceneStore)await script("src/3d/scene-store.js");
      if(!globalThis.Curtain3DPhotoExport)await script("src/3d/photo-export.js");
      if(!globalThis.Curtain3DSceneControls)await script("src/3d/scene-controls.js");
      if(!globalThis.Curtain3DFabricSnapshot)await script("src/3d/fabric-snapshot.js");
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
      lighting?.disable();roomControls?.disable();
      output?.disable();fabricControls?.disable();
      status.textContent=err.message;
    }
  }
  function close() {
    active=false;++generation;
    output?.dispose();output=null;sceneSnapshot=null;
    releaseSession();
    studio.hidden=true;
    editor.hidden=exportControls.hidden=false;
    toggle.textContent="3D-студия";
    toggle.setAttribute("aria-expanded","false");
    enablePresets(false);
    status.textContent=notice.textContent="";
    toggle.focus();
  }
  function releaseSession(){
    fabricControls?.dispose();fabricControls=cloth=null;
    if(canvas&&lossHandler)canvas.removeEventListener("webglcontextlost",lossHandler);
    if(controls)controls.dispose();
    lighting?.dispose();lighting=null;
    roomControls?.dispose();roomControls=room=null;
    controls=null;
    if(renderer)renderer.dispose();
    renderer=canvas=lossHandler=null;
    preview.replaceChildren();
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
      install(globalThis.Curtain3DGeometry.snapshot(copy));
      output=globalThis.Curtain3DSceneControls.create({
        capture:()=>({
          layers:sceneSnapshot,camera:controls.capture(),light:lighting.params(),room:room.params(),
          extensions:cloth?{fabric:globalThis.Curtain3DFabricSnapshot.capture(cloth)}:{}
        }),
        restore:saved=>install(saved.layers,saved),
        exportPhoto:(size,mime,quality)=>globalThis.Curtain3DPhotoExport.capture(canvas,
          ()=>renderer.render(controls.capture(),lighting.pose()),size,mime,quality)
      });
    }catch(err){
      if(ticket!==generation)return;
      status.textContent=err.message;
      enablePresets(false);
      lighting?.disable();roomControls?.disable();controls?.disable();
    }
  }
  function install(snapshot,saved=null){
    // Validate and render a candidate before replacing the current studio.
    // 2D layers/history are not touched, even when a saved model differs.
    if(saved){
      saved=globalThis.Curtain3DSceneStore.validate(saved);
      snapshot=saved.layers;
    }
    const model=globalThis.Curtain3DGeometry.build(snapshot);
    // Optional #42 integration: the cloth module is loaded by its own launcher.
    // Keep room and light anchored to initial geometry, as the fabric editor does.
    const nextCloth=globalThis.Curtain3DFabricControls&&globalThis.Curtain3DFabric?.create(model,snapshot);
    const lightModel={...model,meshes:model.meshes.slice()};
    const nextRoom=globalThis.Curtain3DRoom.create(model,snapshot[1]);
    const nextCanvas=document.createElement("canvas");
    nextCanvas.width=nextCanvas.height=1080;
    nextCanvas.setAttribute("aria-label","Трёхмерная сцена окна");
    let nextRenderer;
    try{
      if(saved){
        nextRoom.setWall(saved.room.wall);nextRoom.setFloor(saved.room.floor);
        nextRoom.setSkirting(saved.room.skirting);nextRoom.setMode(saved.room.mode);
      }
      if(saved?.extensions.fabric){
        if(!nextCloth)throw Error("Для этой сцены требуется модуль ткани и складок.");
        globalThis.Curtain3DFabricSnapshot.restore(nextCloth,saved.extensions.fabric);
      }
      const camera=globalThis.Curtain3DCamera.create(model),light=globalThis.Curtain3DLighting.create(lightModel);
      if(saved){
        if(!camera.applyPose(saved.camera))throw Error("Некорректная камера сохранённой сцены.");
        for(const [key,value] of Object.entries(saved.light))light.set(key,value);
      }
      nextRenderer=globalThis.Curtain3DRenderer.create(nextCanvas,model,nextRoom);
      nextRenderer.render(camera.pose(),light.pose());
      const gl=nextCanvas.getContext("webgl");
      if(gl.isContextLost()||gl.getError()!==gl.NO_ERROR)throw Error("Не удалось восстановить сцену WebGL.");
    }catch(err){nextRenderer?.dispose();throw err;}

    releaseSession();
    sceneSnapshot=snapshot;room=nextRoom;renderer=nextRenderer;canvas=nextCanvas;cloth=nextCloth||null;
    notice.textContent="Пробная геометрия: каталожный фон или интерьер комнаты и однотонная вуаль вместо реальной ткани. "+
      "Размеры и положения перенесены в относительном масштабе (5 px = 1 см)."+
      (snapshot.some(o=>o.photo||o.exterior||o.texture)?
        " Загруженные фото, пейзаж и текстуры заменены демонстрационными материалами; в 2D они сохранены.":"");
    preview.replaceChildren(canvas);
    lossHandler=e=>{
      e.preventDefault();enablePresets(false);controls?.disable();
      lighting?.disable();roomControls?.disable();output?.disable();fabricControls?.disable();
      status.textContent="Контекст WebGL потерян. Вернитесь в 2D и откройте студию снова.";
    };
    canvas.addEventListener("webglcontextlost",lossHandler);
    lighting=globalThis.Curtain3DLightingControls.create(lightModel,()=>controls?.refresh());
    roomControls=globalThis.Curtain3DRoomControls.create(room,()=>controls?.refresh());
    controls=globalThis.Curtain3DCameraControls.create(model,renderCamera,lighting,room);
    if(cloth)fabricControls=globalThis.Curtain3DFabricControls.create(cloth,()=>{
      renderer.syncFabric();controls.fabricChanged();enablePresets(true);
    });
    status.textContent="";
    enablePresets(true);
    if(saved){lighting.restore(saved.light);controls.restore(saved.camera);}
    else controls.preset("front");
  }
  toggle.addEventListener("click",()=>active?close():open());
  for(const button of buttons)button.addEventListener("click",()=>controls?.preset(button.dataset.cameraPreset));
})();
