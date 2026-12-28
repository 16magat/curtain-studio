const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const context=vm.createContext({document:{
  getElementById(){return{};},querySelector(){return{getContext(){}};}
},structuredClone});
const run=source=>vm.runInContext(source,context);
for(const file of ["scene.js","3d/geometry.js","3d/renderer.js","3d/camera.js"])
  run(fs.readFileSync(path.join(__dirname,"../src",file),"utf8"));
const G=context.Curtain3DGeometry,R=context.Curtain3DRenderer,C=context.Curtain3DCamera;
const state=run("state"),saved=JSON.stringify(state);
const model=G.build(G.snapshot(state)),source=JSON.stringify(model);
const cam=C.create(model),initial=JSON.stringify(cam.pose());
const bounds=G.bounds(model.meshes);
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
const transform=(m,v)=>[0,1,2,3].map(row=>v.reduce((sum,n,col)=>sum+m[col*4+row]*n,0));
function validate(camera,model){
  const pose=camera.pose(),b=G.bounds(model.meshes),params=camera.params();
  assert.ok(Object.values(params).every(Number.isFinite));
  assert.ok(pose.eye[2]>=b.max[2]+C.MIN_CLEARANCE-1e-6);
  assert.ok(pose.near>0&&pose.far>pose.near);
  assert.ok(pose.eye[2]>pose.target[2]);
  assert.ok(pose.target.every((v,i)=>v>=b.min[i]-1e-6&&v<=b.max[i]+1e-6));
  const view=R.viewMatrix(pose.eye,pose.target),projection=R.projectionMatrix(pose.fov,1,pose.near,pose.far);
  assert.ok([...view,...projection].every(Number.isFinite));
  const p=transform(projection,transform(view,[...pose.target,1]));
  assert.ok(p[3]>0);
  assert.ok(Math.abs(p[0]/p[3])<1e-5&&Math.abs(p[1]/p[3])<1e-5);
}
assert.equal(C.SENSOR_MM,36);
let previous=Infinity;
for(const f of [24,50,85,120]){
  cam.set("focal",f);close(cam.pose().fov,2*Math.atan(36/(2*f)));
  assert.ok(cam.pose().fov<previous);previous=cam.pose().fov;validate(cam,model);
}
cam.reset(30);close(cam.params().yaw,-30);
validate(cam,model);
cam.reset();
for(const angle of [0,30]){
  cam.reset(angle);
  const pose=cam.pose(),v=R.viewMatrix(pose.eye,pose.target),p=R.projectionMatrix(pose.fov,1,pose.near,pose.far);
  for(const mesh of model.meshes)for(let i=0;i<mesh.vertices.length;i+=6){
    const c=transform(p,transform(v,[...mesh.vertices.slice(i,i+3),1]));
    assert.ok(c[3]>0&&Math.abs(c[0]/c[3])<=1&&Math.abs(c[1]/c[3])<=1,mesh.name);
  }
}
cam.reset();
const start=cam.pose();
cam.drag("camera",start.eye[0]+35,start.eye[2]-70);
assert.equal(JSON.stringify(cam.pose().target),JSON.stringify(start.target));
close(cam.pose().eye[0],start.eye[0]+35);close(cam.pose().eye[2],start.eye[2]-70);
const after=cam.pose();
cam.drag("target",after.target[0]+20,after.target[2]+.5);
assert.equal(JSON.stringify(cam.pose().eye),JSON.stringify(after.eye));
close(cam.pose().target[0],after.target[0]+20);
close(cam.pose().target[1],after.target[1]);
validate(cam,model);
for(const key of Object.keys(cam.params())){
  for(const n of [-1e9,1e9]){
    cam.set(key,n);validate(cam,model);
    let [min,max]=cam.ranges()[key],v=cam.params()[key];
    assert.ok(v>=min-1e-6&&v<=max+1e-6,key);
  }
  const before=JSON.stringify(cam.pose());
  for(const v of [Infinity,-Infinity,NaN])cam.set(key,v);
  assert.equal(JSON.stringify(cam.pose()),before);
}
cam.drag("camera",0,-1e9);validate(cam,model);
cam.drag("target",1e9,-1e9);validate(cam,model);
cam.reset();assert.equal(JSON.stringify(cam.pose()),initial);
assert.equal(JSON.stringify(model),source);assert.equal(JSON.stringify(state),saved);
for(const single of [true,false]){
  const snapshot=G.snapshot(state);
  if(single)snapshot[1].paneCount=1;
  else snapshot.forEach(layer=>layer.hidden=true);
  const m=G.build(snapshot),c=C.create(m);
  validate(c,m);c.reset(30);validate(c,m);
  for(const key of Object.keys(c.params())){c.set(key,1e9);validate(c,m);}
}
console.log("PASS free camera: 36 mm square sensor, lens FOV, safe poses, independent drag, extrema, reset, immutable scene");
