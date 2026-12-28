(() => {
  "use strict";
  const F=globalThis.Curtain3DFabric;
  const colors=[
    ["Белый","#ffffff"],["Светло-серый","#dadbde"],["Серебристый","#aaaeb3"],
    ["Песочный","#cfb99f"],["Графит","#383e42"],["Оливковый","#647448"]
  ];
  const fields=[
    ["width","Ширина, см"],["height","Высота, см"],["count","Складки"],
    ["pitch","Складка, см"],["depth","Глубина, см"],["gather","Сборка, ×"],
    ["transparency","Прозрачность, %"]
  ];
  function create(cloth,onChange){
    const panel=document.createElement("details");
    panel.className="camera-panel fabric-panel";
    panel.innerHTML=`
      <summary>Ткань и складки</summary>
      <fieldset>
        <div class="fabric-row">
          <select id="fabric-layer" aria-label="Полотно">
            <option>Вуаль</option><option>Левая штора</option><option>Правая штора</option>
          </select>
          <label><input id="fabric-visible" type="checkbox"> Показать</label>
        </div>
        <label><input id="fabric-link" type="checkbox"> Настраивать обе шторы</label>
        <div class="fabric-row">
          <select id="fabric-style" aria-label="Профиль складок">
            <option value="">Свои складки</option>
            <option value="0.12">Лёгкие</option><option value="0.32">Классические</option>
            <option value="0.62">Объёмные</option>
          </select>
          <button type="button" id="fabric-reset">Сбросить ткань</button>
        </div>
        <div class="fabric-row">
          <input type="color" id="fabric-color" aria-label="Цвет ткани">
          <input id="fabric-hex" aria-label="HEX ткани" maxlength="7">
          <select id="fabric-palette" aria-label="Палитра">
            <option value="">Свой цвет</option>
            ${colors.map(([name,color])=>`<option value="${color}">${name}</option>`).join("")}
          </select>
        </div>
        ${fields.map(([key,label])=>`<div class="camera-field">
          <label for="fabric-${key}">${label}</label>
          <input type="range" aria-label="${label}" id="fabric-${key}-range">
          <input type="number" id="fabric-${key}">
        </div>`).join("")}
        <small>Ширина складки задаёт ближайшее целое число складок. Сборка — отношение длины ткани к ширине полотна.</small>
      </fieldset>`;
    $("studio-camera-panel").before(panel);
    const el=key=>$("fabric-"+key);
    const selected=()=>cloth.panels[el("layer").selectedIndex];
    let frame=0;
    function sync(){
      const p=selected(),step=F.pitch(p);
      el("visible").checked=p.visible;
      el("link").disabled=p.name==="veil";
      el("color").value=el("hex").value=p.color;
      el("palette").value=colors.some(([,c])=>c===p.color)?p.color:"";
      el("style").value=["0.12","0.32","0.62"].find(v=>Math.abs(p.depth-step*v)<.001)||"";
      const ranges={width:[Math.min(.2,p.maxWidth),p.maxWidth,"any"],height:[.2,432,.1],count:[1,36,1],
        pitch:[p.width/36,p.width,"any"],depth:[0,F.limit(p),"any"],
        gather:[1,F.gather(p,F.limit(p)),"any"],transparency:[0,100,1]};
      for(const [key] of fields){
        const [min,max,increment]=ranges[key];
        const value=key==="pitch"?step:key==="gather"?F.gather(p):p[key];
        for(const input of [el(key),el(key+"-range")]){
          input.min=min;input.max=max;input.step=increment;
          input.value=Math.min(max,Math.max(min,+value.toFixed(2)));
        }
      }
    }
    function refresh(){
      sync();
      if(!frame)frame=requestAnimationFrame(()=>{
        frame=0;cloth.update();onChange();
      });
    }
    function edit(fn){
      const p=selected();
      fn(p);
      if(p.name!=="veil"&&el("link").checked){
        const other=cloth.panels[el("layer").selectedIndex===1?2:1];
        Object.assign(other,p,{name:other.name});
      }
      refresh();
    }
    el("layer").onchange=sync;
    el("visible").onchange=e=>edit(p=>p.visible=e.target.checked);
    el("link").onchange=e=>{if(e.target.checked)edit(()=>{});};
    el("style").onchange=e=>{
      if(e.target.value)edit(p=>F.set(p,"depth",F.pitch(p)*Number(e.target.value)));
    };
    for(const key of ["palette","color","hex"]){
      el(key)[key==="color"?"oninput":"onchange"]=e=>{
        const color=e.target.value.toLowerCase();
        if(/^#[a-f0-9]{6}$/.test(color))edit(p=>p.color=color);
        else sync();
      };
    }
    for(const [key] of fields){
      const change=e=>edit(p=>F.set(p,key,e.target.valueAsNumber));
      el(key).onchange=change;
      el(key+"-range").oninput=change;
    }
    el("reset").onclick=()=>{
      cloth.reset();el("link").checked=false;el("layer").selectedIndex=0;refresh();
    };
    function disable(){
      cancelAnimationFrame(frame);frame=0;panel.querySelector("fieldset").disabled=true;
    }
    sync();
    return {disable,dispose(){disable();panel.remove();}};
  }
  globalThis.Curtain3DFabricControls={create};
})();
