// Dependency-free regression: single/double frame geometry, clipping and controls.
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const read = name => fs.readFileSync(path.join(__dirname, "../src", name), "utf8");
const calls = [], elements = new Map();
let bufferCount = 0;
function makeContext(log) {
  const ctx = {createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}})};
  for(const method of ["save","restore","beginPath","rect","clip","drawImage","fillRect",
    "arc","fill","translate","scale","clearRect"])
    ctx[method] = (...args) => log.push({method,args,color:typeof ctx.fillStyle==="string"?ctx.fillStyle:undefined});
  return ctx;
}
const main=makeContext(calls);
const document={
  getElementById(id){if(!elements.has(id))elements.set(id,{setAttribute(){},click(){}});return elements.get(id);},
  querySelector(){return {getContext:()=>main};},
  createElement(tag){assert.equal(tag,"canvas");bufferCount++;return {getContext:()=>makeContext([])};},
};
const context=vm.createContext({document,structuredClone});
const evaluate=js=>vm.runInContext(js,context);
for(const name of ["scene.js","exterior.js","render.js","tools.js"])evaluate(read(name));
evaluate('function sync(){refreshTools(state[sel]);refreshExteriorTools(state[sel]);}');
evaluate('const sample={naturalWidth:800,naturalHeight:400};');
const get=id=>document.getElementById(id);
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
const render=(panes,w,h,blur=0,photo=true,handleHeight=59)=>{
  calls.length=0;
  evaluate(`render(1,{...base[1],paneCount:${panes},w:${w},h:${h},exteriorBlur:${blur},handleHeight:${handleHeight},exteriorImg:${photo?'sample':'null'}})`);
  return calls.slice();
};
for(const [w,h] of [[716,760],[1000,360],[90,50],[1,1]]){
  const d=Math.min(w,h)*.049;
  for(const panes of [1,2]){
    const result=render(panes,w,h);
    const glass=result.filter(r=>r.method==='rect');
    const expected=panes===1?[[d,d,w-2*d,h-2*d]]:[[d,d,w/2-2*d,h-2*d],[w/2+d,d,w/2-2*d,h-2*d]];
    assert.equal(glass.length,panes);
    glass.forEach((rect,i)=>rect.args.forEach((v,j)=>near(v,expected[i][j])));
    const rails=result.filter(r=>r.method==='fillRect'&&r.color==='#915e3c'&&r.args[3]===h);
    assert.equal(rails.length,panes===1?2:4);
    const handles=result.filter(r=>r.method==='fillRect'&&r.color==='#726c61');
    assert.equal(handles.length,panes);
    handles.forEach(({args:[x,y,hw,hh]},i)=>{
      near(y,h*.59);
      near(x+hw/2,panes===1?w-d/2:w/2+(i?d/2:-d/2));
      if(panes===2){near(hw,12);near(hh,65);}else{
        assert.ok(x>=w-d-1e-8&&x+hw<=w+1e-8&&y+hh<=h+1e-8);
      }
    });
    const image=result.find(r=>r.method==='drawImage');
    assert.ok(result.indexOf(image)<result.indexOf(rails[0]));
    near(image.args[3]/image.args[4],2);
    near(image.args[1]+image.args[3]/2,w/2);
  }
  // Old states lacking paneCount render exactly as an explicit double window.
  assert.deepEqual(render(undefined,w,h),render(2,w,h));
}
for(const height of [40,70]){
  const handle=render(1,716,760,0,true,height).find(r=>r.method==='fillRect'&&r.color==='#726c61');
  near(handle.args[1],760*height/100);
}
for(const photo of [true,false]){
  const first=render(1,716,760,12,photo);
  const count=bufferCount;
  const second=render(2,716,760,12,photo);
  assert.equal(bufferCount,count,"same continuous padded landscape reused across pane selection");
  assert.equal(first.filter(r=>r.method==='rect').length,photo?1:3);
  assert.equal(second.filter(r=>r.method==='rect').length,photo?2:5);
  assert.equal(first.filter(r=>r.method==='drawImage').length,1);
  assert.equal(second.filter(r=>r.method==='drawImage').length,1);
}
// The unblurred demo retains the original paint pass with 44 arcs in both modes.
for(const panes of [1,2])assert.equal(render(panes,716,760,0,false).filter(r=>r.method==='arc').length,44);

evaluate('sel=5;sync()');assert.equal(get('window-panes-field').hidden,true);
evaluate('sel=1;sync()');assert.equal(get('window-panes-field').hidden,false);
assert.equal(get('window-panes').value,'2');
evaluate('Object.assign(state[1],{exteriorImg:sample,exteriorBlur:12,handleHeight:67,color:"#383e42",w:600,h:500});sync()');
const before=evaluate('JSON.stringify(state[1])');
const others=evaluate('JSON.stringify(state.filter((_,i)=>i!==1))');
const change=value=>{get('window-panes').value=value;get('window-panes').onchange();};
change('1');assert.equal(evaluate('state[1].paneCount'),1);
assert.equal(evaluate('historyList.length'),1);
assert.equal(evaluate('state[1].exteriorImg===sample'),true);
assert.equal(evaluate('JSON.stringify({...state[1],paneCount:2})'),before);
change('1');change('7');assert.equal(evaluate('historyList.length'),1);
evaluate('state=historyList.pop();sync()');assert.equal(get('window-panes').value,'2');
assert.equal(evaluate('JSON.stringify(state[1])'),before);
evaluate('state[1].locked=true;sync()');assert.equal(get('window-panes').disabled,true);
change('1');assert.equal(evaluate('state[1].paneCount'),2);
evaluate('state[1].locked=false;state[1].img={width:10,height:20};sync()');
assert.equal(get('window-panes-field').hidden,true);
change('1');assert.equal(evaluate('state[1].paneCount'),2);
calls.length=0;evaluate('render(1,state[1])');
assert.equal(calls.filter(r=>r.method==='drawImage').length,1);
assert.equal(calls.filter(r=>r.method==='rect'||r.method==='fillRect').length,0);
assert.equal(evaluate('JSON.stringify(state.filter((_,i)=>i!==1))'),others);
console.log('PASS: one/two panes, legacy double geometry, handle height and bounds, continuous blurred landscape, controls, Undo and photo isolation');
