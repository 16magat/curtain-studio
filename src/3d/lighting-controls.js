// The same light model drives the numeric fields, the draggable plan and WebGL.
(() => {
  "use strict";
  const fields=[
    ["x","Смещение, см"],["distance","Дистанция, см"],["height","Высота, см"],
    ["intensity","Мощность, %"],["temperature","Температура, K"],
    ["size","Размер, см"],["softness","Мягкость, %"]
  ];
  function create(model,onChange){
    const light=globalThis.Curtain3DLighting.create(model);
    const panel=$("studio-lighting-panel"),form=$("studio-lighting-fields");
    const reset=$("studio-lighting-reset"),buttons=[...panel.querySelectorAll("[data-light-temperature]")];
    const inputs={};
    let enabled=true;
    function sync(skip){
      const params=light.params();
      for(const [key] of fields)for(const input of Object.values(inputs[key]))
        if(input!==skip)input.value=params[key];
      for(const button of buttons)
        button.setAttribute("aria-pressed",String(Number(button.dataset.lightTemperature)===params.temperature));
    }
    function change(key,value,skip){
      if(!enabled)return;
      light.set(key,value);sync(skip);onChange();
    }
    for(const [key,label] of fields){
      const row=document.createElement("div");row.className="camera-field";
      const title=document.createElement("label");title.textContent=label;
      const slider=document.createElement("input"),number=document.createElement("input");
      slider.type="range";number.type="number";slider.id="light-"+key+"-range";number.id="light-"+key+"-number";
      title.htmlFor=number.id;
      for(const input of [slider,number]){
        input.setAttribute("aria-label",label);input.step=1;
        [input.min,input.max]=light.ranges()[key];
      }
      slider.addEventListener("input",()=>change(key,slider.valueAsNumber));
      number.addEventListener("input",()=>{
        if(Number.isFinite(number.valueAsNumber)&&number.validity.valid)change(key,number.valueAsNumber,number);
      });
      number.addEventListener("change",()=>change(key,number.valueAsNumber));
      number.addEventListener("keydown",e=>{if(e.key==="Enter")number.blur();});
      row.append(title,slider,number);form.append(row);inputs[key]={slider,number};
    }
    for(const button of buttons)button.onclick=()=>change("temperature",Number(button.dataset.lightTemperature));
    reset.onclick=()=>{if(enabled){light.reset();sync();onChange();}};
    panel.disabled=false;sync();
    function drawPlan(ctx,project,plan){
      const [x,y,z]=light.position(),target=light.pose().target,p=project(x,z),t=project(target[0],target[2]);
      const radius=light.params().size/2;
      const edge=project(x+radius,z);
      ctx.save();
      ctx.strokeStyle="#b68b20";ctx.lineWidth=1.5;ctx.setLineDash([4,4]);
      ctx.beginPath();ctx.moveTo(...p);ctx.lineTo(...t);ctx.stroke();ctx.setLineDash([]);
      ctx.beginPath();ctx.arc(...p,Math.max(12,Math.abs(edge[0]-p[0])),0,2*Math.PI);
      ctx.fillStyle="#f1bc4224";ctx.fill();ctx.stroke();
      ctx.translate(...p);ctx.rotate(Math.PI/4);ctx.fillStyle="#f3c249";
      ctx.fillRect(-8,-8,16,16);ctx.strokeRect(-8,-8,16,16);ctx.restore();
      plan.dataset.lightX=String(p[0]/plan.width);plan.dataset.lightY=String(p[1]/plan.height);
    }
    function drag(x,z){
      if(enabled){light.drag(x,z);sync();onChange();}
    }
    function disable(){enabled=false;panel.disabled=true;}
    function dispose(){
      disable();reset.onclick=null;
      for(const button of buttons){button.onclick=null;button.setAttribute("aria-pressed","false");}
      form.replaceChildren();
    }
    function restore(values){for(const [key] of fields)light.set(key,values[key]);sync();}
    return {params:light.params,restore,pose:light.pose,position:light.position,planBounds:light.planBounds,drag,drawPlan,disable,dispose};
  }
  globalThis.Curtain3DLightingControls={create};
})();
