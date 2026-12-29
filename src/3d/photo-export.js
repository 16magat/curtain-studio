// A full-resolution render of the camera only, using the existing GPU buffers.
(() => {
  "use strict";
  const formats={"image/png":"png","image/jpeg":"jpg","image/webp":"webp"};
  const resolutions=[1080,2048,3000];
  function filename(name,mime,size){
    const stem=name.trim().replace(/(?:\.(?:png|jpe?g|webp))+$/i,"")
      .replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g,"_").replace(/[. ]+$/g,"");
    return (stem||"curtain-3d")+"-"+size+"."+formats[mime];
  }
  async function encode(canvas,mime,quality){
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,mime,quality/100));
    if(!blob||blob.type!==mime||!blob.size)throw Error("Браузер не поддерживает выбранный формат.");
    const bytes=new Uint8Array(await blob.slice(0,12).arrayBuffer());
    const starts=(signature,offset=0)=>signature.every((v,i)=>bytes[i+offset]===v);
    if(!(mime==="image/png"?starts([137,80,78,71,13,10,26,10]):
      mime==="image/jpeg"?starts([255,216,255]):
        starts([82,73,70,70])&&starts([87,69,66,80],8)))
      throw Error("Получен неверный формат изображения.");
    return blob;
  }
  async function capture(canvas,render,size,mime,quality){
    if(!resolutions.includes(size)||!Object.hasOwn(formats,mime))throw Error("Неверные параметры экспорта.");
    quality=Math.max(10,Math.min(100,Number(quality)||95));
    const gl=canvas.getContext("webgl");
    if(!gl||gl.isContextLost())throw Error("Контекст WebGL недоступен.");
    const dims=gl.getParameter(gl.MAX_VIEWPORT_DIMS);
    if(size>Math.min(...dims,gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)))
      throw Error("Устройство не поддерживает это разрешение.");
    const w=canvas.width,h=canvas.height;
    const output=document.createElement("canvas");
    function checkedRender(){
      render();
      if(gl.isContextLost()||gl.getError()!==gl.NO_ERROR||
          gl.drawingBufferWidth!==canvas.width||gl.drawingBufferHeight!==canvas.height)
        throw Error("Не удалось отрисовать кадр WebGL. Выберите меньшее разрешение.");
    }
    try{
      try{
        // Resizing before rendering (not scaling the preview); all GPU geometry
        // and the shadow maps survive. Copy synchronously before restoring.
        if(w!==size||h!==size){canvas.width=canvas.height=size;}
        checkedRender();
        const pixel=new Uint8Array(4);
        // A lost/unallocated drawing buffer must not become a black download.
        // Real scenes may legitimately be dark, so use alpha as well as GL checks.
        gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
        if(gl.getError()!==gl.NO_ERROR||gl.isContextLost()||pixel[3]!==255)
          throw Error("Кадр WebGL не готов к экспорту.");
        output.width=output.height=size;
        const ctx=output.getContext("2d",{alpha:false});
        if(!ctx)throw Error("Недостаточно памяти для экспорта.");
        ctx.drawImage(canvas,0,0);
        if(output.width!==size||output.height!==size)throw Error("Неверный размер кадра.");
      }finally{
        if(canvas.width!==w||canvas.height!==h){
          canvas.width=w;canvas.height=h;
          checkedRender();
        }
      }
      return await encode(output,mime,quality);
    }finally{output.width=output.height=1;}
  }
  function download(blob,name){
    const url=URL.createObjectURL(blob),link=document.createElement("a");
    link.href=url;link.download=name;document.body.append(link);
    try{link.click();}finally{link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
  }
  globalThis.Curtain3DPhotoExport={capture,filename,download};
})();
