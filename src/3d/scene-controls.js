// Scene manager stays independent of the 2D project/preset store and exports.
(() => {
  "use strict";
  function create(actions){
    const S=globalThis.Curtain3DSceneStore,E=globalThis.Curtain3DPhotoExport;
    const panel=document.createElement("fieldset");
    panel.className="camera-panel studio-output";
    panel.id="studio-output-panel";
    panel.innerHTML=`
      <legend>Сохранение и экспорт</legend>
      <label for="studio-scene-name">Название сцены</label>
      <input id="studio-scene-name" maxlength="80" placeholder="Например, Белая вуаль" />
      <div class="studio-output-buttons">
        <button type="button" id="studio-scene-save">Сохранить новую</button>
        <button type="button" id="studio-scene-update">Обновить</button>
      </div>
      <label for="studio-scene-list">Мои 3D-сцены</label>
      <select id="studio-scene-list"></select>
      <div class="studio-output-buttons">
        <button type="button" id="studio-scene-load">Открыть</button>
        <button type="button" id="studio-scene-rename">Переименовать</button>
        <button type="button" id="studio-scene-delete">Удалить</button>
      </div>
      <hr />
      <div class="studio-output-buttons">
        <label>Формат<select id="studio-photo-format">
          <option value="image/png">PNG</option><option value="image/jpeg">JPEG</option>
          <option value="image/webp">WebP</option>
        </select></label>
        <label>Разрешение<select id="studio-photo-size">
          <option value="1080">1080 × 1080</option><option value="2048">2048 × 2048</option>
          <option value="3000">3000 × 3000</option>
        </select></label>
      </div>
      <label id="studio-photo-quality-field" hidden>Качество <output id="studio-photo-quality-value">95%</output>
        <input id="studio-photo-quality" type="range" min="10" max="100" value="95" />
      </label>
      <button type="button" class="studio-photo-download" id="studio-photo-download">↓ Скачать фото</button>
      <p id="studio-output-status" role="status"></p>`;
    $("studio-preview").closest(".studio-view").append(panel);
    const get=id=>panel.querySelector("#studio-"+id);
    const title=get("scene-name"),list=get("scene-list"),status=get("output-status");
    const format=get("photo-format"),size=get("photo-size"),quality=get("photo-quality"),download=get("photo-download");
    const management=["update","load","rename","delete"].map(k=>get("scene-"+k));
    let disposed=false,enabled=true,busy=false;
    const store=()=>S.create(localStorage);
    function message(text){if(!disposed)status.textContent=text;}
    function error(err){message(err?.name==="QuotaExceededError"||err?.name==="SecurityError"?
      "Хранилище недоступно или заполнено. Сохранённые сцены не изменены.":err?.message||"Операция не выполнена.");}
    function buttons(){for(const b of management)b.disabled=!list.value||busy;}
    function refresh(selected=list.value){
      const names=store().list();
      const option=document.createElement("option");option.value="";option.textContent="Выберите сцену";
      list.replaceChildren(option);
      for(const value of names){const o=document.createElement("option");o.value=o.textContent=value;list.append(o);}
      list.value=names.includes(selected)?selected:"";buttons();
    }
    function run(fn){
      if(!enabled||busy)return;
      try{fn();}catch(err){error(err);}
    }
    list.onchange=()=>{if(list.value)title.value=list.value;buttons();};
    get("scene-save").onclick=()=>run(()=>{
      const value=S.name(title.value);
      const existing=store().list().find(n=>n.toLocaleLowerCase()===value.toLocaleLowerCase());
      if(existing&&!confirm("Перезаписать сцену «"+existing+"»?"))return;
      store().save(value,actions.capture(),!!existing);title.value=value;refresh(value);
      message("Сцена сохранена.");
    });
    get("scene-update").onclick=()=>run(()=>{
      if(!confirm("Обновить сцену «"+list.value+"»?"))return;
      const value=store().save(list.value,actions.capture(),true);title.value=value;refresh(value);
      message("Сцена обновлена.");
    });
    get("scene-load").onclick=()=>run(()=>{
      const value=store().get(list.value);actions.restore(value.scene);title.value=value.name;
      message("Сцена открыта.");
    });
    get("scene-rename").onclick=()=>run(()=>{
      const value=store().rename(list.value,title.value);title.value=value;refresh(value);
      message("Название изменено.");
    });
    get("scene-delete").onclick=()=>run(()=>{
      if(!confirm("Удалить сцену «"+list.value+"»?"))return;
      store().remove(list.value);title.value="";refresh("");message("Сцена удалена.");
    });
    function updateFormat(){
      get("photo-quality-field").hidden=format.value==="image/png";
      get("photo-quality-value").value=quality.value+"%";
    }
    format.onchange=quality.oninput=updateFormat;
    download.onclick=async()=>{
      if(!enabled||busy)return;
      busy=true;download.disabled=true;get("scene-save").disabled=true;buttons();
      message("Подготовка фотографии…");
      try{
        const mime=format.value,resolution=Number(size.value),filename=E.filename(title.value,mime,resolution);
        const blob=await actions.exportPhoto(resolution,mime,quality.value);
        if(!disposed&&enabled){E.download(blob,filename);message("Фото готово: "+resolution+" × "+resolution+" px.");}
      }catch(err){error(err);}
      finally{
        busy=false;
        if(!disposed){download.disabled=false;get("scene-save").disabled=false;buttons();}
      }
    };
    updateFormat();buttons();
    try{refresh();}catch(err){error(err);}
    return {disable(){enabled=false;panel.disabled=true;},dispose(){disposed=true;panel.remove();}};
  }
  globalThis.Curtain3DSceneControls={create};
})();
