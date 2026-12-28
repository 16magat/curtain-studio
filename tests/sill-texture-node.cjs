// Dependency-free regression: geometry, drawing order, caching and local file UI.
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const source = name => fs.readFileSync(path.join(__dirname, "../src", name), "utf8");
const mainCalls = [], bufferCalls = [], elements = new Map(), revoked = [];
let canvasCount = 0, picked = 0, pending = null;
function makeContext(calls) {
  const ctx = { createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }) };
  for (const method of ["scale", "fillRect", "drawImage", "save", "restore", "translate",
    "beginPath", "arc", "fill", "clearRect"])
    ctx[method] = (...args) => calls.push({ method, args, shadow: ctx.shadowColor });
  return ctx;
}
const main = makeContext(mainCalls);
const document = {
  getElementById(id) {
    if (!elements.has(id)) elements.set(id, { click() { picked++; } });
    return elements.get(id);
  },
  querySelector() { return {getContext: () => main}; },
  createElement(tag) {
    assert.equal(tag, "canvas"); canvasCount++;
    return {getContext: () => makeContext(bufferCalls)};
  },
};
class TestImage {
  naturalWidth = 640;
  naturalHeight = 480;
  async decode() {
    if (this.src === "broken") throw new Error("Invalid image");
    if (this.src === "slow") await new Promise(resolve => { pending = resolve; });
  }
}
const context = vm.createContext({document, structuredClone, Image: TestImage,
  URL:{createObjectURL: file => file.name, revokeObjectURL: url => revoked.push(url)}});
const evaluate = js => vm.runInContext(js, context);
for (const name of ["scene.js", "sill-texture.js", "render.js"]) evaluate(source(name));
evaluate("function sync() { refreshSillTextureTools(state[sel]); }");
const get = id => document.getElementById("sill-texture-" + id);
const close = (a,b) => assert.ok(Math.abs(a-b)<1e-8, `${a} != ${b}`);

(async () => {
  evaluate("render(2, base[2])");
  assert.deepEqual(mainCalls.map(c=>c.method),["fillRect","fillRect"]);
  assert.equal(mainCalls[0].shadow,"#221a1340");
  assert.equal(mainCalls[1].shadow,"transparent");
  for (const [w,h,iw,ih] of [[790,26,640,480],[240,60,200,800],
    [1040,24,800,200],[1,1,640,480],[2160,2160,640,480]]) {
    mainCalls.length=bufferCalls.length=0;
    evaluate(`render(2,{...base[2],w:${w},h:${h},sillTexture:{naturalWidth:${iw},naturalHeight:${ih}}})`);
    const image=bufferCalls.find(c=>c.method==="drawImage");
    const [,x,y,dw,dh]=image.args;
    close(dw/dh,iw/ih); close(x+dw/2,w/2); close(y+dh/2,h/2);
    assert.ok(dw>=w-1e-8 && dh>=h-1e-8);
    assert.ok(Math.abs(dw-w)<1e-8 || Math.abs(dh-h)<1e-8);
    assert.deepEqual(mainCalls.map(c=>c.method),["drawImage","fillRect"]);
    assert.deepEqual(mainCalls[0].args.slice(1),[0,0,w,h]);
    assert.equal(mainCalls[0].args[0].width,Math.ceil(w));
    assert.equal(mainCalls[0].args[0].height,Math.ceil(h));
    assert.equal(mainCalls[0].shadow,"#221a1340");
    assert.equal(mainCalls[1].shadow,"transparent");
  }
  const count=canvasCount;
  evaluate("state[2].sillTexture = {naturalWidth:400,naturalHeight:400}; render(2,state[2]); render(2,state[2])");
  assert.equal(canvasCount,count+1,"reuse material when moving unchanged layer");
  evaluate("state[2].color='#ffffff';render(2,state[2])");
  assert.equal(canvasCount,count+2,"invalidate material when fallback color changes");
  evaluate("state[2].img={width:10,height:10};render(2,state[2]);render(3,{...base[3],sillTexture:state[2].sillTexture})");
  assert.equal(canvasCount,count+2,"do not texture full photos or other layers");

  evaluate("state=structuredClone(base);sel=5;sync()");
  assert.equal(get("panel").hidden,true);
  evaluate("sel=2;sync()");
  assert.equal(get("panel").hidden,false);
  assert.equal(get("reset").disabled,true);
  get("upload").onclick();assert.equal(picked,1);
  const other=evaluate("JSON.stringify(state.filter((_,i)=>i!==2))");
  const upload=(name,type,size=100)=>get("file").onchange({target:{files:[{name,type,size}],value:name}});
  for (const [name,mime] of [["oak","image/png"],["stone","image/jpeg"],["marble","image/webp"]]) {
    const n=evaluate("historyList.length");
    await upload(name,mime);
    assert.equal(evaluate("state[2].sillTexture.src"),name);
    assert.equal(evaluate("historyList.length"),n+1);
    assert.equal(get("reset").disabled,false);
  }
  const history=evaluate("historyList.length");
  await upload("txt","text/plain"); assert.match(get("status").textContent,/Выберите PNG/);
  await upload("oversized","image/png",20000001); assert.match(get("status").textContent,/20 МБ/);
  await upload("broken","image/png"); assert.match(get("status").textContent,/Не удалось/);
  assert.equal(evaluate("state[2].sillTexture.src"),"marble");
  assert.equal(evaluate("historyList.length"),history);
  get("reset").onclick(); assert.equal(evaluate("!!state[2].sillTexture"),false);
  evaluate("state=historyList.pop();sync()"); assert.equal(evaluate("state[2].sillTexture.src"),"marble");
  const delayed=upload("slow","image/png");
  get("reset").onclick();
  pending();await delayed;
  assert.equal(evaluate("!!state[2].sillTexture"),false);
  assert.deepEqual(revoked,["oak","stone","marble","broken","slow"]);
  evaluate("state[2].locked=true;sync()");
  assert.equal(get("upload").disabled,true);
  await upload("locked","image/png");assert.equal(evaluate("!!state[2].sillTexture"),false);
  evaluate("state[2].locked=false;state[2].img={};sync()");
  assert.equal(get("panel").hidden,true);
  assert.equal(evaluate("JSON.stringify(state.filter((_,i)=>i!==2))"),other);
  console.log("PASS: proportional cover, clipping buffer, preserved shadow/lighting, caching, PNG/JPEG/WebP, validation, reset, Undo, stale requests, lock and photo isolation");
})().catch(error=>{console.error(error);process.exitCode=1;});
