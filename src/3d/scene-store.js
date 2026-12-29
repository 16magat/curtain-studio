// Named, versioned 3D snapshots. Only local scalar settings, never photos or meshes.
(() => {
  "use strict";
  const key="curtain-studio.3d-scenes.v1", limit=30, maxBytes=500000;
  const fail=()=>{throw Error("Повреждённые или неподдерживаемые настройки 3D-сцены.");};
  const check=(test)=>{if(!test)fail();};
  const object=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
  const number=(v,min,max)=>typeof v==="number"&&Number.isFinite(v)&&v>=min&&v<=max;
  const color=v=>typeof v==="string"&&/^#[a-f0-9]{6}$/i.test(v);
  const flag=v=>typeof v==="boolean";
  const point=v=>Array.isArray(v)&&v.length===3&&v.every(n=>number(n,-10000,10000));
  const names=["Фон","Окно","Подоконник","Карниз","Вуаль","Штора"];
  function name(value){
    const text=typeof value==="string"?value.trim():"";
    if(!text||text.length>80||/[\x00-\x1f\x7f]/.test(text))
      throw Error("Введите название сцены (от 1 до 80 символов).");
    return text;
  }
  function layers(input){
    check(Array.isArray(input)&&input.length===6);
    return input.map((o,i)=>{
      check(object(o)&&number(o.x,-1080,1080)&&number(o.y,-1080,1080)&&
        number(o.w,1,2160)&&number(o.h,1,2160)&&color(o.color)&&number(o.a,0,100)&&
        ["hidden","photo","exterior","texture"].every(k=>flag(o[k])));
      const layer={name:names[i],x:o.x,y:o.y,w:o.w,h:o.h,color:o.color,a:o.a,
        hidden:o.hidden,photo:o.photo,exterior:o.exterior,texture:o.texture};
      if(i===1){
        check([1,2].includes(o.paneCount??2)&&number(o.handleHeight??59,40,70));
        layer.paneCount=o.paneCount??2;layer.handleHeight=o.handleHeight??59;
      }
      return layer;
    });
  }
  const lampRanges={x:[-3000,3000],distance:[0,10000],height:[-3000,5000],
    intensity:[0,200],temperature:[2700,7500],size:[1,150],softness:[0,100]};
  function validate(s){
    check(object(s)&&object(s.camera)&&object(s.light)&&object(s.room));
    const camera=s.camera,room=s.room;
    check(point(camera.eye)&&point(camera.target)&&number(camera.focal,24,120)&&
      camera.eye[2]>camera.target[2]);
    check(camera.preset===null||["front","left15","right15","right30","detail"].includes(camera.preset));
    const light={};
    for(const [k,range] of Object.entries(lampRanges)){
      check(number(s.light[k],...range));light[k]=s.light[k];
    }
    check(["catalog","room"].includes(room.mode)&&color(room.wall)&&color(room.skirting)&&
      ["lightOak","naturalOak","walnut","gray"].includes(room.floor));
    // Reserved for independently versioned optional modules. Never silently discard
    // unknown geometry: old versions must report an incompatible saved scene.
    check(s.extensions===undefined||object(s.extensions));
    const extensions={};
    for(const [k,v] of Object.entries(s.extensions??{})){
      check(k==="fabric"&&object(v)&&v.version===1&&Array.isArray(v.panels)&&v.panels.length===3);
      extensions.fabric={version:1,panels:v.panels.map((p,i)=>{
        check(object(p)&&p.name===["veil","drape-left","drape-right"][i]&&
          number(p.width,.1,432)&&number(p.height,.2,432)&&Number.isInteger(p.count)&&number(p.count,1,36)&&
          number(p.depth,0,10)&&number(p.transparency,0,100)&&color(p.color)&&flag(p.visible));
        return {name:p.name,width:p.width,height:p.height,count:p.count,depth:p.depth,
          transparency:p.transparency,color:p.color,visible:p.visible};
      })};
    }
    return {layers:layers(s.layers),camera:{eye:camera.eye.slice(),target:camera.target.slice(),
      focal:camera.focal,preset:camera.preset},light,room:{mode:room.mode,wall:room.wall,
      floor:room.floor,skirting:room.skirting},extensions};
  }
  function create(storage){
    const find=(items,value)=>items.findIndex(o=>o.name.toLocaleLowerCase()===value.toLocaleLowerCase());
    function read(){
      const raw=storage.getItem(key);
      if(raw===null)return [];
      check(raw.length<=maxBytes);
      let data;
      try{data=JSON.parse(raw);}catch{fail();}
      check(object(data)&&data.version===1&&Array.isArray(data.scenes)&&data.scenes.length<=limit);
      const scenes=[];
      for(const row of data.scenes){
        check(object(row));const title=name(row.name);
        check(find(scenes,title)<0);
        scenes.push({name:title,scene:validate(row.scene)});
      }
      return scenes;
    }
    function write(items){
      check(items.length<=limit);
      const raw=JSON.stringify({version:1,scenes:items});
      check(raw.length<=maxBytes);storage.setItem(key,raw);
    }
    function get(title){
      const items=read(),i=find(items,name(title));
      if(i<0)throw Error("Сцена не найдена.");
      return items[i];
    }
    function save(title,scene,replace=false){
      title=name(title);const items=read(),i=find(items,title),row={name:title,scene:validate(scene)};
      if(i>=0&&!replace)throw Error("Сцена с таким названием уже есть.");
      if(i<0&&items.length>=limit)throw Error("Можно сохранить до "+limit+" сцен.");
      if(i<0)items.push(row);else items[i]=row;
      write(items);return title;
    }
    function rename(from,to){
      from=name(from);to=name(to);const items=read(),i=find(items,from),j=find(items,to);
      if(i<0)throw Error("Сцена не найдена.");
      if(j>=0&&i!==j)throw Error("Сцена с таким названием уже есть.");
      items[i].name=to;write(items);return to;
    }
    function remove(title){
      const items=read(),i=find(items,name(title));
      if(i<0)throw Error("Сцена не найдена.");
      items.splice(i,1);write(items);
    }
    return {list:()=>read().map(o=>o.name),get,save,rename,remove};
  }
  globalThis.Curtain3DSceneStore={create,validate,name,key};
})();
