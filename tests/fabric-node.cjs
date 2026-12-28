// Geometry and matrix regression tests without any browser or dependencies.
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const context=vm.createContext({document:{
  getElementById(){return{};},querySelector(){return{getContext(){}};}
},structuredClone});
const run=source=>vm.runInContext(source,context);
for(const file of ["scene.js","3d/geometry.js","3d/fabric.js"])
  run(fs.readFileSync(path.join(__dirname,"../src",file),"utf8"));
const G=context.Curtain3DGeometry,F=context.Curtain3DFabric;
const layers=G.snapshot(run("state")), original=JSON.stringify(layers);
const model=G.build(layers), cloth=F.create(model,layers);
const [veil,left,right]=cloth.panels;
left.visible=right.visible=true;
const [v,l,r]=cloth.update();
assert.ok(G.bounds([v]).max[2]<G.bounds([l]).min[2]);
assert.deepEqual(l.material,r.material);
assert.equal(l.material.alpha,1);
for(const mesh of [v,l,r]){
  const a=mesh.vertices;
  for(let i=0;i<a.length;i+=6){
    assert.ok(Math.abs(Math.hypot(a[i+3],a[i+4],a[i+5])-1)<1e-6);
    assert.ok(a[i+5]>0);
  }
}
F.set(veil,"pitch",15);
assert.equal(veil.count,10);
F.set(veil,"count",15);
assert.equal(F.pitch(veil),10);
F.set(veil,"gather",1.6);
assert.ok(Math.abs(F.gather(veil)-1.6)<.00001);
const changed=cloth.update();
assert.notEqual(changed[0].vertices,v.vertices);
assert.equal(changed[1].vertices,l.vertices);
for(const transparency of [0,25,50,75,100]){
  F.set(veil,"transparency",transparency);
  const meshes=cloth.update();
  assert.equal(meshes.find(m=>m.name==="veil")?.material.alpha??0,1-transparency/100);
  assert.equal(meshes.at(-1).vertices,r.vertices);
  assert.equal(meshes.at(-1).material.alpha,1);
}
F.set(left,"width",432);
assert.ok(left.width<=left.maxWidth);
F.set(left,"count",36);
F.set(left,"depth",1000);
assert.ok(left.depth<=F.limit(left));
left.visible=false;
assert.equal(cloth.update().length,1);
assert.equal(JSON.stringify(layers),original);
cloth.reset();
assert.deepEqual(cloth.update()[0].vertices,v.vertices);
console.log("PASS fabric geometry, normals, gathering, isolation, buffers and reset");
