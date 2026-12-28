// Independent open-front room, in the same centimetres as the product.
// Camera/light fitting deliberately use only the product model.
(() => {
  "use strict";
  const G=globalThis.Curtain3DGeometry,M=globalThis.Curtain3DRoomMaterials;
  // Single inward-facing surfaces allow the existing free camera to look
  // through a side/floor from outside rather than clipping the product.
  function plane(name,points,normal,material){
    const vertices=[];
    for(const i of [0,1,2,0,2,3])vertices.push(...points[i],...normal);
    return {name,material,vertices};
  }
  function create(model,windowLayer){
    const {min,max}=G.bounds(model.meshes),w=Math.max(.2,windowLayer.w*.2),h=Math.max(.2,windowLayer.h*.2);
    const left=(windowLayer.x-540)*.2,right=left+w,top=(540-windowLayer.y)*.2,bottom=top-h;
    const frameDepth=Math.min(7,Math.max(.15,Math.min(w,h)*.06));
    const reveal=Math.min(9,Math.max(.2,Math.min(w,h)*.07));
    const wallFront=frameDepth/2+reveal,wallBack=-frameDepth/2-18;
    const span=Math.max(40,w,h,max[0]-min[0],max[1]-min[1]);
    const cx=(Math.min(min[0],left)+Math.max(max[0],right))/2;
    const roomLeft=Math.min(min[0]-65,left-65,cx-170);
    const roomRight=Math.max(max[0]+65,right+65,cx+170);
    const floorY=Math.min(min[1],bottom)-Math.max(24,span*.16);
    const wallTop=Math.max(max[1],top)+Math.max(155,span*.8);
    const frontZ=Math.max(650,max[2]+span*4, max[2]+550);
    const wallMat=G.material(M.walls.beige,1,.025);wallMat.surface=1;
    const floorMat=G.material(M.floors.lightOak.color,1,.08);floorMat.surface=2;
    const trimMat=G.material("#f7f5f0",1,.12);
    const meshes=[];
    const block=(name,x0,x1,y0,y1,z0,z1,mat)=>meshes.push(
      G.box("room-"+name,[(x0+x1)/2,(y0+y1)/2,(z0+z1)/2],[x1-x0,y1-y0,z1-z0],mat));
    // Four wall sections have precisely shared boundary coordinates.
    // Front/back faces plus the exposed jambs create a true opening, with
    // no overlapping internal faces at the joints between sections.
    function wall(name,x0,x1,y0,y1,jamb,normal){
      const f=[[x0,y0,wallFront],[x1,y0,wallFront],[x1,y1,wallFront],[x0,y1,wallFront]];
      const b=f.map(([x,y])=>[x,y,wallBack]).reverse();
      const mesh=plane("room-wall-"+name,f,[0,0,1],wallMat);
      mesh.vertices.push(...plane("",b,[0,0,-1],wallMat).vertices,
        ...plane("",jamb,normal,wallMat).vertices);
      meshes.push(mesh);
    }
    wall("left",roomLeft,left,floorY,wallTop,[
      [left,bottom,wallFront],[left,bottom,wallBack],[left,top,wallBack],[left,top,wallFront]
    ],[1,0,0]);
    wall("right",right,roomRight,floorY,wallTop,[
      [right,bottom,wallBack],[right,bottom,wallFront],[right,top,wallFront],[right,top,wallBack]
    ],[-1,0,0]);
    wall("below",left,right,floorY,bottom,[
      [left,bottom,wallBack],[left,bottom,wallFront],[right,bottom,wallFront],[right,bottom,wallBack]
    ],[0,1,0]);
    wall("above",left,right,top,wallTop,[
      [left,top,wallFront],[left,top,wallBack],[right,top,wallBack],[right,top,wallFront]
    ],[0,-1,0]);
    meshes.push(plane("room-side-left",[
      [roomLeft,floorY,wallFront],[roomLeft,wallTop,wallFront],
      [roomLeft,wallTop,frontZ],[roomLeft,floorY,frontZ]
    ],[1,0,0],wallMat));
    meshes.push(plane("room-side-right",[
      [roomRight,floorY,frontZ],[roomRight,wallTop,frontZ],
      [roomRight,wallTop,wallFront],[roomRight,floorY,wallFront]
    ],[-1,0,0],wallMat));
    meshes.push(plane("room-floor",[
      [roomLeft,floorY,wallFront],[roomLeft,floorY,frontZ],
      [roomRight,floorY,frontZ],[roomRight,floorY,wallFront]
    ],[0,1,0],floorMat));
    // Neatly joined 7 cm skirting, 1.2 cm proud of the wall.
    const trim=1.2,trimTop=floorY+7;
    block("skirting-back",roomLeft+trim,roomRight-trim,floorY,trimTop,wallFront,wallFront+trim,trimMat);
    // Inward-facing strips on open side walls (like the walls themselves).
    for(const [side,x,n] of [["left",roomLeft+trim,1],["right",roomRight-trim,-1]]){
      const ps=[[x,floorY,wallFront],[x,trimTop,wallFront],[x,trimTop,frontZ],[x,floorY,frontZ]];
      meshes.push(plane("room-skirting-"+side,n===1?ps:ps.reverse(),[n,0,0],trimMat));
      const outer=x-n*trim;
      const lip=[[outer,trimTop,wallFront],[outer,trimTop,frontZ],[x,trimTop,frontZ],[x,trimTop,wallFront]];
      meshes.push(plane("room-skirting-"+side+"-top",n===1?lip:lip.reverse(),[0,1,0],trimMat));
    }
    const bounds=G.bounds(meshes);
    const options={mode:"catalog",wall:M.walls.beige,floor:"lightOak",skirting:"#f7f5f0"};
    function setMode(value){if(value==="catalog"||value==="room")options.mode=value;}
    function setWall(value){if(M.setColor(wallMat,value))options.wall=value.toLowerCase();}
    function setFloor(value){
      if(!Object.hasOwn(M.floors,value))return;
      const preset=M.floors[value];M.setColor(floorMat,preset.color);floorMat.surface=preset.surface;options.floor=value;
    }
    function setSkirting(value){if(M.setColor(trimMat,value))options.skirting=value.toLowerCase();}
    function isInterior(){return options.mode==="room";}
    function corners(){
      const points=[];
      for(const x of [bounds.min[0],bounds.max[0]])
        for(const y of [bounds.min[1],bounds.max[1]])for(const z of [bounds.min[2],bounds.max[2]])points.push([x,y,z]);
      return points;
    }
    const roomCorners=corners();
    function cameraFar(camera){
      // Change only the clipping plane, never the pose or field of view.
      return Math.max(camera.far,...roomCorners.map(p=>Math.hypot(...G.sub(p,camera.eye))+10));
    }
    function shadowLight(light){
      // Preserve product-sized shadow FOV: surrounding surfaces outside
      // that beam cannot cast shadows onto the product. Extend depth only
      // for receivers within the beam, including the floor and wall.
      const forward=G.unit(G.sub(light.target,light.eye));
      const far=Math.max(light.far,...roomCorners.map(p=>G.dot(G.sub(p,light.eye),forward)+10));
      return {...light,near:Math.min(light.near,Math.max(1,light.near*.25)),far};
    }
    function drawPlan(ctx,project){
      if(!isInterior())return;
      const a=project(roomLeft,wallFront),b=project(roomRight,wallFront);
      const c=project(roomLeft,frontZ),d=project(roomRight,frontZ);
      ctx.save();ctx.fillStyle="#d9c8b017";ctx.strokeStyle="#b7a99a";ctx.lineWidth=2;
      ctx.fillRect(a[0],a[1],b[0]-a[0],c[1]-a[1]);
      ctx.beginPath();ctx.moveTo(...c);ctx.lineTo(...a);ctx.lineTo(...b);ctx.lineTo(...d);ctx.stroke();ctx.restore();
    }
    return {meshes,bounds,isInterior,setMode,setWall,setFloor,setSkirting,params:()=>({...options}),
      cameraFar,shadowLight,drawPlan,
      opening:{left,right,bottom,top,front:wallFront,back:wallBack},floorY};
  }
  globalThis.Curtain3DRoom={create};
})();
