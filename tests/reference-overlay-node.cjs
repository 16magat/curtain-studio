// Exercise actual overlay event handlers and project header validation without dependencies.
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const elements = new Map(), urls = new Map(), revoked = [], gates = new Map();
let next = 0;
function element(id) {
  if (!elements.has(id)) elements.set(id, {
    value: "", checked: false, hidden: true, textContent: "", children: [], events: {},
    addEventListener(event, fn) { this.events[event] = fn; },
    replaceChildren(...children) { this.children = children; },
    click() {},
  });
  return elements.get(id);
}
function get(key) { return element("reference-" + key); }
class TestImage {
  style = {};
  async decode() {
    const blob = urls.get(this.src);
    const [w, h] = run("portableProject.imageHeader")(new Uint8Array(await blob.arrayBuffer()), blob.type);
    if (blob.name.startsWith("slow")) await new Promise(resolve => gates.set(blob.name, resolve));
    if (blob.name === "broken.png") throw Error("decoder rejected contents");
    this.naturalWidth = w; this.naturalHeight = h;
  }
  removeAttribute(key) { delete this[key]; }
}
const context = vm.createContext({document: {
  getElementById: element, querySelector: () => ({ getContext: () => ({}) }),
}, structuredClone, Blob, Uint8Array, DataView, atob, Image: TestImage,
URL: { createObjectURL(blob) { const url = `blob:local/${++next}`; urls.set(url,blob); return url; },
  revokeObjectURL(url) { assert.ok(urls.delete(url), "URL released twice"); revoked.push(url); } }});
const run = code => vm.runInContext(code,context);
for (const [k,v] of Object.entries({opacity:40,scale:100,x:0,y:0})) get(k).value=String(v);
get("visible").checked=true;
for (const file of ["scene.js","project.js","reference-overlay.js"])
  run(fs.readFileSync(path.join(__dirname,"../src",file),"utf8"));
function png(w,h){ const b=Buffer.alloc(33);Buffer.from([137,80,78,71,13,10,26,10]).copy(b);
  b.writeUInt32BE(13,8);b.write("IHDR",12);b.writeUInt32BE(w,16);b.writeUInt32BE(h,20);return b; }
function jpeg(w,h){const b=Buffer.from([255,216,255,192,0,8,8,0,0,0,0,1,255,217]);
  b.writeUInt16BE(h,7);b.writeUInt16BE(w,9);return b;}
function webp(w,h){const b=Buffer.alloc(30);b.write("RIFF",0);b.writeUInt32LE(22,4);b.write("WEBPVP8X",8);
  b.writeUInt32LE(10,16);b.writeUIntLE(w-1,24,3);b.writeUIntLE(h-1,27,3);return b;}
function file(name,bytes,type="image/png"){return Object.assign(new Blob([bytes],{type}),{name});}
function load(f){get("file").files=[f];get("file").value=f.name;return get("file").events.change();}
function field(k,v){get(k).value=String(v);get(k).events.input();}
function show(v){get("visible").checked=v;get("visible").events.change();}
const image=()=>get("overlay").children[0];
const scene=()=>run("JSON.stringify({state,sel,historyList})");
const settle=async name=>{for(let i=0;i<20&&!gates.has(name);i++)await new Promise(r=>setImmediate(r));assert.ok(gates.has(name));};
(async()=>{
  const original=scene(), project=JSON.stringify(await run("portableProject.encode(state,sel)"));
  assert.ok(get("overlay").hidden&&get("controls").hidden);
  await load(file("landscape.png",png(800,400)));
  assert.equal(get("name").textContent,"landscape.png");
  assert.equal(image().style.width,"100%");assert.equal(image().style.height,"50%");
  assert.equal(image().style.opacity,"0.4");assert.equal(image().style.left,"50%");
  assert.equal(get("controls").hidden,false);
  for(const a of [0,40,50,100]){field("opacity",a);assert.equal(Number(image().style.opacity),a/100);}
  field("scale",150);field("x",108);field("y",-216);
  assert.equal(image().style.width,"150%");assert.equal(image().style.height,"75%");
  assert.equal(image().style.left,"60%");assert.equal(image().style.top,"30%");
  get("reset").events.click();assert.equal(image().style.width,"100%");assert.equal(image().style.top,"50%");
  assert.equal(image().style.opacity,"1");
  show(false);assert.ok(get("overlay").hidden);show(true);assert.ok(!get("overlay").hidden);
  assert.equal(scene(),original);assert.equal(JSON.stringify(await run("portableProject.encode(state,sel)")),project);
  const firstURL=image().src;
  await load(file("portrait.jpg",jpeg(300,600),"image/jpeg"));
  assert.ok(!urls.has(firstURL));assert.equal(image().style.width,"50%");assert.equal(image().style.height,"100%");
  assert.equal(image().style.opacity,"0.4");
  await load(file("square.webp",webp(400,400),"image/webp"));assert.equal(image().style.height,"100%");
  const kept=image();
  for (const invalid of [file("broken.png",png(100,50)),file("huge.png",png(9000,1)),
    file("too-many.png",png(6000,6000)),file("bad.png",Buffer.from("bad")),file("wrong.txt",png(10,10),"text/plain"),
    file("heavy.png",Buffer.alloc(20_000_001)),file("empty.png",Buffer.alloc(0))]) {
    await load(invalid);assert.equal(image(),kept);assert.match(get("status").textContent,/Не удалось/);assert.equal(urls.size,1);
  }
  const slow=load(file("slow-first.png",png(111,44)));await settle("slow-first.png");
  await load(file("newest.png",png(55,100)));gates.get("slow-first.png")();await slow;
  assert.equal(get("name").textContent,"newest.png");assert.equal(urls.size,1);
  const slower=load(file("slow-second.png",png(100,100)));await settle("slow-second.png");
  await load(file("bad.png",Buffer.from("bad")));gates.get("slow-second.png")();await slower;
  assert.equal(get("name").textContent,"newest.png");assert.match(get("status").textContent,/Не удалось/);
  const last=load(file("slow-remove.png",png(100,100)));await settle("slow-remove.png");
  get("remove").events.click();gates.get("slow-remove.png")();await last;
  assert.ok(get("controls").hidden&&get("overlay").hidden);assert.equal(urls.size,0);
  assert.equal(scene(),original);assert.equal(JSON.stringify(await run("portableProject.encode(state,sel)")),project);
  assert.equal(revoked.length,next);
  console.log("PASS reference overlay: formats, contain, opacity, transforms, reset, visibility, invalid/large files, stale loads, removal, URL cleanup and project/Undo isolation");
})().catch(err=>{console.error(err);process.exitCode=1;});
