"""Browser tests for studio light, actual shadow pixels, UI and 2D isolation."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
url = Path(os.environ.get("EDITOR", root / "index.html")).resolve().as_uri()
demo = os.getenv("LIGHTING_DEMO_DIR")
keys = ("x","distance","height","intensity","temperature","size","softness")

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM"),
        args=["--enable-unsafe-swiftshader","--use-angle=swiftshader"])
    page = browser.new_page(viewport={"width":1440,"height":1200}, device_scale_factor=1)
    errors, external = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type=="error" else None)
    page.on("request", lambda r: external.append(r.url) if r.url.startswith(("http:","https:")) else None)
    page.goto(url)
    evaluate = page.evaluate
    assert evaluate("!window.Curtain3DLighting && !window.Curtain3DShadows")
    preview=page.locator("#studio-preview canvas");plan=page.locator("#studio-plan canvas")

    def snapshot():
        return evaluate("({scene:JSON.stringify(state),history:JSON.stringify(historyList),sel,pixels:cv.toDataURL()})")

    def settle():
        evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))")
        assert page.locator("#studio-status").inner_text()==""
        assert evaluate("document.querySelector('#studio-preview canvas').getContext('webgl').getError()")==0

    def open_studio():
        page.click("#studio-toggle")
        page.wait_for_function("""!document.getElementById('studio-front').disabled ||
          (document.getElementById('studio-status').textContent &&
           !document.getElementById('studio-status').textContent.includes('Загрузка'))""")
        assert page.locator("#studio-front").is_enabled(),page.locator("#studio-status").inner_text()
        assert preview.is_visible() and plan.is_visible()
        settle()

    def values():
        numbers={k:int(page.locator(f"#light-{k}-number").input_value()) for k in keys}
        for k,v in numbers.items():
            assert int(page.locator(f"#light-{k}-range").input_value())==v,(k,v)
        return numbers

    def change(key,value):
        page.locator(f"#light-{key}-range").evaluate("(el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));}",value)
        settle()

    def image():
        return evaluate("document.querySelector('#studio-preview canvas').toDataURL()")

    def capture(name):
        if demo:
            out=Path(demo);out.mkdir(parents=True,exist_ok=True)
            preview.screenshot(path=out / name)

    def metrics():
        return evaluate("""()=>{
          const c=document.querySelector('#studio-preview canvas'),gl=c.getContext('webgl');
          const a=new Uint8Array(c.width*c.height*4);gl.readPixels(0,0,c.width,c.height,gl.RGBA,gl.UNSIGNED_BYTE,a);
          let n=0,r=0,g=0,b=0,sum=0,sq=0,count=0;
          for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){
            const i=(y*c.width+x)*4;
            if(a[i]<249||a[i+1]<249||a[i+2]<249){n++;r+=a[i];g+=a[i+1];b+=a[i+2];}
            if(x>c.width*.36&&x<c.width*.46&&y>c.height*.43&&y<c.height*.57){
              const v=(a[i]+a[i+1]+a[i+2])/3;sum+=v;sq+=v*v;count++;
            }
          }
          return {mean:(r+g+b)/(3*n),warmth:(r-b)/n,corner:Array.from(a.slice(0,4)),
            clothVariation:Math.sqrt(Math.max(0,sq/count-(sum/count)**2)),n};
        }""")

    original=snapshot();open_studio();initial=values();front=image()
    assert initial["temperature"]==5000
    assert page.locator('[data-light-temperature="5000"]').get_attribute("aria-pressed")=="true"
    camera_snapshot=evaluate("""()=>Array.from(document.querySelectorAll('#studio-camera-fields input')).map(e=>e.value)""")
    # Compare left and right sources; camera and mesh remain unchanged.
    edge=int(page.locator("#light-x-range").get_attribute("max"))
    change("x",-edge);left=image();capture("light-left.png")
    change("x",edge);right=image();capture("light-right.png")
    assert left!=right
    assert camera_snapshot==evaluate("""()=>Array.from(document.querySelectorAll('#studio-camera-fields input')).map(e=>e.value)""")
    assert page.locator("#studio-front").get_attribute("aria-pressed")=="true"
    # Set height using the numeric field, and verify both control types.
    height=initial["height"]-40
    field=page.locator("#light-height-number");field.fill(str(height));field.press("Enter");settle()
    assert values()["height"]==height and image()!=right
    change("distance",int(page.locator("#light-distance-range").get_attribute("min")))
    near=image()
    change("distance",int(page.locator("#light-distance-range").get_attribute("max")))
    assert image()!=near
    page.click("#studio-lighting-reset");settle()
    assert values()==initial and image()==front
    change("intensity",0);dark=metrics()
    change("intensity",200);bright=metrics()
    assert bright["mean"]>dark["mean"]+5,(dark,bright)
    assert bright["corner"]==dark["corner"]==[255,255,255,255]
    page.click("#studio-lighting-reset");settle()
    temperature_shots={}
    for k in (3200,5000,6500):
        page.click(f'[data-light-temperature="{k}"]');settle()
        assert values()["temperature"]==k
        assert page.locator(f'[data-light-temperature="{k}"]').get_attribute("aria-pressed")=="true"
        temperature_shots[k]=metrics()
        if k==3200:capture("warm-3200K.png")
        if k==5000:capture("neutral-5000K.png")
    assert temperature_shots[3200]["warmth"]>temperature_shots[5000]["warmth"]>temperature_shots[6500]["warmth"],temperature_shots
    page.click("#studio-lighting-reset");settle()
    change("size",1);change("softness",0);hard=image()
    change("size",150);change("softness",100);soft=image();capture("soft-studio.png")
    assert hard!=soft
    lit=metrics()
    assert lit["n"]>40000 and lit["clothVariation"]>1 and lit["corner"]==[255,255,255,255],lit

    # Independent light marker drag. Leave the selected camera preset active.
    before=values();rect=plan.bounding_box()
    px=float(plan.get_attribute("data-light-x"));py=float(plan.get_attribute("data-light-y"))
    x=rect["x"]+px*rect["width"];y=rect["y"]+py*rect["height"]
    page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+18,y-12,steps=6);page.mouse.up();settle()
    assert values()["x"]!=before["x"] and values()["distance"]!=before["distance"]
    assert camera_snapshot==evaluate("""()=>Array.from(document.querySelectorAll('#studio-camera-fields input')).map(e=>e.value)""")
    light_before=values()
    page.click("#studio-left15");settle()
    assert values()==light_before
    page.click("#studio-front");settle();page.click("#studio-lighting-reset");settle()
    assert values()==initial and image()==front

    # Controlled real WebGL geometry: isolate the shadow from diffuse falloff.
    # A small blocker 20 cm in front of a white receiver must cast the shadow
    # to the opposite side of the light; translucent blocker attenuation is intermediate.
    fixture=evaluate("""()=>{
      const G=Curtain3DGeometry,L=Curtain3DLighting,R=Curtain3DRenderer;
      const panel=G.box('receiver',[0,0,0],[100,100,1],G.material('#ffffff'));
      const box=alpha=>G.box(alpha===1?'blocker':'veil',[0,0,20],[12,24,2],G.material('#ffffff',alpha));
      const models=[{meshes:[panel]},{meshes:[panel,box(1)]},{meshes:[panel,box(.5)]}];
      const camera={eye:[0,0,200],target:[0,0,0],fov:.72,near:1,far:500};
      const l=L.create(models[1]);l.set('height',50);l.set('distance',100);l.set('intensity',100);
      l.set('size',1);l.set('softness',0);
      const surfaces=models.map(m=>{
        const c=document.createElement('canvas');c.width=c.height=256;
        const r=R.create(c,m);return {c,r,gl:c.getContext('webgl')};
      });
      const mean=(gl,x)=>{
        const ix=Math.round(128+x/(200-.5)/Math.tan(camera.fov/2)*128);
        const a=new Uint8Array(5*5*4);gl.readPixels(ix-2,126,5,5,gl.RGBA,gl.UNSIGNED_BYTE,a);
        let s=0;for(let i=0;i<a.length;i+=4)s+=(a[i]+a[i+1]+a[i+2])/3;
        return s/25;
      };
      const result=[];
      try{
        for(const x of [-100,100]){
          l.set('x',x);
          const light=l.pose(),sx=-light.eye[0]*(20-.5)/(light.eye[2]-20);
          for(const s of surfaces)s.r.render(camera,light);
          result.push({shadow:surfaces.map(s=>mean(s.gl,sx)),
            other:surfaces.map(s=>mean(s.gl,-sx)),errors:surfaces.map(s=>s.gl.getError())});
        }
      }finally{for(const s of surfaces)s.r.dispose();}
      return result;
    }""")
    print("Shadow pixel checks:",fixture,flush=True)
    for result in fixture:
        clear,solid,trans=result["shadow"]
        assert clear>trans+3 and trans>solid+3,result
        assert abs(result["other"][0]-result["other"][1])<3,result
        assert result["errors"]==[0,0,0],result

    page.set_viewport_size({"width":390,"height":844});settle()
    assert evaluate("document.documentElement.scrollWidth <= innerWidth+1")
    assert abs(preview.bounding_box()["width"]-preview.bounding_box()["height"])<2
    assert snapshot()==original
    evaluate("window.closedCanvas=document.querySelector('#studio-preview canvas')")
    page.click("#studio-toggle");assert snapshot()==original
    page.wait_for_function("closedCanvas.getContext('webgl').isContextLost()")
    open_studio();assert values()==initial and image()==front
    page.click("#studio-toggle");assert snapshot()==original
    assert not errors,errors
    assert not external,external
    browser.close()
    print("PASS studio lighting: left/right, height/distance, intensity, temperatures, source size, softness, real opaque/translucent shadow pixels, drag, camera, white fabric, reset, 2D and offline")
