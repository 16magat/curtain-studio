// Canvas geometry regression without browser dependencies.
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const calls=[];
function gradient(type,args) {
  calls.push([type,...args]);
  return {addColorStop:(...stop)=>calls.push(["color",...stop])};
}
const ctx={
  createLinearGradient:(...args)=>gradient("linear",args),
  createRadialGradient:(...args)=>gradient("radial",args)
};
for(const method of ["save","restore","beginPath","arc","rect","moveTo","lineTo",
  "closePath","translate","scale","fill","fillRect","drawImage"])
  ctx[method]=(...args)=>calls.push([method,...args]);
const context=vm.createContext({document:{
  querySelector:()=>({getContext:()=>ctx}),getElementById:()=>({})
},structuredClone});
const run=code=>vm.runInContext(code,context);
for(const file of ["scene.js","render.js"])
  run(fs.readFileSync(path.join(__dirname,"../src",file),"utf8"));
assert.equal(run("base[3].finialShape"),"round");
for(const w of [1,300,844,2160])for(const h of [1,20,70]){
  for(const [shape,command] of [["round","arc"],["cylinder","rect"],["cone","moveTo"]]){
    calls.length=0;
    run(`render(3,{...base[3],w:${w},h:${h},color:"#8494ab",finialShape:"${shape}"})`);
    assert.deepEqual(calls.filter(v=>v[0]==="translate"),[["translate",0,h/2],["translate",w,h/2]]);
    assert.deepEqual(calls.filter(v=>v[0]==="scale"),[["scale",-1,1]]);
    const paths=calls.filter(v=>v[0]===command);
    assert.equal(paths.length,2);
    assert.deepEqual(paths[0],paths[1]);
    if(shape==="round")assert.equal(paths[0][3],1.05*h);
    if(shape==="cylinder")assert.deepEqual(paths[0].slice(1),[-1.3*h,-.75*h,1.65*h,1.5*h]);
    if(shape==="cone")assert.equal(paths[0][1],-1.45*h);
    assert.equal(calls.filter(v=>v[0]==="fill").length,2);
    assert.equal(calls.filter(v=>v[0]==="color"&&v[2]==="#8494ab").length,2);
    assert.equal(calls.filter(v=>v[0]==="save").length,calls.filter(v=>v[0]==="restore").length);
  }
  calls.length=0;
  run(`render(3,{...base[3],w:${w},h:${h},finialShape:"none"})`);
  assert.equal(calls.filter(v=>v[0]==="fill").length,0);
  assert.equal(calls.filter(v=>v[0]==="fillRect").length,2);
}
calls.length=0;
run('render(3,{...base[3],img:{width:20,height:5},finialShape:"cone"})');
assert.equal(calls.filter(v=>v[0]==="drawImage").length,1);
assert.equal(calls.filter(v=>v[0]==="fill").length,0);
calls.length=0;
run('render(3,{...base[3],finialShape:undefined})');
assert.equal(calls.filter(v=>v[0]==="arc").length,2);
run('save();state[3].finialShape="cone";state=historyList.pop()');
assert.equal(run("state[3].finialShape"),"round");
console.log("PASS rod finials: round/cylinder/cone/none, mirrored geometry, thickness, color, photo isolation and Undo");
