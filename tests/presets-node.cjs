// Dependency-free regression test for the preset logic and storage failures.
// Run from any directory: node tests/presets-node.cjs
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = name => fs.readFileSync(path.join(__dirname, "../src", name), "utf8");
const key = "curtain-studio.presets.v1";
const storage = new Map();
let readFails = false, writeFails = false;
const localStorage = {
  getItem(key) {
    if (readFails) throw new Error("Storage blocked");
    return storage.get(key) ?? null;
  },
  setItem(key, value) {
    if (writeFails) throw new Error("Storage full");
    storage.set(key, value);
  },
};

function runApp() {
  const elements = new Map();
  const answers = [], dialogs = [];
  function element() {
    return {
      value: "", textContent: "", children: [],
      append(child) { this.children.push(child); },
      replaceChildren() { this.children = []; },
      focus() {},
    };
  }
  function getElementById(id) {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  }
  const context = vm.createContext({
    document: {
      getElementById, createElement: element,
      querySelector: () => ({ getContext: () => ({}) }),
    },
    window: { addEventListener() {} },
    localStorage,
    structuredClone,
    confirm(message) {
      dialogs.push(message);
      return answers.shift() ?? false;
    },
    sync() {},
  });
  const evaluate = js => vm.runInContext(js, context);
  evaluate(source("scene.js"));
  evaluate(source("presets.js"));
  const get = id => getElementById("custom-preset-" + id);
  return {
    evaluate, answers, dialogs, get,
    save(name) { get("name").value = name; get("save").onclick(); },
    select(name) { get("list").value = name; get("list").onchange(); },
    click(id) { get(id).onclick(); },
    message() { return get("status").textContent; },
  };
}

const stored = () => JSON.parse(storage.get(key)).presets;
let app = runApp();
assert.equal(app.get("apply").disabled, true);
app.save("  ");
assert.match(app.message(), /Введите название/);
app.evaluate(`
  state[5].img = {src: "data:image/png;base64,very-private"};
  state[2].sillTexture = {src: "data:image/png;base64,private-material"};
  Object.assign(state[1], {x: 203, color: "#383e42", handleHeight: 65, exteriorBlur: 12, paneCount: 1});
  state[3].finialShape = "cone";
  Object.assign(state[4], {hidden: true, sillOffset: -22});
  Object.assign(state[5], {x: 214, y: 38, w: 600, h: 800, a: 72,
    brightness: 140, flipHorizontal: true, locked: true, ratio: .75, sillOffset: 27});
`);
app.save("A");
assert.equal(stored().length, 1);
assert.ok(!storage.get(key).includes("data:image"));
assert.ok(!("sillTexture" in stored()[0].layers[2]));
assert.equal(stored()[0].layers[5].brightness, 140);
assert.equal(stored()[0].layers[1].handleHeight, 65);
assert.equal(stored()[0].layers[1].exteriorBlur, 12);
assert.equal(stored()[0].layers[1].paneCount, 1);
assert.equal(stored()[0].layers[3].finialShape, "cone");
assert.equal(app.evaluate("historyList.length"), 0);

app.evaluate(`
  const currentMaterial = {src: "new-material"};
  state[2].sillTexture = currentMaterial;
  const currentPhoto = {src: "new-photo"};
  state[5].img = currentPhoto;
  state[1].exteriorBlur = 20;
  state[1].paneCount = 2;
  state[3].finialShape = "cylinder";
  Object.assign(state[5], {x: 350, brightness: 100, locked: false, flipHorizontal: false});
`);
app.save("B");
assert.equal(stored().length, 2);
app.save("a");
assert.match(app.dialogs.at(-1), /Перезаписать/);
assert.equal(stored()[0].layers[5].x, 214);
app.select("A");
app.click("apply");
assert.equal(app.evaluate("state[5].img === currentPhoto"), true);
assert.equal(app.evaluate("state[2].sillTexture === currentMaterial"), true);
assert.equal(app.evaluate("state[5].x"), 214);
assert.equal(app.evaluate("state[5].locked && state[5].flipHorizontal"), true);
assert.equal(app.evaluate("state[5].w"), 600);
assert.equal(app.evaluate("state[1].exteriorBlur"), 12);
assert.equal(app.evaluate("state[1].paneCount"), 1);
assert.equal(app.evaluate("state[3].finialShape"), "cone");
assert.equal(app.evaluate("historyList.length"), 1);
app.evaluate("state = historyList.pop()");
assert.equal(app.evaluate("state[5].img === currentPhoto && state[5].x === 350"), true);
assert.equal(app.evaluate("state[2].sillTexture === currentMaterial"), true);
assert.equal(app.evaluate("state[1].exteriorBlur"), 20);
assert.equal(app.evaluate("state[1].paneCount"), 2);
assert.equal(app.evaluate("state[3].finialShape"), "cylinder");

app.select("A");
app.get("name").value = "B";
app.click("rename");
assert.match(app.message(), /уже существует/);
app.get("name").value = "Renamed";
app.click("rename");
assert.deepEqual(stored().map(p => p.name), ["Renamed", "B"]);

// Simulate an existing v1 preset created before exterior blur was introduced.
const oldPresets = JSON.parse(storage.get(key));
delete oldPresets.presets.find(p => p.name === "Renamed").layers[1].exteriorBlur;
delete oldPresets.presets.find(p => p.name === "Renamed").layers[1].paneCount;
delete oldPresets.presets.find(p => p.name === "Renamed").layers[3].finialShape;
storage.set(key, JSON.stringify(oldPresets));
app = runApp(); // Reload without a photo, using the same storage.
app.select("Renamed");
app.click("apply");
assert.equal(app.evaluate("state[5].x === 214 && !state[5].img"), true);
assert.equal(app.evaluate("state[1].exteriorBlur"), 0);
assert.equal(app.evaluate("state[3].finialShape"), "round");
assert.equal(app.evaluate("state[1].paneCount"), 2);
app.evaluate("state = historyList.pop()");
app.select("Renamed");
app.answers.push(true);
app.save("Renamed");
assert.equal(stored()[0].layers[5].x, 141);
app.select("Renamed");
app.click("delete");
assert.equal(stored().length, 2);
app.answers.push(true);
app.click("delete");
assert.deepEqual(stored().map(p => p.name), ["B"]);

storage.set(key, '{"bad": true}');
app = runApp();
assert.match(app.message(), /повреждены/);
app.save("Recovery");
assert.equal(storage.get(key), '{"bad": true}');
app.answers.push(true);
app.save("Recovery");
assert.equal(stored()[0].name, "Recovery");

writeFails = true;
app.save("Rejected");
assert.match(app.message(), /Не удалось сохранить/);
assert.equal(stored().length, 1);
assert.equal(app.get("list").children.length, 2);
writeFails = false;
readFails = true;
app = runApp();
assert.match(app.message(), /Хранилище недоступно/);
assert.equal(app.get("apply").disabled, true);
console.log("PASS: named presets, storage reload, photo exclusion/preservation, Undo, overwrite, rename, delete, corrupt/blocked storage");
