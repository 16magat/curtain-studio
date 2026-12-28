// Named product-photo views, calculated once from the already-built scene.
// These poses are camera-only; the meshes, materials and lights are untouched.
(() => {
  "use strict";
  const G=globalThis.Curtain3DGeometry,C=globalThis.Curtain3DCamera;
  const angles={front:0,left15:-15,right15:15,right30:30};

  function create(model){
    const poses=new Map();
    for(const [id,angle] of Object.entries(angles)){
      const {eye,target}=G.camera(model,angle);
      poses.set(id,{eye,target,focal:50});
    }
    const sides=model.meshes.filter(m=>m.name.startsWith("drape-"));
    const cloth=sides.length?[sides[0]]:model.meshes.filter(mesh=>mesh.name==="veil");
    if(cloth.length){
      const fabric=G.bounds(cloth),scene=G.bounds(model.meshes);
      const width=fabric.max[0]-fabric.min[0],height=fabric.max[1]-fabric.min[1];
      // Aim within the fabric, away from the central window rail. A modest
      // oblique angle reveals the folds, rather than looking at the frame.
      const target=[
        fabric.min[0]+width*.29,
        fabric.min[1]+height*.53,
        (fabric.min[2]+fabric.max[2])/2
      ];
      const focal=100,angle=12*Math.PI/180;
      // The visible patch is about a third of the shorter fabric dimension.
      // Keep at least the existing clearance ahead of every scene object.
      const distance=Math.max(
        Math.min(width,height)*.34/(2*Math.tan(C.fovFor(focal)/2)),
        (scene.max[2]-target[2]+C.MIN_CLEARANCE+1)/Math.cos(angle)
      );
      const eye=G.add(target,[Math.sin(angle)*distance,0,Math.cos(angle)*distance]);
      poses.set("detail",{eye,target,focal});
    }
    return {
      has:id=>poses.has(id),
      get(id){
        const pose=poses.get(id);
        return pose?{eye:pose.eye.slice(),target:pose.target.slice(),focal:pose.focal}:null;
      }
    };
  }
  globalThis.Curtain3DCameraPresets={create};
})();
