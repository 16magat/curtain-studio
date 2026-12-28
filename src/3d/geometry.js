// Centimetres, right-handed coordinates: +Y up, +Z toward the viewer.
// Meshes are independent of WebGL and contain positions and unit normals.
(() => {
  "use strict";
  const CM_PER_PIXEL = 0.2;
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const add = (a,b) => a.map((v,i)=>v+b[i]);
  const sub = (a,b) => a.map((v,i)=>v-b[i]);
  const mul = (a,n) => a.map(v=>v*n);
  const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const dot = (a,b) => a.reduce((s,v,i)=>s+v*b[i],0);
  const unit = a => mul(a,1/(Math.hypot(...a)||1));
  function material(color, alpha=1, shine=0) {
    return {color: [1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255),alpha,shine};
  }
  function mesh(name, mat) { return {name,material:mat,vertices:[]}; }
  function vert(m,p,n) { m.vertices.push(...p,...n); }
  function tri(m,a,b,c,n) { vert(m,a,n);vert(m,b,n);vert(m,c,n); }
  function quad(m,a,b,c,d,n) { tri(m,a,b,c,n);tri(m,a,c,d,n); }

  function box(name, center, size, mat) {
    const m=mesh(name,mat);
    const [x,y,z]=center, [w,h,d]=size.map(v=>v/2);
    const p=(a,b,c)=>[x+a*w,y+b*h,z+c*d];
    quad(m,p(-1,-1,1),p(1,-1,1),p(1,1,1),p(-1,1,1),[0,0,1]);
    quad(m,p(1,-1,-1),p(-1,-1,-1),p(-1,1,-1),p(1,1,-1),[0,0,-1]);
    quad(m,p(1,-1,1),p(1,-1,-1),p(1,1,-1),p(1,1,1),[1,0,0]);
    quad(m,p(-1,-1,-1),p(-1,-1,1),p(-1,1,1),p(-1,1,-1),[-1,0,0]);
    quad(m,p(-1,1,1),p(1,1,1),p(1,1,-1),p(-1,1,-1),[0,1,0]);
    quad(m,p(-1,-1,-1),p(1,-1,-1),p(1,-1,1),p(-1,-1,1),[0,-1,0]);
    return m;
  }
  function cylinder(name, start, end, radius, mat, sides=32) {
    const m=mesh(name,mat), axis=unit(sub(end,start));
    const u=unit(cross(Math.abs(axis[1])>.9?[1,0,0]:[0,1,0],axis));
    const v=cross(axis,u);
    const radial=t=>add(mul(u,Math.cos(t)),mul(v,Math.sin(t)));
    for(let i=0;i<sides;i++){
      const n=radial(i*2*Math.PI/sides), nn=radial((i+1)*2*Math.PI/sides);
      const a=add(start,mul(n,radius)),b=add(start,mul(nn,radius));
      const c=add(end,mul(nn,radius)),d=add(end,mul(n,radius));
      vert(m,a,n);vert(m,b,nn);vert(m,c,nn);vert(m,a,n);vert(m,c,nn);vert(m,d,n);
      tri(m,start,b,a,mul(axis,-1));tri(m,end,d,c,axis);
    }
    return m;
  }
  function fabric(rect, z, amplitude, mat) {
    const m=mesh("veil",mat);
    const folds=clamp(Math.round(rect.w/12),3,18);
    const nx=folds*12, ny=24;
    function point(u,v){
      const theta=u*folds*2*Math.PI;
      const swell=.68+.32*Math.sin(v*Math.PI/2);
      const wave=amplitude*swell*Math.cos(theta);
      return [rect.x-rect.w/2+rect.w*u,rect.top-rect.h*v,z+wave];
    }
    function normal(u,v){
      const a=sub(point(Math.min(1,u+.0001),v),point(Math.max(0,u-.0001),v));
      const b=sub(point(u,Math.min(1,v+.0001)),point(u,Math.max(0,v-.0001)));
      return unit(cross(b,a));
    }
    const emit=(u,v)=>vert(m,point(u,v),normal(u,v));
    for(let y=0;y<ny;y++) for(let x=0;x<nx;x++){
      const u=x/nx,v=y/ny,U=(x+1)/nx,V=(y+1)/ny;
      emit(u,v);emit(u,V);emit(U,V);emit(u,v);emit(U,V);emit(U,v);
    }
    return m;
  }

  // This is a plain-data copy, never a reference to the editor's state or images.
  function snapshot(layers) {
    return layers.map(o=>({
      name:o.name,x:o.x,y:o.y,w:o.w,h:o.h,color:o.color,a:o.a,
      hidden:!!o.hidden,paneCount:o.paneCount,handleHeight:o.handleHeight,
      photo:!!o.img,exterior:!!o.exteriorImg,texture:!!o.sillTexture
    }));
  }
  const visible = o=>!o.hidden && o.a>0;
  function size(o) {
    const w=Math.max(.2,o.w*CM_PER_PIXEL),h=Math.max(.2,o.h*CM_PER_PIXEL);
    return {x:(o.x+o.w/2-540)*CM_PER_PIXEL,top:(540-o.y)*CM_PER_PIXEL,
      y:(540-o.y-o.h/2)*CM_PER_PIXEL,w,h};
  }
  function build(layers) {
    const meshes=[];
    const [,win,sill,rod,veil,curtain]=layers;
    const windowRect=size(win), sillRect=size(sill), rodRect=size(rod);
    const {x,y,w,h,top}=windowRect;
    const panes=win.paneCount===1?1:2;
    const rail=Math.min(w,h)*.049;
    const frameMat=material(win.color,win.a/100,.12);
    const lipMat=material(win.color,win.a/100,.26);
    const glassMat=material("#e2eced",.92*win.a/100,.22);
    const handleMat=material("#827d72",win.a/100,.55);
    const frameDepth=Math.min(7,Math.max(.15,Math.min(w,h)*.06));
    const front=frameDepth/2;
    const handleLift=Math.min(2.2,rail*.5), handleRadius=Math.min(.65,rail*.15);
    const left=x-w/2,right=x+w/2;
    const railBox=(name,cx,cy,rw,rh)=>{
      meshes.push(box(name,[cx,cy,0],[rw,rh,frameDepth],frameMat));
      // A narrower raised trim adds an actual second profile step.
      meshes.push(box(name+"-profile",[cx,cy,front+.18],
        [rw*(rw>rh?.99:.76),rh*(rw>rh?.76:.99),.36],lipMat));
    };
    if(visible(win)){
      railBox("frame-top",x,top-rail/2,w,rail);
      railBox("frame-bottom",x,top-h+rail/2,w,rail);
      railBox("frame-left",left+rail/2,y,rail,h-2*rail);
      railBox("frame-right",right-rail/2,y,rail,h-2*rail);
      if(panes===2){
        railBox("frame-center-left",x-rail/2,y,rail*.97,h-2*rail);
        railBox("frame-center-right",x+rail/2,y,rail*.97,h-2*rail);
      }
      const openings=panes===1?[[left+rail,right-rail]]:[[left+rail,x-rail],[x+rail,right-rail]];
      openings.forEach(([a,b],i)=>{
        meshes.push(box("glass-"+(i+1),[(a+b)/2,y,-front*.58],
          [b-a,h-2*rail,Math.min(.5,frameDepth*.22)],glassMat));
      });
      const handleY=top-h*clamp((win.handleHeight??59)/100,.4,.7);
      const grip=Math.min(13,h*.13),plate=Math.min(3.2,rail*.64);
      const handleXs=panes===1?[right-rail/2]:[x-rail/2,x+rail/2];
      handleXs.forEach((hx,i)=>{
        const id="handle-"+(i+1);
        meshes.push(box(id+"-base",[hx,handleY,front+.65],[plate,Math.min(5,h*.1),.6],handleMat));
        meshes.push(cylinder(id+"-mount",[hx,handleY,front+.95],
          [hx,handleY,front+.95+handleLift],handleRadius,handleMat));
        meshes.push(cylinder(id+"-grip",[hx,handleY,front+.95+handleLift],
          [hx,handleY-grip,front+.95+handleLift],handleRadius,handleMat));
      });
    }
    // Distinct physical depths; the voile always lies in front of sill and handles.
    const sillFront=front+13;
    if(visible(sill)){
      const depth=sillFront+front;
      meshes.push(box("sill",[sillRect.x,sillRect.y,(sillFront-front)/2],
        [sillRect.w,sillRect.h,depth],material(sill.color,sill.a/100,.14)));
    }
    const rodRadius=Math.min(3.2,rodRect.h/2,rodRect.w/8);
    const rodZ=sillFront+rodRadius+1;
    if(visible(rod)){
      const l=rodRect.x-rodRect.w/2,r=rodRect.x+rodRect.w/2;
      const rm=material(rod.color,rod.a/100,.3);
      meshes.push(cylinder("rod",[l,rodRect.y,rodZ],[r,rodRect.y,rodZ],rodRadius,rm));
      const tip=Math.min(rodRadius*1.35,rodRect.w*.055);
      meshes.push(cylinder("rod-left-tip",[l-tip,rodRect.y,rodZ],[l,rodRect.y,rodZ],tip,rm));
      meshes.push(cylinder("rod-right-tip",[r,rodRect.y,rodZ],[r+tip,rodRect.y,rodZ],tip,rm));
    }
    const cloth=visible(veil)?veil:visible(curtain)?curtain:null;
    if(cloth){
      const r=size(cloth), folds=clamp(Math.round(r.w/12),3,18);
      const amplitude=Math.min(2.2,r.w/folds/8);
      const z=rodZ+rodRadius+amplitude+.7;
      meshes.push(fabric(r,z,amplitude,material("#ffffff",clamp(cloth.a/100*.88,.01,.88),.07)));
    }
    return {meshes,panes};
  }
  function bounds(meshes) {
    const min=[Infinity,Infinity,Infinity], max=[-Infinity,-Infinity,-Infinity];
    for(const m of meshes) for(let i=0;i<m.vertices.length;i+=6)
      for(let j=0;j<3;j++){
        min[j]=Math.min(min[j],m.vertices[i+j]);max[j]=Math.max(max[j],m.vertices[i+j]);
      }
    return meshes.length?{min,max}:{min:[-108,-108,0],max:[108,108,0]};
  }
  function camera(model, degrees) {
    const {min,max}=bounds(model.meshes);
    const target=min.map((v,i)=>(v+max[i])/2);
    const span=max.map((v,i)=>v-min[i]);
    const fov=40*Math.PI/180, angle=degrees*Math.PI/180;
    // Fit both views with a square field, while respecting original relative positions.
    const distance=Math.max(216,span[0],span[1],Math.hypot(span[0],span[2]))*.56/Math.tan(fov/2)+span[2];
    const eye=add(target,[Math.sin(angle)*distance,0,Math.cos(angle)*distance]);
    return {eye,target,fov,near:1,far:distance+Math.max(...span)*3+100};
  }
  globalThis.Curtain3DGeometry={snapshot,build,bounds,camera,box,cylinder,fabric,material,add,sub,mul,cross,dot,unit};
})();
