// WebGL 1 shadow maps, without optional depth-texture extensions.
// Nearest opaque depth and nearest translucent depth/opacity are stored separately.
(() => {
  "use strict";
  const vertex=`
    attribute vec3 aPosition;
    uniform mat4 uLightView;
    uniform mat4 uLightProjection;
    uniform float uLightFar;
    varying float vDepth;
    void main(){
      vec4 view=uLightView*vec4(aPosition,1.0);
      vDepth=-view.z/uLightFar;
      gl_Position=uLightProjection*view;
    }
  `;
  const fragment=`
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    varying float vDepth;
    uniform float uOpacity;
    void main(){
      float d=clamp(vDepth,0.0,0.99999)*255.0;
      gl_FragColor=vec4(floor(d)/255.0,fract(d),uOpacity,1.0);
    }
  `;
  function create(gl,records,program,viewMatrix,projectionMatrix){
    const resolution=Math.min(1024,gl.getParameter(gl.MAX_TEXTURE_SIZE),gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
    const textures=[];
    let framebuffer,depth,p,cache,disposed=false;
    function dispose(){
      if(disposed)return;disposed=true;
      for(const t of textures)gl.deleteTexture(t);
      if(depth)gl.deleteRenderbuffer(depth);
      if(framebuffer)gl.deleteFramebuffer(framebuffer);
      if(p)gl.deleteProgram(p);
    }
    try{
      p=program(gl,vertex,fragment);
      framebuffer=gl.createFramebuffer();depth=gl.createRenderbuffer();
      if(!framebuffer||!depth)throw Error("Недостаточно ресурсов для студийных теней.");
      gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);
      gl.bindRenderbuffer(gl.RENDERBUFFER,depth);
      gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,resolution,resolution);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);
      for(let i=0;i<2;i++){
        const tex=gl.createTexture();
        if(!tex)throw Error("Недостаточно ресурсов для студийных теней.");
        textures.push(tex);gl.bindTexture(gl.TEXTURE_2D,tex);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,resolution,resolution,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
        for(const param of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,param,gl.NEAREST);
        for(const param of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,param,gl.CLAMP_TO_EDGE);
        gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);
        if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)
          throw Error("Устройство не поддерживает карты студийных теней.");
      }
      gl.bindTexture(gl.TEXTURE_2D,null);gl.bindRenderbuffer(gl.RENDERBUFFER,null);
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      const position=gl.getAttribLocation(p,"aPosition"),u={};
      for(const name of ["LightView","LightProjection","LightFar","Opacity"])
        u[name]=gl.getUniformLocation(p,"u"+name);
      function update(light,active=records,visibilityKey=""){
        // Camera, intensity, temperature, size and softness never invalidate geometry/depth.
        const key=light.eye.join(",")+":"+light.target.join(",")+":"+light.fov+":"+light.near+":"+light.far+":"+visibilityKey;
        if(cache?.key===key)return cache;
        const view=viewMatrix(light.eye,light.target);
        const projection=projectionMatrix(light.fov,1,light.near,light.far);
        // Unbind maps before rendering into them: no framebuffer feedback loop.
        for(let i=0;i<2;i++){
          gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,null);
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);
        gl.viewport(0,0,resolution,resolution);
        gl.useProgram(p);gl.uniformMatrix4fv(u.LightView,false,view);
        gl.uniformMatrix4fv(u.LightProjection,false,projection);gl.uniform1f(u.LightFar,light.far);
        gl.enable(gl.DEPTH_TEST);gl.depthMask(true);gl.disable(gl.BLEND);
        gl.disable(gl.CULL_FACE);gl.disable(gl.DITHER);
        gl.enableVertexAttribArray(position);
        gl.clearColor(1,1,0,1);
        for(let i=0;i<2;i++){
          gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,textures[i],0);
          gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
          for(const r of active){
            // Glass receives shadows but transmits the key light.
            if(r.name.startsWith("glass-")||(r.mat.alpha>=1)!==(i===0))continue;
            gl.bindBuffer(gl.ARRAY_BUFFER,r.buffer);
            gl.vertexAttribPointer(position,3,gl.FLOAT,false,24,0);
            gl.uniform1f(u.Opacity,i===0?1:r.mat.alpha*.65);
            gl.drawArrays(gl.TRIANGLES,0,r.count);
          }
        }
        gl.disableVertexAttribArray(position);
        gl.bindFramebuffer(gl.FRAMEBUFFER,null);
        gl.clearColor(1,1,1,1);gl.enable(gl.DITHER);
        cache={key,view,projection};
        return cache;
      }
      function bind(){
        for(let i=0;i<2;i++){
          gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,textures[i]);
        }
        gl.activeTexture(gl.TEXTURE0);
      }
      return {update,bind,dispose,resolution,invalidate(){cache=null;}};
    }catch(err){
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);dispose();throw err;
    }
  }
  globalThis.Curtain3DShadows={create};
})();
