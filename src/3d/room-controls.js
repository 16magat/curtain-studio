// Session-only room UI. No mutation of the 2D editor or its history.
(() => {
  "use strict";
  function create(room,onChange){
    const M=globalThis.Curtain3DRoomMaterials;
    const panel=$("studio-room-panel"),materialFields=$("studio-room-materials");
    const mode=$("studio-room-mode"),wallPreset=$("studio-wall-preset"),
      wallColor=$("studio-wall-color"),wallHex=$("studio-wall-hex"),
      floor=$("studio-floor-preset"),skirting=$("studio-skirting-color"),skirtingHex=$("studio-skirting-hex");
    let enabled=true;
    function sync(){
      const p=room.params();
      mode.value=p.mode;materialFields.hidden=p.mode!=="room";materialFields.disabled=p.mode!=="room"||!enabled;
      wallPreset.value=Object.keys(M.walls).find(k=>M.walls[k]===p.wall)??"custom";
      wallColor.value=wallHex.value=p.wall;
      floor.value=p.floor;skirting.value=skirtingHex.value=p.skirting;
    }
    function change(fn,value){if(enabled){fn(value);sync();onChange();}}
    mode.onchange=()=>change(room.setMode,mode.value);
    wallPreset.onchange=()=>{if(wallPreset.value!=="custom")change(room.setWall,M.walls[wallPreset.value]);else wallHex.focus();};
    wallColor.oninput=()=>change(room.setWall,wallColor.value);
    wallHex.onchange=()=>change(room.setWall,wallHex.value.trim());
    floor.onchange=()=>change(room.setFloor,floor.value);
    skirting.oninput=()=>change(room.setSkirting,skirting.value);
    skirtingHex.onchange=()=>change(room.setSkirting,skirtingHex.value.trim());
    panel.disabled=false;sync();
    function disable(){enabled=false;panel.disabled=true;materialFields.disabled=true;}
    function dispose(){
      disable();
      for(const el of [mode,wallPreset,wallColor,wallHex,floor,skirting,skirtingHex])el.onchange=el.oninput=null;
      materialFields.hidden=true;mode.value="catalog";
    }
    return {disable,dispose};
  }
  globalThis.Curtain3DRoomControls={create};
})();
