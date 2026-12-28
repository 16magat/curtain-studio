// Camera model in world centimetres, angles in degrees, focal length in mm.
// 36 x 36 mm virtual square sensor. 3D object meshes are never modified.
(() => {
  "use strict";
  const G=globalThis.Curtain3DGeometry;
  const SENSOR_MM=36, MIN_CLEARANCE=18;
  const rad=d=>d*Math.PI/180, deg=r=>r*180/Math.PI;
  const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
  const fovFor=focal=>2*Math.atan(SENSOR_MM/(2*clamp(focal,24,120)));

  function create(model) {
    const {min,max}=G.bounds(model.meshes);
    const center=min.map((v,i)=>(v+max[i])/2),span=max.map((v,i)=>v-min[i]);
    const original=G.camera(model,0);
    const fitDistance=original.eye[2]-center[2];
    const xMax=Math.max(220,span[0]*.85,fitDistance*.56);
    const distanceMax=Math.max(550,fitDistance*1.65);
    const heightMin=-Math.max(100,span[1]*.45);
    const heightMax=span[1]+Math.max(130,span[1]*.65);
    const limits={
      x:[-xMax,xMax],distance:[MIN_CLEARANCE,distanceMax],
      height:[heightMin,heightMax],focal:[24,120]
    };
    let eye,target,focal;
    const valid=(v,fallback)=>Number.isFinite(v)?v:fallback;
    const inRange=(v,range)=>clamp(v,...range);
    function constrain(){
      eye=[
        center[0]+inRange(eye[0]-center[0],limits.x),
        min[1]+inRange(eye[1]-min[1],limits.height),
        max[2]+inRange(eye[2]-max[2],limits.distance)
      ];
      target=target.map((v,i)=>clamp(v,min[i],max[i]));
      focal=inRange(focal,limits.focal);
    }
    function reset(angle=0){
      const initial=G.camera(model,angle===30?30:0);
      eye=initial.eye.slice();target=initial.target.slice();focal=50;constrain();
    }
    // Atomic pose update for named views. Keep the existing safety limits
    // and leave all manual camera controls available afterwards.
    function applyPose(preset){
      const point=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
      if(!preset||!point(preset.eye)||!point(preset.target)||!Number.isFinite(preset.focal))return false;
      eye=preset.eye.slice();target=preset.target.slice();focal=preset.focal;
      constrain();return true;
    }
    function params(){
      const dx=target[0]-eye[0], dz=eye[2]-target[2];
      return {
        x:eye[0]-center[0],distance:eye[2]-max[2],height:eye[1]-min[1],
        yaw:deg(Math.atan2(dx,dz)),
        pitch:deg(Math.atan2(target[1]-eye[1],Math.hypot(dx,dz))),focal
      };
    }
    // Aim stays within the scene's bounding volume: no look-at singularity or
    // accidentally pointing the camera backwards. Angle limits depend on pose.
    function ranges(){
      const dz=eye[2]-target[2];
      const horizontal=Math.hypot(target[0]-eye[0],dz);
      return {
        ...limits,
        yaw:[deg(Math.atan2(min[0]-eye[0],dz)),deg(Math.atan2(max[0]-eye[0],dz))],
        pitch:[deg(Math.atan2(min[1]-eye[1],horizontal)),deg(Math.atan2(max[1]-eye[1],horizontal))]
      };
    }
    function set(key,value){
      if(!Number.isFinite(value)||!Object.hasOwn(ranges(),key))return;
      value=inRange(value,ranges()[key]);
      switch(key){
        case "x":eye[0]=center[0]+value;break;
        case "distance":eye[2]=max[2]+value;break;
        case "height":eye[1]=min[1]+value;break;
        case "yaw":target[0]=eye[0]+(eye[2]-target[2])*Math.tan(rad(value));break;
        case "pitch":target[1]=eye[1]+Math.hypot(target[0]-eye[0],eye[2]-target[2])*Math.tan(rad(value));break;
        case "focal":focal=value;break;
      }
      constrain();
    }
    function drag(which,x,z){
      const point=which==="camera"?eye:which==="target"?target:null;
      if(!point)return;
      point[0]=valid(x,point[0]);point[2]=valid(z,point[2]);constrain();
    }
    function pose(){
      // Far plane contains every scene corner; eye always remains safely
      // beyond the nearest cloth/rod/handle surface along +Z.
      const far=Math.hypot(...eye.map((v,i)=>Math.max(Math.abs(v-min[i]),Math.abs(v-max[i]))))+100;
      return {eye:eye.slice(),target:target.slice(),focal,fov:fovFor(focal),near:1,far};
    }
    function planBounds(){
      return {minX:center[0]-xMax,maxX:center[0]+xMax,
        minZ:min[2]-40,maxZ:max[2]+distanceMax};
    }
    reset();
    return {reset,applyPose,params,ranges,set,drag,pose,planBounds};
  }

  globalThis.Curtain3DCamera={create,fovFor,SENSOR_MM,MIN_CLEARANCE};
})();
