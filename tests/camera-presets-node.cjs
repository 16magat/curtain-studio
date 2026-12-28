// Named camera pose regression without WebGL or additional dependencies.
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const context=vm.createContext({document:{
  getElementById(){return{};},querySelector(){return{getContext(){}};}
},structuredClone});
const run=source=>vm.runInContext(source,context);
for(const file of ["scene.js","3d/geometry.js","3d/renderer.js","3d/camera.js","3d/camera-presets.js"])
  run(fs.readFileSync(path.join(__dirname,"../src",file),"utf8"));
const G=context.Curtain3DGeometry,R=context.Curtain3DRenderer,C=context.Curtain3DCamera,
  P=context.Curtain3DCameraPresets;
const original=run("state"),saved=JSON.stringify(original);
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
const transform=(m,v)=>[0,1,2,3].map(row=>v.reduce((sum,n,col)=>sum+m[col*4+row]*n,0));
const frames=["front","left15","right15","right30"];
for(const [w,h,x,y] of [[716,760,182,110],[280,280,400,320],[1080,1800,0,-440],[1200,450,-60,250],[1,1,540,540]]){
  const scene=G.snapshot(original);
  Object.assign(scene[1],{x,y,w,h});
  Object.assign(scene[2],{x:x-15,y:y+h,w:w+30});
  Object.assign(scene[3],{x:x-20,y:y-30,w:w+40});
  Object.assign(scene[4],{x:x-10,y:y-25,w:w+20,h:h+25});
  const model=G.build(scene),before=JSON.stringify(model),camera=C.create(model);
  const initial=JSON.stringify(camera.pose()),presets=P.create(model),bounds=G.bounds(model.meshes);
  const positions={};
  for(const [id,angle] of frames.map((id,i)=>[id,[0,-15,15,30][i]])){
    assert.equal(camera.applyPose(presets.get(id)),true);
    const pose=camera.pose();
    positions[id]=pose;
    close(camera.params().yaw,-angle);
    close(camera.params().pitch,0);
    assert.equal(pose.focal,50);
    const v=R.viewMatrix(pose.eye,pose.target),p=R.projectionMatrix(pose.fov,1,pose.near,pose.far);
    for(const mesh of model.meshes)for(let i=0;i<mesh.vertices.length;i+=6){
      const c=transform(p,transform(v,[...mesh.vertices.slice(i,i+3),1]));
      assert.ok(c[3]>0&&Math.abs(c[0]/c[3])<=1&&Math.abs(c[1]/c[3])<=1,`${id}: ${mesh.name}, ${w}x${h}`);
    }
  }
  close(positions.left15.eye[0]+positions.right15.eye[0],2*positions.front.target[0]);
  close(positions.left15.eye[2],positions.right15.eye[2]);
  assert.equal(JSON.stringify(positions.left15.target),JSON.stringify(positions.right15.target));
  assert.equal(camera.applyPose(presets.get("detail")),true);
  const detail=camera.pose(),cloth=G.bounds(model.meshes.filter(m=>m.name==="veil"));
  assert.equal(detail.focal,100);
  close(camera.params().yaw,-12);
  assert.ok(detail.target.every((v,i)=>v>=cloth.min[i]&&v<=cloth.max[i]));
  assert.ok(detail.eye[2]>=bounds.max[2]+C.MIN_CLEARANCE-1e-6);
  assert.ok(detail.eye.every(Number.isFinite));
  assert.ok(detail.target.every(Number.isFinite));
  // Detail region is always centered on the cloth, even after resizing.
  const projected=transform(R.projectionMatrix(detail.fov,1,detail.near,detail.far),
    transform(R.viewMatrix(detail.eye,detail.target),[...detail.target,1]));
  assert.ok(Math.abs(projected[0]/projected[3])<1e-5&&Math.abs(projected[1]/projected[3])<1e-5);
  camera.set("focal",85);
  assert.equal(camera.params().focal,85);
  assert.equal(camera.applyPose(presets.get("front")),true);
  assert.equal(JSON.stringify(camera.pose()),initial);
  camera.reset(30);
  assert.equal(JSON.stringify(camera.pose()),JSON.stringify(positions.right30));
  const copy=presets.get("left15");copy.eye[0]=NaN;
  assert.ok(Number.isFinite(presets.get("left15").eye[0]));
  assert.equal(camera.applyPose(copy),false);
  assert.equal(camera.applyPose(presets.get("unknown")),false);
  assert.equal(JSON.stringify(model),before);
}
const hidden=G.snapshot(original);hidden[4].hidden=hidden[5].hidden=true;
const bare=P.create(G.build(hidden));
assert.equal(bare.has("detail"),false);
assert.equal(bare.get("detail"),null);
assert.equal(bare.has("front"),true);
assert.equal(JSON.stringify(original),saved);
console.log("PASS camera presets: five views, mirrored 15-degree angles, full framing at multiple sizes, cloth target, exact reset, safe poses, immutable meshes");
