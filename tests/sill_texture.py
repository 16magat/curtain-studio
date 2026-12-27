"""Chromium regression for local sill textures; synthetic data, no external assets."""
import base64
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
target = Path(os.environ.get("EDITOR", root / "index.html"))
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM"),
        args=["--disable-gpu", "--disable-accelerated-2d-canvas"])
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(target.resolve().as_uri())
    evaluate = page.evaluate
    panel = page.locator("#sill-texture-panel")
    assert not panel.is_visible()
    evaluate("""() => {
      sel=2;state.forEach((o,i)=>o.hidden=i!==2);sync();
      window.snapshot=()=>c.getImageData(0,0,1080,1080).data;
      window.compareOutside=()=>{
        const {x,y,w,h}=state[2],data=snapshot();let outside=0,inside=0,maxOutside=0;
        for(let py=0;py<1080;py++)for(let px=0;px<1080;px++){
          const i=(py*1080+px)*4;
          // Compare alpha and actual composited colors over black and white.
          // Raw RGB is unstable for near-transparent shadow pixels.
          const a=data[i+3], b=window.baseline[i+3];
          let delta=Math.abs(a-b);
          for(let k=0;k<3;k++){
            const diff=(data[i+k]*a-window.baseline[i+k]*b)/255;
            delta=Math.max(delta,Math.abs(diff),Math.abs(diff+b-a));
          }
          if(px>=x&&px<x+w&&py>=y&&py<y+h){if(delta>4)inside++;}
          else{maxOutside=Math.max(maxOutside,delta);if(delta>4)outside++;}
        }
        return {outside,inside,maxOutside};
      };
    }""")
    assert panel.is_visible() and page.locator("#sill-texture-reset").is_disabled()
    other_layers = evaluate("JSON.stringify(state.filter((_,i)=>i!==2))")

    def fixture(width, height, mime, material="grid"):
        url = evaluate("""({width,height,mime,material})=>{
          const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
          const ctx=canvas.getContext('2d');
          if(material==='grid'){
            for(let x=0;x<4;x++)for(let y=0;y<4;y++){
              ctx.fillStyle=`rgb(${35+x*55},${35+y*55},${180-x*20-y*15})`;
              ctx.fillRect(x*width/4,y*height/4,width/4,height/4);
            }
          }else{
            const pixels=ctx.createImageData(width,height);
            for(let y=0;y<height;y++)for(let x=0;x<width;x++){
              const v=Math.sin(y*.19+2*Math.sin(x*.025))*11+Math.sin(y*.78+x*.02)*5;
              const vein=30*Math.exp(-Math.pow(Math.sin(x*.024+y*.022+Math.sin(y*.055)*.55),2)*30);
              const rgb=material==='marble'?[230-vein,228-vein,223-vein]:
                material==='walnut'?[91+v,54+v*.7,31+v*.5]:[175+v,127+v*.8,76+v*.6];
              const i=(y*width+x)*4;
              pixels.data.set([...rgb,255],i);
            }
            ctx.putImageData(pixels,0,0);
          }
          return canvas.toDataURL(mime,1);
        }""", {"width":width,"height":height,"mime":mime,"material":material})
        assert url.startswith("data:"+mime+";")
        return base64.b64decode(url.split(",",1)[1])

    def upload(data,mime,ext):
        evaluate("window.previousMaterial = state[2].sillTexture")
        page.set_input_files("#sill-texture-file", {"name":"sample."+ext,"mimeType":mime,"buffer":data})
        page.wait_for_function("state[2].sillTexture && state[2].sillTexture !== window.previousMaterial")
        assert "Текстура загружена" in page.locator("#sill-texture-status").inner_text()

    # Optional reproducible material swatches for the manual/demo check.
    demo_dir = os.getenv("SILL_DEMO_DIR")
    if demo_dir:
        destination=Path(demo_dir);destination.mkdir(parents=True,exist_ok=True)
        for name,mime,ext in [("oak","image/png","png"),("walnut","image/jpeg","jpg"),
                             ("marble","image/webp","webp")]:
            (destination/(name+"."+ext)).write_bytes(fixture(640,320,mime,name))
        print("Demo swatches:",destination)

    for w,h,iw,ih,mime,ext in [(790,26,800,400,"image/png","png"),
           (220,64,200,800,"image/jpeg","jpg"), (1000,48,500,500,"image/webp","webp")]:
        evaluate("""({w,h})=>{
          const o=state[2];delete o.sillTexture;Object.assign(o,{x:Math.floor((1080-w)/2),y:500,w,h});
          sync();window.baseline=snapshot();
        }""", {"w":w,"h":h})
        original=evaluate("cv.toDataURL()")
        upload(fixture(iw,ih,mime),mime,ext)
        result=evaluate("compareOutside()")
        assert result["inside"] > w*h/4 and result["outside"] == 0, result
        # Check actual buffer pixels against the centered cover geometry. Samples
        # near encoded color boundaries are skipped to avoid interpolation artifacts.
        result=evaluate("""({iw,ih})=>{
          const o=state[2],canvas=sillMaterial(o),ctx=canvas.getContext('2d');
          const {w,h}=o,s=Math.max(w/iw,h/ih),left=(w-iw*s)/2,top=(h-ih*s)/2;
          const mismatches=[];let checked=0;
          for(const fx of [.13,.29,.43,.57,.71,.87])for(const fy of [.19,.4,.6,.81]){
            const px=Math.floor(w*fx),py=Math.floor(h*fy);
            const u=(px+.5-left)/s*4/iw,v=(py+.5-top)/s*4/ih;
            if(Math.abs(u-Math.round(u))<.035||Math.abs(v-Math.round(v))<.035)continue;
            const i=Math.floor(u),j=Math.floor(v),expected=[35+i*55,35+j*55,180-i*20-j*15,255];
            const actual=Array.from(ctx.getImageData(px,py,1,1).data);
            if(actual.some((a,k)=>Math.abs(a-expected[k])>30))mismatches.push({actual,expected,fx,fy});
            checked++;
          }
          return {checked,mismatches};
        }""", {"iw":iw,"ih":ih})
        assert result["checked"]>=4 and not result["mismatches"], result
        with_texture=evaluate("cv.toDataURL()")
        page.click("#sill-texture-reset")
        assert not evaluate("!!state[2].sillTexture") and evaluate("cv.toDataURL()") == original
        page.click("#undo")
        assert evaluate("cv.toDataURL()") == with_texture
    assert evaluate("JSON.stringify(state.filter((_,i)=>i!==2))") == other_layers

    # Resize the same retained material; presets retain it without serializing it.
    evaluate("window.currentMaterial=state[2].sillTexture")
    page.fill("#custom-preset-name", "Textured sill")
    page.click("#custom-preset-save")
    assert not evaluate("localStorage.getItem('curtain-studio.presets.v1').includes('sillTexture')")
    evaluate("""() => {state[2].w=260;state[2].h=85;sync();}""")
    assert evaluate("state[2].sillTexture===currentMaterial && sillMaterial(state[2]).width===260")
    page.click("#custom-preset-apply")
    assert evaluate("state[2].sillTexture===currentMaterial && state[2].w===1000")
    page.click("#undo")
    assert evaluate("state[2].sillTexture===currentMaterial && state[2].w===260")

    # Actual exports: correct signatures, size and sample colors including lighting.
    for mime,ext in [("image/png","png"),("image/jpeg","jpg"),("image/webp","webp")]:
        page.select_option("#export-format",mime)
        with page.expect_download() as dl:
            page.click("#export")
        assert dl.value.suggested_filename.endswith("."+ext)
        binary=dl.value.path().read_bytes()
        assert (binary.startswith(b"\x89PNG\r\n\x1a\n") if ext=="png" else
                binary.startswith(b"\xff\xd8\xff") if ext=="jpg" else
                binary[:4]==b"RIFF" and binary[8:12]==b"WEBP")
        result=evaluate("""async ({data,mime})=>{
          const bytes=Uint8Array.from(atob(data),s=>s.charCodeAt(0));
          const image=await createImageBitmap(new Blob([bytes],{type:mime}));
          const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
          const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);
          const {x,y,w,h}=state[2];const errors=[];
          for(const fx of [.2,.4,.6,.8]){
            const px=Math.floor(x+w*fx),py=Math.floor(y+h*.45);
            const a=c.getImageData(px,py,1,1).data,b=ctx.getImageData(px,py,1,1).data;
            errors.push(Math.max(...a.map((v,i)=>Math.abs(v-b[i]))));
          }
          return {size:[image.width,image.height],errors};
        }""", {"data":base64.b64encode(binary).decode(),"mime":mime})
        assert result["size"]==[1080,1080] and max(result["errors"])<=(0 if ext=="png" else 40),result

    before=evaluate("cv.toDataURL()")
    page.set_input_files("#sill-texture-file",{"name":"bad.png","mimeType":"image/png","buffer":b"broken"})
    page.wait_for_function("$('sill-texture-status').textContent.includes('Не удалось')")
    assert evaluate("cv.toDataURL()") == before
    page.click("#lock")
    assert page.locator("#sill-texture-upload").is_disabled() and page.locator("#sill-texture-reset").is_disabled()
    page.click("#lock")
    data=fixture(640,100,"image/png")
    page.set_input_files("#file",{"name":"full-sill.png","mimeType":"image/png","buffer":data})
    page.wait_for_function("!!state[2].img")
    assert not panel.is_visible()
    before=evaluate("cv.toDataURL()")
    evaluate("delete state[2].sillTexture;draw()")
    assert evaluate("cv.toDataURL()") == before
    assert not errors, errors
    print("PASS sill texture: PNG/JPEG/WebP, centered cover, wide/narrow bounds, unchanged shadow, reset, Undo, presets and exports")
    browser.close()
