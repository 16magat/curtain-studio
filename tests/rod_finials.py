"""Browser regression and real Canvas demo of all four 2D rod finial options."""
import base64
import os
import struct
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
url = Path(os.environ.get("EDITOR", root / "index.html")).resolve().as_uri()
demo = os.getenv("FINIAL_DEMO_DIR")
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    page = browser.new_page(viewport={"width":1280,"height":920})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(url)
    evaluate = page.evaluate
    page.locator("#layers button").nth(2).click()
    choice = page.locator("[data-field=finialShape]")
    assert choice.input_value() == "round"
    assert choice.locator("option").count() == 4
    before = evaluate("JSON.stringify(state)")
    choice.select_option("cone")
    assert evaluate("state[3].finialShape") == "cone"
    page.click("#undo")
    assert evaluate("JSON.stringify(state)") == before
    # Isolate the demo rod on a transparent Canvas for a pixel-level symmetry check.
    evaluate("""()=>{
      state.forEach((o,i)=>o.hidden=i!==3);
      Object.assign(state[3],{x:180,y:420,w:720,h:20,a:100,color:'#bc9060'});
      sync();
    }""")
    neighbors=evaluate("JSON.stringify(state.filter((o,i)=>i!==3))")
    def set_dimension(key, value):
        field=page.locator(f"[data-field={key}]").locator("..").locator("input[type=number]")
        field.fill(str(value))
        field.press("Enter")
        assert evaluate(f"state[3].{key}") == value
    def silhouette():
        return evaluate("""()=>{
          const {x,y,w,h}=state[3],data=c.getImageData(0,0,1080,1080).data;
          const alpha=(x,y)=>data[(y*1080+x)*4+3]>=128;
          let mismatch=0,solid=0,minX=1080,maxX=-1,minY=1080,maxY=-1;
          for(let py=y-2*h;py<y+3*h;py++)for(let px=x-2*h;px<x+w+2*h;px++){
            const a=alpha(px,py),b=alpha(2*x+w-1-px,py);
            if(a||b)solid++;
            if(a!==b)mismatch++;
            if(a){minX=Math.min(minX,px);maxX=Math.max(maxX,px);
              minY=Math.min(minY,py);maxY=Math.max(maxY,py);}
          }
          return {mismatch:mismatch/solid,minX,maxX,minY,maxY};
        }""")
    for w,h in ((720,20),(440,70),(650,10)):
        set_dimension("w",w)
        set_dimension("h",h)
        for shape in ("round","cylinder","cone","none"):
            choice.select_option(shape)
            bounds=silhouette()
            assert bounds["mismatch"]<0.025,(shape,w,h,bounds)
            x=evaluate("state[3].x")
            if shape=="none":
                assert bounds["minX"]==x and bounds["maxX"]==x+w-1,bounds
            else:
                assert bounds["minX"]<x and bounds["maxX"]>=x+w,bounds
                assert abs((x-bounds["minX"])-(bounds["maxX"]-(x+w-1)))<=1,bounds
    # Real movement and recoloring; no other layers are changed.
    x0=evaluate("state[3].x")
    choice.select_option("cylinder")
    old=silhouette()
    page.click("#title")
    page.keyboard.press("Shift+ArrowRight")
    assert evaluate("state[3].x")==x0+10
    assert silhouette()["minX"]==old["minX"]+10
    page.locator("[data-field=color]").fill("#426b85")
    assert evaluate("state[3].color")=="#426b85"
    assert evaluate("JSON.stringify(state.filter((o,i)=>i!==3))")==neighbors
    # Reset returns the round shape. Undo restores the previous shape.
    page.click("#remove")
    assert choice.input_value()=="round"
    page.click("#undo")
    assert choice.input_value()=="cylinder"
    # Export an actual PNG, then load it as a photo; controls must be absent.
    with page.expect_download() as downloaded:
        page.click("#export")
    png=downloaded.value.path().read_bytes()
    assert png[:8]==b"\x89PNG\r\n\x1a\n" and struct.unpack(">II",png[16:24])==(1080,1080)
    encoded=base64.b64encode(png).decode()
    assert evaluate("""async encoded=>{
      const img=new Image();img.src='data:image/png;base64,'+encoded;await img.decode();
      const test=document.createElement('canvas');test.width=test.height=1080;
      const ctx=test.getContext('2d');ctx.drawImage(img,0,0);
      const {x,y,h}=state[3],sample=[x-Math.floor(h/2),y+Math.floor(h/2)];
      const a=c.getImageData(...sample,1,1).data,b=ctx.getImageData(...sample,1,1).data;
      return a[3]===255&&a.every((v,i)=>Math.abs(v-b[i])<=1);
    }""",encoded)
    page.set_input_files("#file",{"name":"demo.png","mimeType":"image/png","buffer":png})
    page.wait_for_function("Boolean(state[3].img)")
    assert choice.count()==0
    page.click("#undo")
    assert choice.input_value()=="cylinder"
    # Capture four real rendered previews for the PR, using the same Canvas renderer.
    evaluate("""()=>{
      state.forEach((o,i)=>o.hidden=i!==0&&i!==3);
      Object.assign(state[3],{x:180,y:420,w:720,h:40,a:100,color:'#bc9060'});
      sync();
    }""")
    frames=[]
    for shape in ("round","cylinder","cone","none"):
        choice.select_option(shape)
        frames.append(evaluate("cv.toDataURL()"))
    if demo:
        composite=evaluate("""async frames=>{
          const sheet=document.createElement('canvas');sheet.width=920;sheet.height=640;
          const ctx=sheet.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,920,640);
          for(let i=0;i<frames.length;i++){
            const img=new Image();img.src=frames[i];await img.decode();
            ctx.drawImage(img,80,360,920,150,0,i*160+10,920,150);
            ctx.fillStyle='#253b34';ctx.font='16px sans-serif';
            ctx.fillText(['Round (default)','Cylindrical','Conical','No finials'][i],24,i*160+24);
          }
          return sheet.toDataURL().split(',')[1];
        }""",frames)
        directory=Path(demo);directory.mkdir(parents=True,exist_ok=True)
        (directory/"finials.png").write_bytes(base64.b64decode(composite))
    page.set_viewport_size({"width":390,"height":844})
    assert evaluate("document.documentElement.scrollWidth <= 391")
    assert not errors,errors
    browser.close()
    print("PASS rod finials: four choices, mirrored pixels, size, movement, color, Undo, PNG and photo isolation")
