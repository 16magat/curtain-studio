const assert=require("node:assert/strict");
require("../src/3d/geometry.js");
require("../src/3d/lighting.js");
const G=globalThis.Curtain3DGeometry,L=globalThis.Curtain3DLighting;
const model={meshes:[
  G.box("frame",[13,20,0],[180,150,6],G.material("#fff000")),
  G.box("sill",[13,-60,12],[200,5,28],G.material("#ffffff")),
  G.fabric({x:13,top:98,w:190,h:156},25,2,G.material("#ffffff",.65))
]};
const original=JSON.stringify(model),light=L.create(model),initial=light.params();
assert.equal(initial.temperature,5000);
assert.deepEqual(L.temperature(5000),[1,1,1]);
const warm=L.temperature(3200),day=L.temperature(6500);
assert(warm[0]>warm[2]&&day[2]>day[0]);
for(const k of [2700,3200,5000,6500,7500]){
  assert(L.temperature(k).every(x=>Number.isFinite(x)&&x>=0&&x<=1));
}
for(const [key,[lo,hi]] of Object.entries(light.ranges())){
  light.set(key,-Infinity);assert.equal(light.params()[key],initial[key]);
  light.set(key,lo-100);assert.equal(light.params()[key],lo);
  light.set(key,hi+100);assert.equal(light.params()[key],hi);
  light.set(key,NaN);assert.equal(light.params()[key],hi);
  light.reset();assert.deepEqual(light.params(),initial);
}
function fit(model,light){
  const {min,max}=G.bounds(model.meshes),pose=light.pose();
  const f=G.unit(G.sub(pose.target,pose.eye)),r=G.unit(G.cross(f,[0,1,0])),u=G.cross(r,f);
  for(const x of [min[0],max[0]])for(const y of [min[1],max[1]])for(const z of [min[2],max[2]]){
    const d=G.sub([x,y,z],pose.eye),depth=G.dot(d,f);
    assert(depth>=pose.near&&depth<=pose.far);
    assert(Math.abs(G.dot(d,r))<=depth*Math.tan(pose.fov/2));
    assert(Math.abs(G.dot(d,u))<=depth*Math.tan(pose.fov/2));
  }
}
for(const m of [model,{meshes:[]},{meshes:[G.box("tiny",[250,-150,8],[.2,.2,.3],G.material("#ffffff"))]},
  {meshes:[G.box("large",[-200,300,10],[600,500,40],G.material("#ffffff"))]}]){
  const l=L.create(m),r=l.ranges();
  for(const x of r.x)for(const height of r.height)for(const distance of r.distance){
    l.set("x",x);l.set("height",height);l.set("distance",distance);fit(m,l);
    const p=l.position(),b=l.planBounds();
    assert(p[0]>=b.minX&&p[0]<=b.maxX&&p[2]>=b.minZ&&p[2]<=b.maxZ);
  }
}
light.drag(1e6,-1e6);
assert.equal(light.params().x,light.ranges().x[1]);
assert.equal(light.params().distance,light.ranges().distance[0]);
const before=light.pose();light.set("intensity",0);light.set("size",150);light.set("softness",100);
const after=light.pose();
assert.deepEqual(before.eye,after.eye);assert.deepEqual(before.target,after.target);
assert.equal(after.intensity,0);assert.equal(after.size,150);assert.equal(after.softness,1);
light.reset();assert.deepEqual(light.params(),initial);
assert.equal(JSON.stringify(model),original);
console.log("PASS studio lighting: bounded world coordinates, all shadow-frustum corners, temperatures, independent light parameters and reset");
