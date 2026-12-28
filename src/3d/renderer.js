// Small local WebGL renderer. No texture/network loader or animation loop.
(() => {
  "use strict";
  const G=globalThis.Curtain3DGeometry;
  const vertexSource=`
    attribute vec3 aPosition;
    attribute vec3 aNormal;
    uniform mat4 uView;
    uniform mat4 uProjection;
    uniform mat4 uLightView;
    uniform mat4 uLightProjection;
    varying vec3 vNormal;
    varying vec3 vPosition;
    varying vec4 vLightClip;
    varying float vLightDepth;
    varying mediump vec3 vLightNormal;
    void main() {
      vNormal = aNormal;
      vPosition = aPosition;
      vec4 lightView=uLightView*vec4(aPosition,1.0);
      vLightClip=uLightProjection*lightView;
      vLightNormal=mat3(uLightView)*aNormal;
      vLightDepth=-lightView.z;
      gl_Position = uProjection * uView * vec4(aPosition, 1.0);
    }
  `;
  const fragmentSource=`
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    uniform vec3 uColor;
    uniform float uAlpha;
    uniform float uShine;
    uniform vec3 uEye;
    uniform vec3 uLightEye;
    uniform vec3 uLightColor;
    uniform float uIntensity;
    uniform float uReferenceDistance;
    uniform float uLightSize;
    uniform float uSoftness;
    uniform float uLightFar;
    uniform float uShadowResolution;
    uniform float uLightTan;
    uniform sampler2D uOpaqueShadow;
    uniform sampler2D uTranslucentShadow;
    uniform float uFabric;
    uniform float uRoomSurface;
    uniform float uRoomReceiver;
    varying vec3 vNormal;
    varying vec3 vPosition;
    varying vec4 vLightClip;
    varying float vLightDepth;
    varying mediump vec3 vLightNormal;
    ${globalThis.Curtain3DRoomMaterials?.shader??"vec3 roomMaterial(vec3 color,vec3 p,float surface){return color;}"}
    float depthOf(vec4 sampleValue){return sampleValue.r+sampleValue.g/255.0;}
    float visibility(vec3 n,vec3 key){
      vec2 uv=vLightClip.xy/vLightClip.w*0.5+0.5;
      if(vLightClip.w<=0.0||uv.x<0.0||uv.x>1.0||uv.y<0.0||uv.y>1.0)return 1.0;
      float depth=vLightDepth/uLightFar;
      // Bias in scene centimetres, with a larger allowance at grazing angles.
      float bias=(0.20+0.45*(1.0-abs(dot(n,key))))/uLightFar;
      float nearBlock=min(depthOf(texture2D(uOpaqueShadow,uv)),depthOf(texture2D(uTranslucentShadow,uv)));
      float gap=max(0.0,(depth-nearBlock)*uLightFar);
      float spread=uLightSize*gap/max(1.0,nearBlock*uLightFar);
      float pixelSpread=spread*uShadowResolution/max(1.0,2.0*vLightDepth*uLightTan);
      // A small fixed filter prevents aliasing even with hard shadows.
      // Source size and blocker distance broaden the penumbra approximation.
      float radius=clamp(0.65+uSoftness*(1.8+uLightSize*0.025+pixelSpread),0.65,10.0);
      // Large flat room receivers need depth evaluated at each shadow texel,
      // not the center fragment's depth. Otherwise oblique walls self-shadow
      // along the outline of the entire light frustum.
      vec3 planeNormal=normalize(vLightNormal);
      vec3 centerRay=vec3((uv*2.0-1.0)*uLightTan,-1.0);
      float plane=dot(planeNormal,centerRay)*vLightDepth;
      float light=0.0;
      for(int y=0;y<4;y++)for(int x=0;x<4;x++){
        vec2 tap=uv+(vec2(float(x),float(y))-1.5)*radius/(1.5*uShadowResolution);
        vec4 opaque=texture2D(uOpaqueShadow,tap);
        vec4 trans=texture2D(uTranslucentShadow,tap);
        float receiverDepth=depth;
        if(uRoomReceiver>0.5){
          vec2 texel=(clamp(floor(tap*uShadowResolution),vec2(0.0),vec2(uShadowResolution-1.0))+0.5)/uShadowResolution;
          vec3 ray=vec3((texel*2.0-1.0)*uLightTan,-1.0);
          float divisor=dot(planeNormal,ray);
          if(abs(divisor)>0.001)receiverDepth=clamp(plane/divisor/uLightFar,0.0,1.0);
        }
        // Soften the depth comparison on curved cloth. A binary cutoff
        // produces visible bands across a fold under magnification.
        vec2 delta=receiverDepth-vec2(depthOf(opaque),depthOf(trans))-bias;
        vec2 blocked=step(vec2(0.0),delta);
        if(uFabric>0.0)blocked=smoothstep(vec2(0.0),vec2(4.0),delta*uLightFar);
        float a=blocked.x*opaque.b;
        float b=blocked.y*trans.b;
        light+=(1.0-a)*(1.0-b);
      }
      return light/16.0;
    }
    void main() {
      vec3 n=normalize(vNormal);
      if(!gl_FrontFacing)n=-n;
      vec3 lightVector=uLightEye-vPosition;
      vec3 key=normalize(lightVector);
      vec3 fill=normalize(vec3(0.7,0.2,0.6));
      vec3 view=normalize(uEye-vPosition);
      float ndl=dot(n,key);
      // A two-sided approximation of light transmitted by the white voile.
      float diffuse=mix(max(ndl,0.0),0.15+0.85*abs(ndl),max(0.0,2.0*uFabric-1.0));
      float distanceRatio=uReferenceDistance/max(1.0,length(lightVector));
      float att=clamp(distanceRatio*distanceRatio,0.22,1.6);
      float direct=uIntensity*att*visibility(n,key);
      float ambient=0.53+0.10*max(dot(n,fill),0.0);
      float specular=uShine*0.12*pow(max(dot(n,normalize(key+view)),0.0),18.0);
      vec3 base=roomMaterial(uColor,vPosition,uRoomSurface);
      vec3 color=base*ambient+uLightColor*direct*(base*0.56*diffuse+vec3(specular));
      // A smooth highlight shoulder keeps detail on high-intensity white surfaces.
      color=min(color,vec3(0.82))+0.17*(1.0-exp(-max(color-0.82,vec3(0.0))/0.17));
      gl_FragColor=vec4(color,uAlpha);
    }
  `;
  function viewMatrix(eye,target) {
    const z=G.unit(G.sub(eye,target));
    const x=G.unit(G.cross([0,1,0],z)), y=G.cross(z,x);
    return new Float32Array([
      x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,
      -G.dot(x,eye),-G.dot(y,eye),-G.dot(z,eye),1
    ]);
  }
  function projectionMatrix(fov,aspect,near,far) {
    const f=1/Math.tan(fov/2), n=1/(near-far);
    return new Float32Array([f/aspect,0,0,0,0,f,0,0,0,0,(far+near)*n,-1,0,0,2*far*near*n,0]);
  }
  function compile(gl,type,source) {
    const shader=gl.createShader(type);
    if(!shader) throw Error("Не удалось создать шейдер WebGL.");
    gl.shaderSource(shader,source);gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)){
      const log=gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);throw Error("Устройство не поддерживает шейдеры студии. "+(log||""));
    }
    return shader;
  }
  function program(gl,vs=vertexSource,fs=fragmentSource) {
    let v,f,p;
    try{
      v=compile(gl,gl.VERTEX_SHADER,vs);
      f=compile(gl,gl.FRAGMENT_SHADER,fs);
      p=gl.createProgram();
      if(!p) throw Error("Не удалось создать программу WebGL.");
      gl.attachShader(p,v);gl.attachShader(p,f);gl.linkProgram(p);
      if(!gl.getProgramParameter(p,gl.LINK_STATUS)) throw Error("Не удалось запустить шейдеры студии. "+(gl.getProgramInfoLog(p)||""));
      return p;
    } catch(err){ if(p)gl.deleteProgram(p);throw err; }
    finally{if(v)gl.deleteShader(v);if(f)gl.deleteShader(f);}
  }

  function create(canvas,model,room=null) {
    const gl=canvas.getContext("webgl", {
      alpha:false,antialias:true,depth:true,preserveDrawingBuffer:true
    });
    if(!gl) throw Error("WebGL недоступен. Вернитесь в 2D или включите аппаратное ускорение браузера.");
    let p, shadows, disposed=false;
    const records=[];
    function dispose(){
      if(disposed)return;
      disposed=true;
      shadows?.dispose();
      for(const r of records)gl.deleteBuffer(r.buffer);
      if(p)gl.deleteProgram(p);
      // The launcher removes its context-loss listener before explicitly releasing.
      const lose=gl.getExtension("WEBGL_lose_context");
      if(lose)lose.loseContext();
    }
    try{
      p=program(gl);
      function upload(m,isRoom=false){
        const buffer=gl.createBuffer();
        if(!buffer)throw Error("Недостаточно ресурсов WebGL.");
        const {min,max}=G.bounds([m]);
        records.push({room:isRoom,vertices:m.vertices,name:m.name,buffer,count:m.vertices.length/6,mat:m.material,
          center:min.map((v,i)=>(v+max[i])/2)});
        gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
        gl.bufferData(gl.ARRAY_BUFFER,m.vertices instanceof Float32Array?m.vertices:new Float32Array(m.vertices),gl.STATIC_DRAW);
      }
      model.meshes.forEach(m=>upload(m));
      room?.meshes.forEach(m=>upload(m,true));
      function syncFabric(){
        // Match by vertex identity. Color and opacity edits reuse the GPU buffer.
        const current=new Map(model.meshes.map(m=>[m.vertices,m]));
        for(let i=records.length-1;i>=0;i--){
          const r=records[i],mesh=current.get(r.vertices);
          if(r.room)continue;
          if(mesh){ r.mat=mesh.material;current.delete(r.vertices); }
          else { gl.deleteBuffer(r.buffer);records.splice(i,1); }
        }
        current.forEach(m=>upload(m));
        shadows.invalidate();
      }
      shadows=globalThis.Curtain3DShadows.create(gl,records,program,viewMatrix,projectionMatrix);
      const defaultLight=globalThis.Curtain3DLighting.create(model);
      const position=gl.getAttribLocation(p,"aPosition"),normal=gl.getAttribLocation(p,"aNormal");
      const u={};
      for(const name of ["View","Projection","Eye","Color","Alpha","Shine","LightView","LightProjection",
        "LightEye","LightColor","Intensity","ReferenceDistance","LightSize","Softness","LightFar",
        "ShadowResolution","LightTan","OpaqueShadow","TranslucentShadow","Fabric","RoomSurface","RoomReceiver"])
        u[name]=gl.getUniformLocation(p,"u"+name);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.clearColor(1,1,1,1);
      gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
      function render(view,light=defaultLight.pose()) {
        if(disposed||gl.isContextLost())throw Error("Контекст WebGL потерян. Откройте студию заново.");
        const camera=typeof view==="number"?G.camera(model,view):view;
        // Background mode changes the actual draw/caster list, not camera
        // fitting. Material-only edits do not invalidate geometry/depth.
        const interior=room?.isInterior()??false;
        const active=interior?records:records.filter(r=>!r.room);
        if(interior)light=room.shadowLight(light);
        const shadow=shadows.update(light,active,interior?"room":"catalog");shadows.bind();
        gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);
        gl.depthMask(true);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
        gl.useProgram(p);
        gl.uniformMatrix4fv(u.View,false,viewMatrix(camera.eye,camera.target));
        gl.uniformMatrix4fv(u.Projection,false,projectionMatrix(camera.fov,
          gl.drawingBufferWidth/gl.drawingBufferHeight,camera.near,interior?room.cameraFar(camera):camera.far));
        gl.uniform3fv(u.Eye,camera.eye);
        gl.uniformMatrix4fv(u.LightView,false,shadow.view);
        gl.uniformMatrix4fv(u.LightProjection,false,shadow.projection);
        gl.uniform3fv(u.LightEye,light.eye);gl.uniform3fv(u.LightColor,light.color);
        gl.uniform1f(u.Intensity,light.intensity);gl.uniform1f(u.ReferenceDistance,light.referenceDistance);
        gl.uniform1f(u.LightSize,light.size);gl.uniform1f(u.Softness,light.softness);
        gl.uniform1f(u.LightFar,light.far);gl.uniform1f(u.LightTan,Math.tan(light.fov/2));
        gl.uniform1f(u.ShadowResolution,shadows.resolution);
        gl.uniform1i(u.OpaqueShadow,0);gl.uniform1i(u.TranslucentShadow,1);
        gl.enableVertexAttribArray(position);gl.enableVertexAttribArray(normal);
        function draw(r){
          gl.bindBuffer(gl.ARRAY_BUFFER,r.buffer);
          gl.vertexAttribPointer(position,3,gl.FLOAT,false,24,0);
          gl.vertexAttribPointer(normal,3,gl.FLOAT,false,24,12);
          gl.uniform3fv(u.Color,r.mat.color);
          gl.uniform1f(u.Alpha,r.mat.alpha);gl.uniform1f(u.Shine,r.mat.shine);
          gl.uniform1f(u.RoomSurface,r.mat.surface??0);
          gl.uniform1f(u.RoomReceiver,r.room?1:0);
          gl.uniform1f(u.Fabric,r.name==="veil"?1:r.name.startsWith("drape-") ? 0.5 : 0);
          if(r.name==="veil"||r.name.startsWith("drape-"))gl.disable(gl.CULL_FACE);else gl.enable(gl.CULL_FACE);
          gl.drawArrays(gl.TRIANGLES,0,r.count);
        }
        // Depth-writing opaque meshes first, then transparent meshes back to front.
        gl.disable(gl.BLEND);
        active.filter(r=>r.mat.alpha>=1).forEach(draw);
        gl.enable(gl.BLEND);gl.depthMask(false);
        const direction=G.unit(G.sub(camera.eye,camera.target));
        const depth=r=>G.dot(G.sub(camera.eye,r.center),direction);
        active.filter(r=>r.mat.alpha<1).sort((a,b)=>depth(b)-depth(a)).forEach(draw);
        gl.depthMask(true);gl.disable(gl.BLEND);
        gl.disableVertexAttribArray(position);gl.disableVertexAttribArray(normal);
        gl.bindBuffer(gl.ARRAY_BUFFER,null);
      }
      return {render,syncFabric,dispose};
    }catch(err){
      dispose();throw err;
    }
  }
  globalThis.Curtain3DRenderer={create,viewMatrix,projectionMatrix};
})();
