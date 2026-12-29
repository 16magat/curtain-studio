// Exercise actual upload and project handlers with a deterministic slow decoder.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = process.env.EDITOR_ROOT || path.join(__dirname, '..');
const elements = new Map(), pending = new Map();
function get(id) {
  if (!elements.has(id)) elements.set(id, {value:'', textContent:'', click(){}});
  return elements.get(id);
}
const canvas = {getContext:()=>({})};
class TestImage {
  constructor(){this.width=this.naturalWidth=100;this.height=this.naturalHeight=100;}
  async decode(){
    if(this.src.startsWith('slow')) await new Promise(resolve=>pending.set(this.src,resolve));
    if(this.src==='oversize')this.width=this.naturalWidth=9000;
    if(this.src.startsWith('large'))this.width=this.naturalWidth=this.height=this.naturalHeight=5600;
    if(this.src==='broken')throw Error('decode failed');
  }
}
const context=vm.createContext({document:{getElementById:get,querySelector:()=>canvas,addEventListener(){}},
  window:{addEventListener(){}}, structuredClone, Image:TestImage, Blob, Uint8Array, DataView, atob,
  URL:{createObjectURL:f=>f.name,revokeObjectURL(){}}});
const run=code=>vm.runInContext(code,context);
const source=name=>fs.readFileSync(path.join(root,'src',name),'utf8');
for(const name of ['scene.js','exterior.js','sill-texture.js'])run(source(name));
// Skip only the initial DOM render; exercise the real exported event handlers.
run(source('editor.js').replace(/\bsync\(\);\s*$/,''));
run('sync=()=>{}');
run(source('project.js'));
const reset=()=>run('state=structuredClone(base);sel=5;historyList=[];');
function upload(name,id='file'){
  const target={files:[{name,type:'image/png',size:100}],value:name};
  return get(id).onchange({target});
}
const failures=[];
async function check(name,fn){
  try{reset();await fn();console.log('PASS',name);}
  catch(err){failures.push(name);console.error('FAIL',name,err.message);}
}
(async()=>{
  await check('newest upload wins; an older decode cannot overwrite it',async()=>{
    const old=upload('slow-first');await upload('second');pending.get('slow-first')();await old;
    assert.equal(run('state[5].img.src'),'second');
    assert.equal(run('historyList.length'),1);
  });
  await check('independent uploads on two layers still finish',async()=>{
    const old=upload('slow-curtain');run('sel=4');await upload('veil');pending.get('slow-curtain')();await old;
    assert.equal(run('state[5].img.src'),'slow-curtain');assert.equal(run('state[4].img.src'),'veil');
  });
  await check('oversize upload leaves existing photo and history intact',async()=>{
    await upload('original');const n=run('historyList.length');await upload('oversize');
    assert.equal(run('state[5].img.src'),'original');assert.equal(run('historyList.length'),n);
  });
  await check('all upload kinds respect the portable project pixel budget',async()=>{
    await upload('large-one');run('sel=4');await upload('large-two');
    run('sel=1');await upload('large-exterior','exterior-file');
    assert.equal(run('!!state[1].exteriorImg'),false);
    run('sel=2');await upload('large-sill','sill-texture-file');
    assert.equal(run('!!state[2].sillTexture'),false);
    assert.equal(run('historyList.length'),2);
    // Replacing an existing large photo counts the replacement only.
    run('sel=5');await upload('large-replacement');assert.equal(run('state[5].img.src'),'large-replacement');
  });
  await check('project decode cannot silently overwrite a newer edit',async()=>{
    const data=await run('portableProject.encode(state,sel)');
    let complete;
    context.delayed=new Promise(resolve=>complete=resolve);
    const original=run('portableProject.decode');
    run('portableProject.decode=async data=>{await delayed;return {layers:data.layers,selected:data.selected}}');
    const input=get('project-file');input.files=[{size:100,text:async()=>JSON.stringify(data)}];
    const load=input.onchange();await Promise.resolve();
    run('save();state[5].x=444');complete();await load;
    context.originalDecode=original;run('portableProject.decode=originalDecode');
    assert.equal(run('state[5].x'),444);assert.equal(run('historyList.length'),1);
    assert.match(get('project-status').textContent,/измен/);
  });
  await check('normal project open remains undoable',async()=>{
    const data=await run('portableProject.encode(state,sel)');data.layers[5].x=321;
    const input=get('project-file');input.files=[{size:100,text:async()=>JSON.stringify(data)}];await input.onchange();
    assert.equal(run('state[5].x'),321);assert.equal(run('historyList.length'),1);
    get('undo').onclick();assert.equal(run('state[5].x'),141);
  });
  if(failures.length)process.exitCode=1;
})().catch(err=>{console.error(err);process.exitCode=1;});
