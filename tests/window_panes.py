"""Chromium regression: actual single/double window pixels and export."""
import base64
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
target = Path(os.environ.get("EDITOR", root / "index.html"))
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM"),
        args=["--disable-gpu", "--disable-accelerated-2d-canvas"])
    page = browser.new_page(viewport={"width":1440,"height":900})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(target.resolve().as_uri())
    evaluate = page.evaluate
    select = page.locator("#window-panes")
    assert not select.is_visible()
    evaluate("""() => {
      sel=1;state.forEach((o,i)=>o.hidden=i!==1);sync();
      window.sampleWindow=()=>{
        const {x,y,w,h,handleHeight}=state[1],d=Math.min(w,h)*.049;
        const hy=h*handleHeight/100+10;
        const pixel=(px,py)=>Array.from(c.getImageData(Math.floor(x+px),Math.floor(y+py),1,1).data);
        return {center:pixel(w/2,h*.35),leftHandle:pixel(w/2-d/2,hy),rightHandle:pixel(w/2+d/2,hy),
          edgeHandle:pixel(w-d/2,hy),leftRail:pixel(w/2-d/2,h*.2),rightRail:pixel(w/2+d/2,h*.2),
          edgeRail:pixel(w-d/2,h*.2),leftOuter:pixel(d/2,h*.35),rightOuter:pixel(w-d/2,h*.35),
          top:pixel(w/2,d/2),bottom:pixel(w/2,h-d/2),outside:pixel(-5,-5)};
      };
    }""")
    assert select.is_visible() and select.input_value()=="2"
    assert evaluate("state[1].paneCount")==2 and evaluate("sampleWindow().center[3]")==255
    other_layers=evaluate("JSON.stringify(state.filter((_,i)=>i!==1))")

    def set_panes(count):
        select.select_option(str(count))
        assert select.input_value()==str(count) and evaluate("state[1].paneCount")==count

    def set_blur(value):
        page.locator("#exterior-blur").fill(str(value))
        assert evaluate("state[1].exteriorBlur")==value

    def fixture(kind):
        url=evaluate("""kind=>{
          const canvas=document.createElement('canvas');canvas.width=640;canvas.height=720;
          const ctx=canvas.getContext('2d');
          ctx.fillStyle=kind==='solid'?'#14283c':'#111111';ctx.fillRect(0,0,640,720);
          if(kind==='stripes'){
            ctx.fillStyle='#eeeeee';for(let x=0;x<640;x+=64)ctx.fillRect(x,0,32,720);
          }else if(kind==='demo'){
            const g=ctx.createLinearGradient(0,0,0,720);g.addColorStop(0,'#a8cfe4');g.addColorStop(.52,'#dfe9dd');g.addColorStop(1,'#78945d');
            ctx.fillStyle=g;ctx.fillRect(0,0,640,720);
            for(let j=0;j<20;j++){
              ctx.fillStyle=['#5f865a','#83a06a','#9bb580'][j%3];ctx.beginPath();
              ctx.arc((j*193)%640,400+(j*57)%320,48+j%4*10,0,Math.PI*2);ctx.fill();
            }
          }
          return canvas.toDataURL();
        }""",kind)
        return base64.b64decode(url.split(",",1)[1])

    def upload(data):
        evaluate("window.previousExterior=state[1].exteriorImg")
        page.set_input_files("#exterior-file",{"name":"landscape.png","mimeType":"image/png","buffer":data})
        page.wait_for_function("state[1].exteriorImg && state[1].exteriorImg!==window.previousExterior")
        assert "Пейзаж загружен" in page.locator("#exterior-status").inner_text()

    # Demo: original double window restored pixel-for-pixel after switching or Undo.
    for blur in (0,12,20):
        set_blur(blur)
        before=evaluate("cv.toDataURL()")
        set_panes(1)
        assert evaluate("cv.toDataURL()")!=before
        page.click("#undo")
        assert select.input_value()=="2" and evaluate("cv.toDataURL()") == before
        set_panes(1);set_panes(2)
        assert evaluate("cv.toDataURL()") == before
    demo=os.getenv("WINDOW_DEMO_FILE")
    if demo:
        Path(demo).write_bytes(fixture("demo"))
        print("Synthetic demo landscape:",demo)

    # Uniform custom landscape: exact material pixels in the single opening,
    # sharp original frame in both modes and a single handle on the right.
    upload(fixture("solid"))
    evaluate("window.currentExterior=state[1].exteriorImg")
    def near_glass(pixel):
        return all(abs(a-b)<=3 for a,b in zip(pixel,[20,40,60,255]))
    def different(a,b):
        return max(abs(x-y) for x,y in zip(a,b))>12
    for blur in (0,12,20):
        set_blur(blur)
        double=evaluate("sampleWindow()")
        assert not near_glass(double["center"])
        assert different(double["leftHandle"],double["leftRail"])
        assert different(double["rightHandle"],double["rightRail"])
        assert double["edgeHandle"]==double["edgeRail"]
        before=evaluate("cv.toDataURL()")
        config=evaluate("JSON.stringify(state[1])")
        set_panes(1)
        single=evaluate("sampleWindow()")
        assert all(near_glass(single[k]) for k in ("center","leftHandle","rightHandle","leftRail","rightRail")),single
        assert different(single["edgeHandle"],single["edgeRail"])
        assert all(single[k]==double[k] for k in ("leftOuter","rightOuter","top","bottom","outside"))
        assert evaluate("state[1].exteriorImg===currentExterior")
        assert evaluate("JSON.stringify({...state[1],paneCount:2})")==config
        set_panes(2)
        assert evaluate("cv.toDataURL()") == before
    assert evaluate("JSON.stringify(state.filter((_,i)=>i!==1))")==other_layers

    # Resize and recolor without resetting count, handle height, photo or blur.
    set_panes(1)
    evaluate("""() => {Object.assign(state[1],{w:550,h:480,color:'#383e42'});sync();}""")
    assert select.input_value()=="1" and evaluate("state[1].exteriorBlur")==20
    assert evaluate("state[1].exteriorImg===currentExterior")
    handle=page.locator('[data-field="handleHeight"]')
    for height in (40,70):
        handle.fill(str(height))
        assert evaluate("state[1].handleHeight")==height
        samples=evaluate("sampleWindow()")
        assert near_glass(samples["center"]) and different(samples["edgeHandle"],samples["edgeRail"])

    # Striped landscape: actual blur changes pixels inside the single opening.
    upload(fixture("stripes"));set_blur(0)
    contrast=[]
    for blur in (0,12,20):
        set_blur(blur)
        contrast.append(evaluate("""() => {
          const {x,y,w,h}=state[1];const values=Array.from(c.getImageData(Math.floor(x+w*.2),Math.floor(y+h*.35),Math.floor(w*.6),1).data).filter((_,i)=>i%4===0);
          const mean=values.reduce((a,b)=>a+b,0)/values.length;
          return Math.sqrt(values.reduce((a,b)=>a+(b-mean)**2,0)/values.length);
        }"""))
    assert contrast[0]>80 and contrast[0]>contrast[1]>contrast[2],contrast

    # Presets retain the current uploaded image and restore pane count.
    evaluate("window.currentExterior=state[1].exteriorImg")
    page.fill("#custom-preset-name","Single window")
    page.click("#custom-preset-save")
    set_panes(2)
    page.click("#custom-preset-apply")
    assert select.input_value()=="1" and evaluate("state[1].exteriorImg===currentExterior")
    page.click("#undo")
    assert select.input_value()=="2"

    # Export both modes in all formats and compare actual frame/glass/handle pixels.
    for panes in (1,2):
        set_panes(panes)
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
              const {x,y,w,h,handleHeight,paneCount}=state[1],d=Math.min(w,h)*.049;
              const points=[[d/2,h*.35],[w/2,h*.35],[w*.25,h*.3],[w*.75,h*.6],[paneCount===1?w-d/2:w/2-d/2,h*handleHeight/100+10]];
              const errors=points.map(([px,py])=>{
                const ix=Math.floor(x+px),iy=Math.floor(y+py);
                const a=c.getImageData(ix,iy,1,1).data,b=ctx.getImageData(ix,iy,1,1).data;
                return Math.max(...a.map((v,i)=>Math.abs(v-b[i])));
              });return {size:[image.width,image.height],errors};
            }""",{"data":base64.b64encode(binary).decode(),"mime":mime})
            assert result["size"]==[1080,1080] and max(result["errors"])<=(0 if ext=="png" else 40),result

    # Lock and full-window photo: no editable switch or changes to the uploaded photo.
    page.click("#lock");assert select.is_disabled();page.click("#lock")
    page.set_input_files("#file",{"name":"full-window.png","mimeType":"image/png","buffer":fixture("stripes")})
    page.wait_for_function("!!state[1].img")
    assert not select.is_visible()
    before=evaluate("cv.toDataURL()")
    evaluate("state[1].paneCount=1;draw()")
    assert evaluate("cv.toDataURL()") == before
    assert not errors,errors
    print("PASS window panes: single/double frame and handles, demo/custom blur, resize, Undo, presets and PNG/JPEG/WebP exports")
    browser.close()
