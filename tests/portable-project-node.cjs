// Dependency-free tests: version/schema, image headers and atomic decoding.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const elements = new Map(), urls = new Map(), revoked = [];
let nextUrl = 0;
const document = {
  querySelector() { return {getContext() { return {}; }}; },
  getElementById(id) {
    if (!elements.has(id)) elements.set(id, {});
    return elements.get(id);
  },
};
class TestImage {
  async decode() {
    const blob = urls.get(this.src);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const [w,h] = evaluate("portableProject.imageHeader")(bytes,blob.type);
    this.naturalWidth=w;this.naturalHeight=h;
    // Simulate decoder rejecting an image that has a header but broken contents.
    if (bytes[bytes.length-1]===66) throw Error("bad image");
  }
}
class TestReader {
  async readAsDataURL(blob) {
    this.result = "data:"+blob.type+";base64,"+Buffer.from(await blob.arrayBuffer()).toString("base64");
    this.onload();
  }
}
const context = vm.createContext({document, structuredClone, Blob, Uint8Array, DataView,
  atob, Image:TestImage, FileReader:TestReader,
  URL:{
    createObjectURL(blob) { const url="blob:local/"+(++nextUrl);urls.set(url,blob);return url; },
    revokeObjectURL(url) { revoked.push(url);urls.delete(url); },
  },
});
const evaluate = src => vm.runInContext(src,context);
for (const name of ["scene.js","project.js"])
  evaluate(fs.readFileSync(path.join(__dirname,"../src",name),"utf8"));
const plain = o => JSON.parse(JSON.stringify(o));
const header = evaluate("portableProject.imageHeader");
function png(w,h) {
  const b=Buffer.alloc(33);
  Buffer.from([137,80,78,71,13,10,26,10]).copy(b);
  b.writeUInt32BE(13,8);b.write("IHDR",12);b.writeUInt32BE(w,16);b.writeUInt32BE(h,20);
  return b;
}
function jpeg(w,h) {
  const b=Buffer.from([255,216,255,192,0,8,8,0,0,0,0,1,255,217]);
  b.writeUInt16BE(h,7);b.writeUInt16BE(w,9);return b;
}
function webp(w,h) {
  const b=Buffer.alloc(30);
  b.write("RIFF",0);b.writeUInt32LE(22,4);b.write("WEBPVP8X",8);b.writeUInt32LE(10,16);
  b.writeUIntLE(w-1,24,3);b.writeUIntLE(h-1,27,3);return b;
}
function embedded(mime,b,w,h) {
  return {mime,width:w,height:h,base64:b.toString("base64")};
}
(async()=>{
  assert.deepEqual(plain(header(png(100,50),"image/png")),[100,50]);
  assert.deepEqual(plain(header(jpeg(55,90),"image/jpeg")),[55,90]);
  assert.deepEqual(plain(header(webp(75,25),"image/webp")),[75,25]);
  assert.throws(()=>header(png(12000,12000),"image/png"),/Слишком большое/);
  assert.throws(()=>header(png(100,50),"image/jpeg"),/Тип/);
  const original = plain(await evaluate("portableProject.encode(state,sel)"));
  const data = structuredClone(original);
  data.layers[0].img=embedded("image/jpeg",jpeg(55,90),55,90);
  data.layers[1].exteriorImg=embedded("image/webp",webp(75,25),75,25);
  data.layers[1].paneCount=1;
  data.layers[1].exteriorBlur=12;
  data.layers[3].finialShape="cone";
  data.layers[2].sillTexture=embedded("image/png",png(100,50),100,50);
  data.layers[5].img=embedded("image/png",png(200,100),200,100);
  Object.assign(data.layers[5],{brightness:123,flipHorizontal:true,locked:true,sillOffset:20});
  const decode=evaluate("portableProject.decode");
  const encode=evaluate("portableProject.encode");
  const restored=await decode(data);
  assert.deepEqual(plain(await encode(restored.layers,restored.selected)),data);
  assert.equal(urls.size,0);
  assert.equal(revoked.length,4);
  const legacy=structuredClone(original);delete legacy.layers[3].finialShape;
  assert.equal((await decode(legacy)).layers[3].finialShape,"round");
  assert.deepEqual(plain(await evaluate("portableProject.encode(state,sel)")),original);
  for(const mutate of [
    d=>d.version=2,d=>d.selected=9,d=>d.layers.pop(),d=>d.layers[1].paneCount=4,
    d=>d.layers[5].x=10000,d=>d.layers[5].color="url(https://example.com)",
    d=>d.layers[0].img.base64="https://example.com/x.png",
    d=>d.layers[2].sillTexture.mime="image/svg+xml",
    d=>d.layers[2].sillTexture.width=100000,
    d=>d.layers[0].img.height=11,
    d=>d.layers[1].exteriorImg.base64=png(75,25).toString("base64"),
    d=>d.layers[1].extra="bad",
    d=>d.layers[3].finialShape="invalid",d=>d.layers[3].finialShape=null,
    d=>d.layers[2].finialShape="cone",
    d=>{const b=png(200,100);b[b.length-1]=66;d.layers[5].img.base64=b.toString("base64");},
    d=>d.layers[5].img.base64=png(8192,8192).toString("base64"),
  ]){
    const bad=structuredClone(data); mutate(bad);
    await assert.rejects(decode(bad));
    assert.deepEqual(plain(await evaluate("portableProject.encode(state,sel)")),original);
    assert.equal(urls.size,0);
    assert.equal(evaluate("historyList.length"),0);
  }
  console.log("PASS portable project Node: schema, headers, image bytes, invalid files, atomic decode");
})().catch(err=>{console.error(err);process.exitCode=1;});
