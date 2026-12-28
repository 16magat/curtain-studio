// Dependency-free regression test for exterior geometry, renderer order and UI state.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = name => fs.readFileSync(path.join(__dirname, "../src", name), "utf8");
const calls = [];
const ctx = {
  createLinearGradient: () => ({ addColorStop() {} }),
  createRadialGradient: () => ({ addColorStop() {} }),
};
for (const method of ["save", "restore", "beginPath", "rect", "clip", "drawImage",
  "fillRect", "arc", "fill", "translate", "scale", "moveTo", "lineTo",
  "bezierCurveTo", "quadraticCurveTo", "closePath", "clearRect"])
  ctx[method] = (...args) => calls.push([method, ...args]);

const elements = new Map(), revoked = [], bufferCalls = [];
let canvasCount = 0;
let picked = 0, pendingDecode = null;
const document = {
  getElementById(id) {
    if (!elements.has(id)) elements.set(id, { click() { picked++; } });
    return elements.get(id);
  },
  querySelector() { return { getContext: () => ctx }; },
  createElement(tag) {
    assert.equal(tag, "canvas");
    canvasCount++;
    const bufferContext = {};
    for (const method of ["scale", "translate", "drawImage", "beginPath", "arc", "fill"])
      bufferContext[method] = (...args) => bufferCalls.push([method, ...args]);
    return { getContext: () => bufferContext };
  },
};
class TestImage {
  naturalWidth = 800;
  naturalHeight = 400;
  async decode() {
    if (this.src === "bad") throw new Error("Cannot decode");
    if (this.src === "slow") await new Promise(resolve => { pendingDecode = resolve; });
  }
}
const context = vm.createContext({
  document, structuredClone, Image: TestImage,
  URL: {
    createObjectURL(file) { return file.name; },
    revokeObjectURL(url) { revoked.push(url); },
  },
});
const evaluate = js => vm.runInContext(js, context);
evaluate(source("scene.js"));
evaluate(source("exterior.js"));
evaluate(source("render.js"));
evaluate("function sync() { refreshExteriorTools(state[sel]); }");
const get = id => document.getElementById(id);
const render = (w, h, iw, ih) => {
  calls.length = 0;
  evaluate(`render(1, {w:${w},h:${h},color:"#915e3c",handleHeight:59,
    exteriorImg:{naturalWidth:${iw},naturalHeight:${ih}}})`);
};
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);

(async () => {
  for (const [w, h, iw, ih] of [[716,760,800,200], [716,760,200,800],
    [716,760,500,500], [1000,360,200,800], [1,1,500,500]]) {
    render(w, h, iw, ih);
    const images = calls.filter(call => call[0] === "drawImage");
    assert.equal(images.length, 1, "one photo for both panes");
    const [, img, x, y, dw, dh] = images[0];
    const d = Math.min(w, h) * .049;
    const gw = w - 2*d, gh = h - 2*d, pw = w/2 - 2*d;
    near(dw / dh, iw / ih);
    near(x + dw / 2, w / 2);
    near(y + dh / 2, h / 2);
    assert.ok(dw >= gw - 1e-8 && dh >= gh - 1e-8);
    assert.ok(Math.abs(dw - gw) < 1e-8 || Math.abs(dh - gh) < 1e-8);
    assert.equal(img.naturalWidth, iw);
    const rects = calls.filter(call => call[0] === "rect");
    assert.equal(rects.length, 2);
    const expected = [[d, d, pw, gh], [w / 2 + d, d, pw, gh]];
    rects.forEach((rect,i) => rect.slice(1).forEach((v,j) => near(v, expected[i][j])));
    const imageIndex = calls.findIndex(call => call[0] === "drawImage");
    assert.equal(calls[imageIndex - 1][0], "clip");
    assert.equal(calls[imageIndex + 1][0], "restore");
    assert.ok(calls.slice(imageIndex + 2).some(call =>
      call[0] === "fillRect" && call[1] === 0 && call[2] === 0));
    assert.ok(calls.slice(imageIndex + 2).some(call =>
      call[0] === "fillRect" && call[2] === h * .59 && call[3] === 12 && call[4] === 65));
  }

  calls.length = 0;
  evaluate('render(1, base[1])');
  assert.equal(calls.filter(call => call[0] === "arc").length, 44);
  assert.equal(calls.filter(call => call[0] === "drawImage").length, 0);
  calls.length = 0;
  evaluate('render(1, {...base[1], img:{width:10,height:10}, exteriorImg:{naturalWidth:80,naturalHeight:20}})');
  assert.equal(calls.filter(call => call[0] === "drawImage").length, 1);
  assert.equal(calls.find(call => call[0] === "drawImage")[1].width, 10);
  assert.equal(calls.filter(call => call[0] === "rect").length, 0);

  evaluate("sel = 5; sync()");
  assert.equal(get("window-exterior").hidden, true);
  evaluate("sel = 1; sync()");
  assert.equal(get("window-exterior").hidden, false);
  assert.equal(get("exterior-reset").disabled, true);
  const otherLayers = evaluate("JSON.stringify(state.filter((_, i) => i !== 1))");
  get("exterior-upload").onclick();
  assert.equal(picked, 1);

  const upload = (name, type, size = 100) =>
    get("exterior-file").onchange({target:{files:[{name,type,size}],value:name}});
  for (const [name, type] of [["png","image/png"],["jpg","image/jpeg"],["webp","image/webp"]]) {
    const history = evaluate("historyList.length");
    await upload(name, type);
    assert.equal(evaluate("state[1].exteriorImg.src"), name);
    assert.equal(evaluate("historyList.length"), history + 1);
    assert.equal(get("exterior-reset").disabled, false);
  }
  assert.deepEqual(revoked, ["png","jpg","webp"]);
  const history = evaluate("historyList.length");
  await upload("unsupported", "text/plain");
  assert.match(get("exterior-status").textContent, /Выберите PNG/);
  await upload("big", "image/png", 20000001);
  assert.match(get("exterior-status").textContent, /20 МБ/);
  await upload("bad", "image/png");
  assert.match(get("exterior-status").textContent, /Не удалось/);
  assert.equal(evaluate("state[1].exteriorImg.src"), "webp");
  assert.equal(evaluate("historyList.length"), history);

  get("exterior-reset").onclick();
  assert.equal(evaluate("!!state[1].exteriorImg"), false);
  evaluate("state = historyList.pop(); sync()");
  assert.equal(evaluate("state[1].exteriorImg.src"), "webp");
  assert.equal(evaluate("JSON.stringify(state.filter((_, i) => i !== 1))"), otherLayers);

  const stale = upload("slow", "image/png");
  evaluate("state[1] = {...base[1]}; sync()");
  pendingDecode();
  await stale;
  assert.equal(evaluate("!!state[1].exteriorImg"), false);
  evaluate("state[1].locked = true; sync()");
  assert.equal(get("exterior-upload").disabled,true);
  await upload("ignored", "image/png");
  assert.equal(evaluate("!!state[1].exteriorImg"), false);
  evaluate("state[1].locked = false; state[1].img = {}; sync()");
  assert.equal(get("window-exterior").hidden,true);
  await upload("ignored", "image/png");
  assert.equal(evaluate("!!state[1].exteriorImg"), false);
  evaluate("state = structuredClone(base); sel = 1; sync()");
  const slider = get("exterior-blur");
  assert.equal(slider.value, 0);
  assert.equal(slider.disabled, false);
  const initialHistory = evaluate("historyList.length");
  for (const value of ["12", "20"]) {
    slider.value = value;
    slider.oninput();
  }
  assert.equal(evaluate("state[1].exteriorBlur"), 20);
  assert.equal(get("exterior-blur-value").textContent, "20 px");
  assert.equal(evaluate("historyList.length"), initialHistory + 1);
  assert.equal(canvasCount, 2, "reuse the padded buffer during slider updates");
  assert.equal(bufferCalls.filter(call => call[0] === "drawImage").length, 9);
  slider.onchange();
  evaluate("state = historyList.pop(); sync()");
  assert.equal(slider.value, 0);
  evaluate("state[1].locked = true; sync()");
  assert.equal(slider.disabled, true);
  slider.value = "20";
  slider.oninput();
  assert.equal(evaluate("state[1].exteriorBlur"), 0);
  evaluate("state[1].locked = false; state[1].img = {}; sync()");
  assert.equal(slider.disabled, true);
  for (const [value, expected] of [[-2,0],[12,12],[99,20],[NaN,0]]) {
    assert.equal(evaluate(`exteriorBlurValue(${value})`), expected);
  }
  console.log("PASS: blur bounds, grouped Undo, locked and photo-only window isolation, edge padding, buffer reuse");
  console.log("PASS: centered cover, two-pane clipping, frame/handle order, default view, file handling, Undo, stale loads and photo-window isolation");
})().catch(error => { console.error(error); process.exitCode = 1; });
