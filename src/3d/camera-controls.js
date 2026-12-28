// The plan and form edit the same camera model; neither can edit scene objects.
(() => {
  "use strict";
  const G=globalThis.Curtain3DGeometry,C=globalThis.Curtain3DCamera;
  const fields=[
    ["x","Смещение, см"],["distance","Дистанция, см"],["height","Высота, см"],
    ["yaw","Поворот, °"],["pitch","Наклон, °"],["focal","Фокус, мм"]
  ];
  function create(model,onRender,lighting,room){
    let camera=C.create(model),presets=globalThis.Curtain3DCameraPresets.create(model);
    const panel=$("studio-camera-panel"),form=$("studio-camera-fields"),
      container=$("studio-plan"),reset=$("studio-camera-reset");
    const plan=document.createElement("canvas");
    plan.width=620;plan.height=400;
    plan.setAttribute("aria-label","План сверху. Перетаскивайте камеру, цель и свет; также доступны числовые поля.");
    container.replaceChildren(plan);
    const ctx=plan.getContext("2d"),inputs={};
    let scale,offsetX,offsetY,bounds;
    function fitPlan(){
      const padding=25;
      bounds=camera.planBounds();
      if(lighting){
        const lb=lighting.planBounds();
        for(const k of ["minX","minZ"])bounds[k]=Math.min(bounds[k],lb[k]);
        for(const k of ["maxX","maxZ"])bounds[k]=Math.max(bounds[k],lb[k]);
      }
      scale=Math.min((plan.width-2*padding)/(bounds.maxX-bounds.minX),
        (plan.height-2*padding)/(bounds.maxZ-bounds.minZ));
      offsetX=(plan.width-(bounds.maxX-bounds.minX)*scale)/2;
      offsetY=(plan.height-(bounds.maxZ-bounds.minZ)*scale)/2;
    }
    fitPlan();
    const project=(x,z)=>[offsetX+(x-bounds.minX)*scale,offsetY+(z-bounds.minZ)*scale];
    const unproject=(x,y)=>[(x-offsetX)/scale+bounds.minX,(y-offsetY)/scale+bounds.minZ];
    let frame=0,enabled=true,drag=null,activePreset=null;
    const rounded=n=>Math.round(n*10)/10;
    for(const [key,label] of fields){
      const row=document.createElement("div");row.className="camera-field";
      const title=document.createElement("label");title.textContent=label;
      const slider=document.createElement("input"),number=document.createElement("input");
      slider.type="range";number.type="number";
      slider.id="camera-"+key+"-range";number.id="camera-"+key+"-number";
      title.htmlFor=number.id;
      slider.setAttribute("aria-label",label);number.setAttribute("aria-label",label);
      slider.step=number.step=key==="focal"?"1":"0.1";
      slider.addEventListener("input",()=>change(key,Number(slider.value)));
      number.addEventListener("input",()=>{
        const value=number.valueAsNumber,range=camera.ranges()[key];
        if(Number.isFinite(value)&&value>=range[0]&&value<=range[1])change(key,value,number);
      });
      number.addEventListener("change",()=>{
        if(Number.isFinite(number.valueAsNumber))change(key,number.valueAsNumber);
        else sync();
      });
      number.addEventListener("keydown",event=>{if(event.key==="Enter")number.blur();});
      row.append(title,slider,number);form.append(row);inputs[key]={slider,number};
    }
    function sync(skip){
      const values=camera.params(),ranges=camera.ranges();
      for(const [key] of fields){
        const {slider,number}=inputs[key];
        for(const input of [slider,number]){
          // Keep the UI endpoints reachable at the displayed precision.
          input.min=Math.floor(ranges[key][0]*10)/10;
          input.max=Math.ceil(ranges[key][1]*10)/10;
          if(input!==skip)input.value=rounded(values[key]);
        }
      }
    }
    function line(a,b,color,width=1){
      ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);
      ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
    }
    function footprint(meshes,color){
      if(!meshes.length)return;
      const {min,max}=G.bounds(meshes);
      const [x,y]=project(min[0],min[2]),[r,b]=project(max[0],max[2]);
      ctx.fillStyle=color;ctx.fillRect(x,y,Math.max(1,r-x),Math.max(2,b-y));
    }
    function drawPlan(){
      const {eye,target,fov}=camera.pose();
      const p=project(eye[0],eye[2]),t=project(target[0],target[2]);
      ctx.clearRect(0,0,plan.width,plan.height);
      ctx.fillStyle="#f7f8f6";ctx.fillRect(0,0,plan.width,plan.height);
      const grid=scale*50<18?100:50;
      for(let x=Math.ceil(bounds.minX/grid)*grid;x<=bounds.maxX;x+=grid)
        line(project(x,bounds.minZ),project(x,bounds.maxZ),"#e4e9e3");
      for(let z=Math.ceil(bounds.minZ/grid)*grid;z<=bounds.maxZ;z+=grid)
        line(project(bounds.minX,z),project(bounds.maxX,z),"#e4e9e3");
      room?.drawPlan(ctx,project);
      // Horizontal sensor-edge rays projected onto the top-down XZ plane;
      // elevation therefore changes the projected cone, as in real optics.
      const forward=G.unit(G.sub(target,eye)),right=G.unit(G.cross(forward,[0,1,0]));
      const horizontal=G.unit([forward[0],0,forward[2]]);
      const reach=Math.hypot(bounds.maxX-bounds.minX,bounds.maxZ-bounds.minZ)*2;
      const ray=sign=>{
        const dir=G.add(forward,G.mul(right,sign*Math.tan(fov/2)));
        return project(eye[0]+dir[0]*reach,eye[2]+dir[2]*reach);
      };
      ctx.beginPath();ctx.moveTo(...p);ctx.lineTo(...ray(-1));ctx.lineTo(...ray(1));ctx.closePath();
      ctx.fillStyle="#398e7819";ctx.fill();
      line(p,ray(-1),"#398e7860");line(p,ray(1),"#398e7860");
      footprint(model.meshes.filter(m=>m.name.startsWith("frame-")||m.name.startsWith("glass-")),"#98704e");
      footprint(model.meshes.filter(m=>m.name==="veil"||m.name.startsWith("drape-")),"#b7c7cf");
      lighting?.drawPlan(ctx,project,plan);
      ctx.setLineDash([6,5]);line(p,t,"#215748",1.5);ctx.setLineDash([]);
      // Direction arrow/camera icon, then independent target marker.
      const a=project(eye[0]+horizontal[0]*18/scale,eye[2]+horizontal[2]*18/scale);
      line(p,a,"#215748",3);
      ctx.save();ctx.translate(...p);
      ctx.rotate(Math.atan2(horizontal[0],-horizontal[2]));
      ctx.fillStyle="#215748";ctx.fillRect(-10,-7,20,14);
      ctx.fillRect(-5,-12,10,5);ctx.restore();
      ctx.beginPath();ctx.arc(...t,7,0,Math.PI*2);ctx.fillStyle="#fff";ctx.fill();
      ctx.strokeStyle="#d38540";ctx.lineWidth=2.5;ctx.stroke();
      line([t[0]-10,t[1]],[t[0]+10,t[1]],"#d38540",1.5);
      line([t[0],t[1]-10],[t[0],t[1]+10],"#d38540",1.5);
      for(const [name,point] of [["camera",p],["target",t]]){
        plan.dataset[name+"X"]=String(point[0]/plan.width);
        plan.dataset[name+"Y"]=String(point[1]/plan.height);
      }
    }
    function render(preset){
      if(!enabled)return;
      activePreset=preset;drawPlan();onRender(camera.pose(),preset);
    }
    function schedule(preset=null){
      if(!enabled)return;
      activePreset=preset;
      if(frame)return;
      frame=requestAnimationFrame(()=>{frame=0;render(activePreset);});
    }
    function change(key,value,skip){
      if(!enabled)return;
      camera.set(key,value);sync(skip);schedule();
    }
    function preset(id){
      if(!enabled||!camera.applyPose(presets.get(id)))return;
      cancelAnimationFrame(frame);frame=0;
      sync();render(id);
    }
    const pointer=e=>{
      const r=plan.getBoundingClientRect();
      return [(e.clientX-r.left)*plan.width/r.width,(e.clientY-r.top)*plan.height/r.height];
    };
    plan.addEventListener("pointerdown",e=>{
      if(!enabled||drag||e.button!==0)return;
      const p=pointer(e),pose=camera.pose();
      const points=[["camera",pose.eye],["target",pose.target]];
      if(lighting)points.push(["light",lighting.position()]);
      const markers=points.map(([key,v])=>{
        const center=project(v[0],v[2]);
        return {key,center,distance:Math.hypot(p[0]-center[0],p[1]-center[1])};
      }).sort((a,b)=>a.distance-b.distance);
      const nearest=markers[0];
      if(nearest.distance>Math.max(20,18*plan.width/plan.getBoundingClientRect().width))return;
      drag={id:e.pointerId,key:nearest.key,dx:nearest.center[0]-p[0],dy:nearest.center[1]-p[1]};
      plan.setPointerCapture(e.pointerId);e.preventDefault();
    });
    plan.addEventListener("pointermove",e=>{
      if(!enabled||!drag||drag.id!==e.pointerId)return;
      const [x,y]=pointer(e),[wx,wz]=unproject(x+drag.dx,y+drag.dy);
      if(drag.key==="light")lighting.drag(wx,wz);
      else{camera.drag(drag.key,wx,wz);sync();schedule();}
    });
    for(const event of ["pointerup","pointercancel","lostpointercapture"])
      plan.addEventListener(event,e=>{if(drag?.id===e.pointerId)drag=null;});
    reset.onclick=()=>preset("front");
    panel.disabled=false;
    function disable(){
      enabled=false;cancelAnimationFrame(frame);frame=0;drag=null;panel.disabled=true;
    }
    function dispose(){
      disable();reset.onclick=null;form.replaceChildren();container.replaceChildren();
    }
    function fabricChanged(){
      const old=camera.pose();
      presets=globalThis.Curtain3DCameraPresets.create(model);
      camera=C.create(model);
      camera.applyPose(old);fitPlan();
      if(activePreset==="detail"&&presets.has("detail"))preset("detail");
      else { sync();schedule(null); }
    }
    return {preset,fabricChanged,hasPreset:id=>presets.has(id),refresh:()=>schedule(activePreset),disable,dispose};
  }
  globalThis.Curtain3DCameraControls={create};
})();
