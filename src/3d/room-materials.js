// Local procedural material presets, no images or network dependencies.
(() => {
  "use strict";
  const walls=Object.freeze({
    white:"#ffffff",beige:"#e8dfd1",sand:"#d9c8b0",gray:"#dedfdf",cream:"#f4e9d4"
  });
  const floors=Object.freeze({
    lightOak:Object.freeze({color:"#d5b997",surface:2}),
    naturalOak:Object.freeze({color:"#b48c61",surface:2}),
    walnut:Object.freeze({color:"#78533c",surface:2}),
    gray:Object.freeze({color:"#c8c8c5",surface:3})
  });
  const validHex=value=>typeof value==="string"&&/^#[0-9a-f]{6}$/i.test(value);
  function setColor(material,hex){
    if(!validHex(hex))return false;
    material.color=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
    return true;
  }
  // Multiplier over the material's base RGB, evaluated in world centimetres.
  // Stable grain and staggered plank joints, rather than a repeating photo.
  const shader=`
    float roomHash(vec2 p){
      vec3 p3=fract(vec3(p.xyx)*0.1031);
      p3+=dot(p3,p3.yzx+33.33);
      return fract((p3.x+p3.y)*p3.z);
    }
    float roomNoise(vec2 p){
      vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
      return mix(mix(roomHash(i),roomHash(i+vec2(1.0,0.0)),f.x),
                 mix(roomHash(i+vec2(0.0,1.0)),roomHash(i+vec2(1.0,1.0)),f.x),f.y);
    }
    vec3 roomMaterial(vec3 color,vec3 p,float surface){
      if(surface<0.5)return color;
      if(surface<1.5){
        float plaster=roomNoise(vec2(p.x+p.z,p.y)*0.58);
        return color*(0.975+0.035*plaster);
      }
      if(surface<2.5){
        float row=floor(p.x/18.0);
        float shift=mod(row,2.0)*55.0;
        vec2 plank=vec2(p.x/18.0,(p.z+shift)/110.0);
        vec2 cell=floor(plank),uv=fract(plank);
        float grain=roomNoise(vec2(p.x*1.35+roomNoise(p.xz*0.04)*1.8,p.z*0.09));
        float fine=roomNoise(vec2(p.x*3.2,p.z*0.24));
        float edge=min(min(uv.x,1.0-uv.x)*18.0,min(uv.y,1.0-uv.y)*110.0);
        float joints=mix(0.82,1.0,smoothstep(0.0,0.16,edge));
        float variation=0.91+0.17*roomHash(cell);
        return color*variation*(0.92+0.10*grain+0.035*fine)*joints;
      }
      float stone=roomNoise(p.xz*0.075)*0.6+roomNoise(p.xz*0.52)*0.4;
      return color*(0.955+0.065*stone);
    }
  `;
  globalThis.Curtain3DRoomMaterials={walls,floors,validHex,setColor,shader};
})();
