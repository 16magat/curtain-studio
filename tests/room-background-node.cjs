const assert=require("node:assert/strict");
require("../src/3d/geometry.js");
require("../src/3d/camera.js");
require("../src/3d/camera-presets.js");
require("../src/3d/lighting.js");
require("../src/3d/room-materials.js");
require("../src/3d/room.js");
const G=globalThis.Curtain3DGeometry,R=globalThis.Curtain3DRoom,M=globalThis.Curtain3DRoomMaterials;
const L=globalThis.Curtain3DLighting,C=globalThis.Curtain3DCamera,P=globalThis.Curtain3DCameraPresets;
const demo=[{}, {x:182,y:110,w:716,h:760,color:"#915e3c",a:100,paneCount:2},
  {x:145,y:870,w:790,h:26,color:"#915e3c",a:100},
  {x:118,y:48,w:844,h:20,color:"#bc9060",a:100},
  {x:165,y:65,w:750,h:788,color:"#ffffff",a:72},
  {x:141,y:44,w:798,h:865,color:"#ac9076",a:100}];
function verify(layers){
  const model=G.build(layers),before=JSON.stringify(model),room=R.create(model,layers[1]),o=room.opening;
  assert.equal(room.isInterior(),false);
  assert(o.front>o.back&&o.front>0&&o.back<0&&room.floorY<o.bottom);
  assert.equal(o.left,(layers[1].x-540)*.2);
  assert(Math.abs(o.right-o.left-Math.max(.2,layers[1].w*.2))<1e-8);
  assert(room.meshes.every(m=>m.name.startsWith("room-")&&m.vertices.every(Number.isFinite)));
  const walls=room.meshes.filter(m=>m.name.startsWith("room-wall-"));
  assert.equal(walls.length,4);
  for(const m of walls){
    const b=G.bounds([m]);
    // No solid intersects the central open rectangle.
    assert(b.max[0]<=o.left+1e-8||b.min[0]>=o.right-1e-8||
      b.max[1]<=o.bottom+1e-8||b.min[1]>=o.top-1e-8,m.name);
  }
  const floor=room.meshes.find(m=>m.name==="room-floor");
  assert(floor&&G.bounds([floor]).min[1]===G.bounds([floor]).max[1]);
  for(const m of room.meshes){
    for(let i=0;i<m.vertices.length;i+=18){
      const a=m.vertices.slice(i,i+3),b=m.vertices.slice(i+6,i+9),c=m.vertices.slice(i+12,i+15);
      const n=m.vertices.slice(i+3,i+6);
      assert(G.dot(G.cross(G.sub(b,a),G.sub(c,a)),n)>0,m.name);
    }
  }
  const cam=C.create(model),light=L.create(model),presets=P.create(model);
  const oldCamera=JSON.stringify(cam.pose()),oldLight=JSON.stringify(light.pose()),oldFront=JSON.stringify(presets.get("front"));
  const vertices=JSON.stringify(room.meshes.map(m=>m.vertices));
  room.setMode("room");assert(room.isInterior());
  for(const [k,v] of Object.entries(M.walls)){room.setWall(v);assert.equal(room.params().wall,v,k);}
  for(const key of Object.keys(M.floors)){
    room.setFloor(key);assert.equal(room.params().floor,key);
    assert.equal(floor.material.surface,M.floors[key].surface);
  }
  room.setWall("#A1b2c3");room.setSkirting("#ccddee");room.setFloor("walnut");
  const saved=room.params();
  room.setWall("bad");room.setSkirting("#abc");room.setFloor("__proto__");room.setMode("unknown");
  assert.deepEqual(room.params(),saved);
  for(let i=0;i<5;i++){room.setMode("catalog");assert(!room.isInterior());room.setMode("room");}
  assert.deepEqual(room.params(),saved);
  assert(room.cameraFar(cam.pose())>=cam.pose().far);
  const ext=room.shadowLight(light.pose());
  assert.deepEqual(ext.eye,light.pose().eye);assert.deepEqual(ext.target,light.pose().target);
  assert.equal(ext.fov,light.pose().fov);assert(ext.far>=light.pose().far&&ext.near<=light.pose().near);
  assert.equal(JSON.stringify(room.meshes.map(m=>m.vertices)),vertices);
  assert.equal(JSON.stringify(model),before);
  assert.equal(JSON.stringify(cam.pose()),oldCamera);assert.equal(JSON.stringify(light.pose()),oldLight);
  assert.equal(JSON.stringify(presets.get("front")),oldFront);
}
verify(demo);
const shifted=structuredClone(demo);Object.assign(shifted[1],{x:350,y:180,w:460,h:400,paneCount:1});verify(shifted);
const tiny=structuredClone(demo);for(const l of tiny.slice(1))Object.assign(l,{w:1,h:1,hidden:true});verify(tiny);
console.log("PASS room background: open window geometry, inward slab winding, materials, stable switching, separate camera/light fitting and immutable product");
