const assert=require("node:assert/strict");
require("../src/3d/scene-store.js");
require("../src/3d/fabric-snapshot.js");
require("../src/3d/photo-export.js");
const S=globalThis.Curtain3DSceneStore,E=globalThis.Curtain3DPhotoExport;
const memory=new Map(),storage={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v)};
const store=S.create(storage);
const layers=Array.from({length:6},()=>({x:0,y:0,w:100,h:100,color:"#ffffff",a:100,hidden:false,
  photo:false,exterior:false,texture:false}));
const scene={layers,camera:{eye:[0,0,500],target:[0,0,0],focal:50,preset:"front"},
  room:{mode:"catalog",wall:"#ffffff",floor:"lightOak",skirting:"#ffffff"},
  light:{x:-10,distance:250,height:100,intensity:110,temperature:5000,size:65,softness:65}};
assert.deepEqual(store.list(),[]);
store.save(" One ",scene);
scene.camera.eye[0]=50;scene.room.mode="room";scene.layers[1].paneCount=1;
scene.light.temperature=6500;
store.save("Two",scene);
assert.deepEqual(store.list(),["One","Two"]);
assert.equal(S.create(storage).get("one").scene.camera.eye[0],0);
assert.equal(store.get("Two").scene.room.mode,"room");
assert.equal(store.get("Two").scene.layers[1].paneCount,1);
assert.equal(store.get("Two").scene.light.temperature,6500);
assert.throws(()=>store.save("one",scene),/уже есть/);
assert.throws(()=>store.rename("Two","ONE"),/уже есть/);
store.rename("Two","Interior");
store.save("One",scene,true);
assert.equal(store.get("One").scene.camera.eye[0],50);
store.remove("Interior");
assert.deepEqual(store.list(),["One"]);
const original=memory.get(S.key);
for(const corrupt of ["{",JSON.stringify({version:2,scenes:[]}),JSON.stringify({version:1,scenes:[{name:"x",scene:{}}]})]){
  memory.set(S.key,corrupt);
  assert.throws(()=>store.list());
  assert.throws(()=>store.save("Recovery",scene));
  assert.equal(memory.get(S.key),corrupt);
}
memory.set(S.key,original);
assert.throws(()=>store.save("bad",{...scene,camera:{...scene.camera,focal:900}}));
assert.throws(()=>store.save("bad",{...scene,layers:layers.map(o=>({...o,w:99999}))}));
assert.throws(()=>store.save("bad",{...scene,extensions:{unknown:{version:1}}}));
const fakeCloth={panels:["veil","drape-left","drape-right"].map(name=>(
  {name,width:40,maxWidth:80,height:100,count:5,depth:3,color:"#abcdef",visible:true,transparency:25})),
  update(){this.updated=true;}};
globalThis.Curtain3DFabric={limit:p=>Math.min(10,p.width/p.count*.85)};
const F=globalThis.Curtain3DFabricSnapshot;
scene.extensions={fabric:F.capture(fakeCloth)};
store.save("Folded",scene);
fakeCloth.panels[0].width=60;F.restore(fakeCloth,store.get("Folded").scene.extensions.fabric);
assert.equal(fakeCloth.panels[0].width,40);assert(fakeCloth.updated);
assert.equal(fakeCloth.panels[0].maxWidth,80);
const unusable=S.create({getItem:()=>null,setItem:()=>{throw Error("quota")}});
assert.throws(()=>unusable.save("One",scene),/quota/);
assert.equal(E.filename("sample.png","image/jpeg",2048),"sample-2048.jpg");
assert.equal(E.filename("","image/png",1080),"curtain-3d-1080.png");
console.log("PASS named 3D snapshots: validation, CRUD, persistence, optional fabric, filenames");
