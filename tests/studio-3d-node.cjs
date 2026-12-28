// Geometry and matrix regression tests without any browser or dependencies.
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const context=vm.createContext({document:{
  getElementById(){return{};},querySelector(){return{getContext(){}};}
},structuredClone});
const run=source=>vm.runInContext(source,context);
for(const file of ["scene.js","3d/geometry.js","3d/renderer.js"])
  run(fs.readFileSync(path.join(__dirname,"../src",file),"utf8"));
const G=context.Curtain3DGeometry,R=context.Curtain3DRenderer;
const state=run("state"),saved=JSON.stringify(state);
const copy=G.snapshot(state);
const model=G.build(copy);
assert.equal(JSON.stringify(state),saved);
assert.equal(model.panes,2);
assert.equal(model.meshes.filter(m=>m.name.startsWith("glass-")).length,2);
assert.equal(model.meshes.filter(m=>m.name.endsWith("-grip")).length,2);
const byName=(model,name)=>model.meshes.find(m=>m.name===name);
const bounds=m=>G.bounds([m]);
const b=name=>bounds(byName(model,name));
assert.ok(b("glass-1").max[2]<b("frame-top").max[2]);
assert.ok(b("frame-top").max[2]<b("rod").min[2]);
assert.ok(b("sill").max[2]>b("frame-top").max[2]);
assert.ok(b("veil").min[2]>b("rod").max[2]);
assert.ok(b("veil").min[2]>b("sill").max[2]);
assert.ok(b("veil").max[2]-b("veil").min[2]>1);
assert.ok(byName(model,"veil").material.alpha>0&&byName(model,"veil").material.alpha<1);
for(const m of model.meshes){
  assert.ok(m.vertices.length>0&&m.vertices.length%18===0);
  assert.ok(m.vertices.every(Number.isFinite),m.name);
  for(let i=3;i<m.vertices.length;i+=6)
    assert.ok(Math.abs(Math.hypot(...m.vertices.slice(i,i+3))-1)<1e-6,m.name);
}
const single=G.snapshot(state);
single[1].paneCount=1;single[1].x+=20;single[1].w=400;single[1].color="#383e42";
const one=G.build(single);
assert.equal(one.panes,1);
assert.equal(one.meshes.filter(m=>m.name.startsWith("glass-")).length,1);
assert.equal(one.meshes.filter(m=>m.name.endsWith("-grip")).length,1);
assert.ok(!one.meshes.some(m=>m.name.startsWith("frame-center")));
const singleFrame=bounds(byName(one,"frame-top"));
assert.ok(Math.abs(singleFrame.max[0]-singleFrame.min[0]-80)<1e-6);
assert.ok(Math.abs(singleFrame.min[0]-(single[1].x-540)*.2)<1e-6);
assert.equal(byName(one,"frame-top").material.color[0],56/255);
for(const angle of [0,30]){
  const cam=G.camera(model,angle);
  const direction=G.sub(cam.eye,cam.target);
  assert.ok(Math.abs(Math.atan2(direction[0],direction[2])*180/Math.PI-angle)<1e-6);
  assert.equal(direction[1],0);
  // Column-major WebGL matrices: target projects to the center of the square.
  const view=R.viewMatrix(cam.eye,cam.target),proj=R.projectionMatrix(cam.fov,1,cam.near,cam.far);
  const transform=(m,v)=>[0,1,2,3].map(row=>v.reduce((sum,n,col)=>sum+m[col*4+row]*n,0));
  const centered=transform(proj,transform(view,[...cam.target,1]));
  assert.ok(Math.abs(centered[0]/centered[3])<1e-5);
  assert.ok(Math.abs(centered[1]/centered[3])<1e-5);
  // Every actual vertex lies within the perspective view frustum.
  for(const m of model.meshes)for(let i=0;i<m.vertices.length;i+=6){
    const p=transform(proj,transform(view,[...m.vertices.slice(i,i+3),1]));
    assert.ok(p[3]>0&&Math.abs(p[0]/p[3])<=1&&Math.abs(p[1]/p[3])<=1,m.name);
  }
}
const minimal=G.snapshot(state);
for(const s of minimal){s.w=s.h=1;}
assert.ok(G.build(minimal).meshes.every(m=>m.vertices.every(Number.isFinite)));
minimal.forEach(s=>s.hidden=true);
assert.equal(G.build(minimal).meshes.length,0);
assert.ok(G.camera(G.build(minimal),30).eye.every(Number.isFinite));
assert.equal(JSON.stringify(state),saved);
console.log("PASS 3D geometry: real depth, normals, panes, scale, camera frustum, immutable snapshot");
