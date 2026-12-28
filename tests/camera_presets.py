"""WebGL preset switching, exact restoration, responsive UI and real demo shots."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
url = Path(os.environ.get("EDITOR", root / "index.html")).resolve().as_uri()
demo = os.getenv("CAMERA_PRESETS_DEMO_DIR")
keys = ("x", "distance", "height", "yaw", "pitch", "focal")
views = ("front", "left15", "right15", "detail", "right30")

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM"),
        args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader"])
    page = browser.new_page(viewport={"width":1440,"height":1050}, device_scale_factor=1)
    errors, external = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("request", lambda r: external.append(r.url) if r.url.startswith(("http:","https:")) else None)
    page.goto(url)
    evaluate = page.evaluate
    assert evaluate("!window.Curtain3DCameraPresets")
    preview = page.locator("#studio-preview canvas")
    plan = page.locator("#studio-plan canvas")

    def snapshot():
        return evaluate("({state:JSON.stringify(state),history:JSON.stringify(historyList),sel,pixels:cv.toDataURL()})")

    def open_studio():
        page.click("#studio-toggle")
        page.wait_for_function("!document.getElementById('studio-front').disabled")
        assert preview.is_visible() and plan.is_visible()
        assert abs(preview.bounding_box()["width"]-preview.bounding_box()["height"])<2
        assert page.locator("#studio-front").get_attribute("aria-pressed")=="true"

    def settle():
        evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))")
        assert evaluate("document.querySelector('#studio-preview canvas').getContext('webgl').getError()")==0
        assert page.locator("#studio-status").inner_text()==""

    def choose(view):
        page.locator(f'[data-camera-preset="{view}"]').click()
        settle()
        active=page.locator('[data-camera-preset][aria-pressed="true"]')
        assert active.count()==1 and active.get_attribute("data-camera-preset")==view

    def values():
        numbers={k:float(page.locator(f"#camera-{k}-number").input_value()) for k in keys}
        for k,v in numbers.items():
            assert abs(float(page.locator(f"#camera-{k}-range").input_value())-v)<.11,(k,v)
        return numbers

    def image():
        return evaluate("document.querySelector('#studio-preview canvas').toDataURL()")

    def plan_point(which):
        return tuple(float(plan.get_attribute(f"data-{which}-{axis}")) for axis in ("x","y"))

    def capture(name):
        if demo:
            out=Path(demo);out.mkdir(parents=True,exist_ok=True)
            preview.screenshot(path=out / name)

    original=snapshot()
    open_studio()
    # These functions must not be called by preset selection or manual edits.
    evaluate("""()=>{
      window.oldBuild=Curtain3DGeometry.build;window.oldRenderer=Curtain3DRenderer.create;
      window.originalCanvas=document.querySelector('#studio-preview canvas');
      Curtain3DGeometry.build=()=>{throw Error('Preset rebuilt scene');};
      Curtain3DRenderer.create=()=>{throw Error('Preset recreated renderer');};
    }""")
    settle();initial=values();front=image()
    points={"front":plan_point("camera")};targets={"front":plan_point("target")}
    capture("front.png")
    shots={"front":front}
    for view,angle,file in (("left15",15,"left-15.png"),("right15",-15,"right-15.png"),
                            ("detail",-12,"fabric-detail.png"),("right30",-30,None)):
        choose(view);v=values()
        assert abs(v["yaw"]-angle)<.2,(view,v)
        assert v["focal"]==(100 if view=="detail" else 50)
        points[view]=plan_point("camera");targets[view]=plan_point("target")
        shots[view]=image()
        if file:capture(file)
    assert len(set(shots.values()))==5
    assert abs(points["left15"][0]+points["right15"][0]-2*points["front"][0])<1e-8
    assert abs(points["left15"][1]-points["right15"][1])<1e-8
    assert targets["left15"]==targets["right15"]==targets["front"]
    assert targets["detail"]!=targets["front"]
    # Manual adjustment clears selected preset and keeps plan synchronized.
    choose("detail")
    field=page.locator("#camera-focal-number")
    field.fill("85");field.press("Enter");settle()
    assert values()["focal"]==85 and image()!=shots["detail"]
    assert page.locator('[data-camera-preset][aria-pressed="true"]').count()==0
    choose("right15");before=plan_point("camera")
    rect=plan.bounding_box()
    x=rect["x"]+before[0]*rect["width"];y=rect["y"]+before[1]*rect["height"]
    page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+18,y+12,steps=6);page.mouse.up()
    settle()
    assert plan_point("camera")!=before
    assert page.locator('[data-camera-preset][aria-pressed="true"]').count()==0
    choose("front")
    assert values()==initial and image()==front
    assert evaluate("originalCanvas===document.querySelector('#studio-preview canvas')")
    assert snapshot()==original
    page.set_viewport_size({"width":390,"height":844});settle()
    assert evaluate("document.documentElement.scrollWidth <= innerWidth+1")
    assert abs(preview.bounding_box()["width"]-preview.bounding_box()["height"])<2
    assert page.locator('[data-camera-preset]').count()==5
    page.set_viewport_size({"width":1440,"height":1050})
    evaluate("()=>{Curtain3DGeometry.build=oldBuild;Curtain3DRenderer.create=oldRenderer;}")
    page.click("#studio-toggle")
    assert snapshot()==original

    # Resize the actual scene before opening 3D again; every full view adapts.
    for width,height in ((360,420),(1000,620)):
        evaluate("""([w,h])=>{
          Object.assign(state[1],{x:(1080-w)/2,y:200,w,h});
          Object.assign(state[2],{x:(1080-w)/2-15,y:200+h,w:w+30});
          Object.assign(state[3],{x:(1080-w)/2-20,y:170,w:w+40});
          Object.assign(state[4],{x:(1080-w)/2-10,y:180,w:w+20,h:h+25});
          sync();
        }""",[width,height])
        resized=snapshot();open_studio();settle()
        resized_front=image();resized_values=values()
        assert resized_front!=front
        for view in views[1:]:
            choose(view)
            assert image()!=resized_front,view
        choose("front")
        assert image()==resized_front and values()==resized_values
        page.click("#studio-toggle")
        assert snapshot()==resized
    # If both fabric layers are invisible, the close-up has no valid target.
    evaluate("state[4].hidden=state[5].hidden=true;sync()")
    open_studio();settle()
    assert page.locator("#studio-detail").is_disabled()
    choose("left15");choose("front")
    page.click("#studio-toggle")
    assert not errors,errors
    assert not external,external
    browser.close()
    print("PASS camera presets: four named views and 30 degrees, exact front, mirrored plan, cloth target, manual edits, resized scenes, 2D and offline")
