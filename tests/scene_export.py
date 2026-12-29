"""Real offline WebGL snapshots, camera-only exports and 2D isolation."""
import base64
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
url = Path(os.environ.get("EDITOR", root / "index.html")).resolve().as_uri()
demo = Path(os.getenv("SCENE_EXPORT_DEMO_DIR", root / "docs" / "scene-export-demo"))

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM"),
        args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader"])
    page = browser.new_page(viewport={"width":1440,"height":1200}, accept_downloads=True)
    errors, external = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type=="error" else None)
    page.on("request", lambda r: external.append(r.url) if r.url.startswith(("http:","https:")) else None)
    page.on("dialog", lambda d: d.accept())
    page.goto(url)
    evaluate = page.evaluate

    def settle():
        evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
        assert page.locator("#studio-status").inner_text()==""
        assert evaluate("document.querySelector('#studio-preview canvas').getContext('webgl').getError()")==0

    def open_studio():
        page.click("#studio-toggle")
        page.wait_for_function("document.querySelector('#studio-output-panel') !== null")
        settle()

    def source2d():
        return evaluate("({scene:JSON.stringify(state),history:JSON.stringify(historyList),sel,pixels:cv.toDataURL()})")

    def image():
        return evaluate("document.querySelector('#studio-preview canvas').toDataURL()")

    def values():
        return evaluate("""()=>[...document.querySelectorAll('#studio-camera-fields input,#studio-lighting-fields input,#studio-room-panel input,#studio-room-panel select')].map(e=>e.value)""")

    def set_value(id, value):
        page.locator("#"+id).evaluate("(e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));}",value)
        settle()

    def choose(key):
        page.locator('[data-camera-preset="'+key+'"]').click();settle()

    def save(name):
        page.fill("#studio-scene-name", name)
        page.click("#studio-scene-save")
        assert page.locator("#studio-output-status").inner_text()=="Сцена сохранена."

    def load(name):
        page.select_option("#studio-scene-list", name)
        page.click("#studio-scene-load")
        assert page.locator("#studio-output-status").inner_text()=="Сцена открыта."
        settle()

    def export(name, mime="image/png", size=1080, compare=True, quality=95):
        before = image()
        settings = values()
        page.select_option("#studio-photo-format",mime)
        assert page.locator("#studio-photo-quality-field").is_visible()==(mime!="image/png")
        page.select_option("#studio-photo-size",str(size))
        if mime!="image/png":
            page.locator("#studio-photo-quality").evaluate("(e,v)=>{e.value=v;e.dispatchEvent(new Event('input'));}",quality)
        with page.expect_download(timeout=120000) as download_info:
            page.click("#studio-photo-download")
        download=download_info.value
        ext={"image/png":"png","image/jpeg":"jpg","image/webp":"webp"}[mime]
        assert download.suggested_filename.endswith("-"+str(size)+"."+ext)
        data=Path(download.path()).read_bytes()
        encoded=base64.b64encode(data).decode()
        info=evaluate("""async ({data,mime,before,compare})=>{
          const b=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
          const img=await createImageBitmap(new Blob([b],{type:mime}));
          const result={w:img.width,h:img.height,matches:true,nonBlack:false};
          const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
          const x=c.getContext('2d');x.drawImage(img,0,0);img.close();
          const pixels=x.getImageData(0,0,c.width,c.height).data;
          result.nonBlack=pixels.some((v,i)=>i%4!==3&&v>0);
          if(compare){
            const reference=new Image();reference.src=before;await reference.decode();
            x.clearRect(0,0,c.width,c.height);x.drawImage(reference,0,0);
            const ref=x.getImageData(0,0,c.width,c.height).data;
            result.matches=pixels.every((v,i)=>v===ref[i]);
          }
          return result;
        }""",{"data":encoded,"mime":mime,"before":before,"compare":compare and size==1080 and mime=="image/png"})
        assert (info["w"],info["h"])==(size,size),info
        assert info["matches"] and info["nonBlack"],info
        assert image()==before and values()==settings, "export changed scene/preview"
        assert evaluate("document.querySelector('#studio-preview canvas').width===1080")
        settle()
        if name:
            demo.mkdir(parents=True,exist_ok=True)
            (demo/name).write_bytes(data)
        return data

    original=source2d()
    open_studio()
    a=image();a_params=values()
    save("Catalog")
    export("catalog.png")
    # Change the source geometry in 2D, then create a genuinely different scene.
    page.click("#studio-toggle")
    assert source2d()==original
    evaluate("state[1].paneCount=1;state[1].w=490;state[1].color='#383e42';sync()")
    changed=source2d()
    open_studio()
    page.select_option("#studio-room-mode","room")
    page.select_option("#studio-wall-preset","gray")
    page.select_option("#studio-floor-preset","walnut")
    set_value("light-temperature-range",6500)
    set_value("light-x-range",100)
    choose("right15")
    b=image();b_params=values();assert a!=b
    save("Interior")
    export("interior-side.png")
    choose("front");export("interior-front.png")
    choose("detail");export("fabric-detail.png")
    # Real larger buffers + lossy types. Compare the 1080 PNG on every view.
    export(None,"image/jpeg",2048,quality=80)
    export(None,"image/webp",3000,quality=95)
    load("Catalog")
    assert image()==a and values()==a_params
    assert export(None)==export(None)
    load("Interior")
    assert image()==b and values()==b_params
    # Compare a viewfinder capture (left) to the actual downloaded file (right).
    # At equal resolution the decoded RGBA arrays must be identical.
    exported=export(None)
    comparison=evaluate("""async b64=>{
      const c=document.createElement('canvas');c.width=2160;c.height=1080;
      const x=c.getContext('2d');x.drawImage(document.querySelector('#studio-preview canvas'),0,0);
      const img=new Image();img.src='data:image/png;base64,'+b64;await img.decode();
      x.drawImage(img,1080,0);return c.toDataURL();
    }""",base64.b64encode(exported).decode())
    (demo/"preview-vs-export.png").write_bytes(base64.b64decode(comparison.split(",")[1]))

    page.click("#studio-toggle");assert source2d()==changed
    page.reload()
    reloaded=source2d()
    open_studio();load("Catalog");assert image()==a and values()==a_params
    load("Interior");assert image()==b and values()==b_params

    # CRUD, cancellation, storage failures and invalid stored data.
    page.fill("#studio-scene-name","Room renamed")
    page.click("#studio-scene-rename")
    assert page.locator("#studio-scene-list").input_value()=="Room renamed"
    choose("left15");updated=image()
    page.click("#studio-scene-update")
    choose("front");load("Room renamed");assert image()==updated
    key=evaluate("Curtain3DSceneStore.key")
    raw=evaluate("k=>localStorage.getItem(k)",key)
    evaluate("k=>localStorage.setItem(k,'{bad')",key)
    page.click("#studio-scene-load")
    assert "Повреждённые" in page.locator("#studio-output-status").inner_text()
    assert image()==updated
    evaluate("([k,v])=>localStorage.setItem(k,v)",[key,raw])
    evaluate("""()=>{window.originalSetItem=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){
      if(k===Curtain3DSceneStore.key)throw new DOMException('quota','QuotaExceededError');
      originalSetItem.call(this,k,v);
    }}""")
    page.fill("#studio-scene-name","Quota")
    page.click("#studio-scene-save")
    assert "Хранилище" in page.locator("#studio-output-status").inner_text()
    assert evaluate("k=>localStorage.getItem(k)",key)==raw
    evaluate("()=>{Storage.prototype.setItem=window.originalSetItem;}")
    page.click("#studio-scene-delete")
    assert page.locator("#studio-scene-list option").count()==2
    assert evaluate("k=>JSON.parse(localStorage.getItem(k)).scenes.length",key)==1
    page.click("#studio-toggle");assert source2d()==reloaded
    assert not errors,errors
    assert not external,external
    browser.close()
    print("PASS 3D scene snapshots/export: CRUD, reload, exact PNG, full-size JPEG/WebP, 2D isolation")
