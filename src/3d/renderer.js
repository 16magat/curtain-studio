// Small local WebGL renderer. No texture/network loader or animation loop.
(() => {
  "use strict";
  const G=globalThis.Curtain3DGeometry;
  const vertexSource=`
    attribute vec3 aPosition;
    attribute vec3 aNormal;
    uniform mat4 uView;
    uniform mat4 uProjection;
    varying vec3 vNormal;
    varying vec3 vPosition;
    void main() {
      vNormal = aNormal;
      vPosition = aPosition;
      gl_Position = uProjection * uView * vec4(aPosition, 1.0);
    }
  `;
  const fragmentSource=`
    precision mediump float;
    uniform vec3 uColor;
    uniform float uAlpha;
    uniform float uShine;
    uniform vec3 uEye;
    varying vec3 vNormal;
    varying vec3 vPosition;
    void main() {
      vec3 n = normalize(vNormal);
      if (!gl_FrontFacing) n = -n;
      vec3 key = normalize(vec3(-0.65, 0.85, 0.8));
      vec3 fill = normalize(vec3(0.7, 0.2, 0.6));
      vec3 view = normalize(uEye - vPosition);
      float diffuse = 0.61 + 0.29 * max(dot(n,key),0.0) + 0.10 * max(dot(n,fill),0.0);
      float specular = uShine * 0.20 * pow(max(dot(n,normalize(key+view)),0.0),18.0);
      gl_FragColor = vec4(min(vec3(1.0), uColor * diffuse + vec3(specular)),uAlpha);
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
      gl.deleteShader(shader);throw Error("Устройство не поддерживает шейдеры студии.");
    }
    return shader;
  }
  function program(gl) {
    let v,f,p;
    try{
      v=compile(gl,gl.VERTEX_SHADER,vertexSource);
      f=compile(gl,gl.FRAGMENT_SHADER,fragmentSource);
      p=gl.createProgram();
      if(!p) throw Error("Не удалось создать программу WebGL.");
      gl.attachShader(p,v);gl.attachShader(p,f);gl.linkProgram(p);
      if(!gl.getProgramParameter(p,gl.LINK_STATUS)) throw Error("Не удалось запустить шейдеры студии.");
      return p;
    } catch(err){ if(p)gl.deleteProgram(p);throw err; }
    finally{if(v)gl.deleteShader(v);if(f)gl.deleteShader(f);}
  }

  function create(canvas,model) {
    const gl=canvas.getContext("webgl", {
      alpha:false,antialias:true,depth:true,preserveDrawingBuffer:true
    });
    if(!gl) throw Error("WebGL недоступен. Вернитесь в 2D или включите аппаратное ускорение браузера.");
    let p, disposed=false;
    const records=[];
    function dispose(){
      if(disposed)return;
      disposed=true;
      for(const r of records)gl.deleteBuffer(r.buffer);
      if(p)gl.deleteProgram(p);
      // The launcher removes its context-loss listener before explicitly releasing.
      const lose=gl.getExtension("WEBGL_lose_context");
      if(lose)lose.loseContext();
    }
    try{
      p=program(gl);
      for(const m of model.meshes){
        const buffer=gl.createBuffer();
        if(!buffer)throw Error("Недостаточно ресурсов WebGL.");
        const {min,max}=G.bounds([m]);
        records.push({name:m.name,buffer,count:m.vertices.length/6,mat:m.material,
          center:min.map((v,i)=>(v+max[i])/2)});
        gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
        gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(m.vertices),gl.STATIC_DRAW);
      }
      const position=gl.getAttribLocation(p,"aPosition"),normal=gl.getAttribLocation(p,"aNormal");
      const u={};
      for(const name of ["View","Projection","Eye","Color","Alpha","Shine"])
        u[name]=gl.getUniformLocation(p,"u"+name);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.clearColor(1,1,1,1);
      gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
      function render(view) {
        if(disposed||gl.isContextLost())throw Error("Контекст WebGL потерян. Откройте студию заново.");
        const camera=typeof view==="number"?G.camera(model,view):view;
        gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);
        gl.depthMask(true);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
        gl.useProgram(p);
        gl.uniformMatrix4fv(u.View,false,viewMatrix(camera.eye,camera.target));
        gl.uniformMatrix4fv(u.Projection,false,projectionMatrix(camera.fov,
          gl.drawingBufferWidth/gl.drawingBufferHeight,camera.near,camera.far));
        gl.uniform3fv(u.Eye,camera.eye);
        gl.enableVertexAttribArray(position);gl.enableVertexAttribArray(normal);
        function draw(r){
          gl.bindBuffer(gl.ARRAY_BUFFER,r.buffer);
          gl.vertexAttribPointer(position,3,gl.FLOAT,false,24,0);
          gl.vertexAttribPointer(normal,3,gl.FLOAT,false,24,12);
          gl.uniform3fv(u.Color,r.mat.color);
          gl.uniform1f(u.Alpha,r.mat.alpha);gl.uniform1f(u.Shine,r.mat.shine);
          if(r.name==="veil")gl.disable(gl.CULL_FACE);else gl.enable(gl.CULL_FACE);
          gl.drawArrays(gl.TRIANGLES,0,r.count);
        }
        // Depth-writing opaque meshes first, then transparent meshes back to front.
        gl.disable(gl.BLEND);
        records.filter(r=>r.mat.alpha>=1).forEach(draw);
        gl.enable(gl.BLEND);gl.depthMask(false);
        const direction=G.unit(G.sub(camera.eye,camera.target));
        const depth=r=>G.dot(G.sub(camera.eye,r.center),direction);
        records.filter(r=>r.mat.alpha<1).sort((a,b)=>depth(b)-depth(a)).forEach(draw);
        gl.depthMask(true);gl.disable(gl.BLEND);
        gl.bindBuffer(gl.ARRAY_BUFFER,null);
      }
      return {render,dispose};
    }catch(err){
      dispose();throw err;
    }
  }
  globalThis.Curtain3DRenderer={create,viewMatrix,projectionMatrix};
})();
