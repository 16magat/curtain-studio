"""Browser integration: actual room pixels, shadow occlusion, stable catalog and UI."""
import base64
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
url = Path(os.environ.get("EDITOR", root / "index.html")).resolve().as_uri()
demo = os.getenv("ROOM_DEMO_DIR")
presets=("front","left15","right15","detail","right30")

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv("CHROMIUM"),
        args=["--enable-unsafe-swiftshader","--use-angle=swiftshader"])
    page=browser.new_page(viewport={"width":1440,"height":1200},device_scale_factor=1)
    errors,external=[],[]
    page.on("pageerror",lambda e: errors.append(str(e)))
    page.on("console",lambda m: errors.append(m.text) if m.type=="error" else None)
    page.on("request",lambda r: external.append(r.url) if r.url.startswith(("http:","https:")) else None)
    page.goto(url);evaluate=page.evaluate
    assert evaluate("!window.Curtain3DRoom && !window.Curtain3DRoomMaterials")
    preview=page.locator("#studio-preview canvas");plan=page.locator("#studio-plan canvas")
    materials=page.locator("#studio-room-materials")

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
        assert page.locator("#studio-room-mode").is_enabled()
        assert preview.is_visible() and plan.is_visible()
        assert evaluate("document.querySelector('#studio-preview canvas').width===1080 && document.querySelector('#studio-preview canvas').height===1080")
        settle()

    def image():
        return evaluate("document.querySelector('#studio-preview canvas').toDataURL()")

    def capture(name):
        if demo:
            out=Path(demo);out.mkdir(parents=True,exist_ok=True)
            (out/name).write_bytes(base64.b64decode(image().split(",")[1]))

    def mode(value):
        page.select_option("#studio-room-mode",value);settle()
        assert materials.is_visible()==(value=="room")
        assert page.locator("#studio-wall-preset").is_enabled()==(value=="room")

    def choose(view):
        page.locator(f'[data-camera-preset="{view}"]').click();settle()
        assert page.locator(f'[data-camera-preset="{view}"]').get_attribute("aria-pressed")=="true"

    def controls():
        return evaluate("""()=>[...document.querySelectorAll('#studio-camera-fields input,#studio-lighting-fields input')].map(e=>e.value)""")

    def room_values():
        return evaluate("""()=>['studio-wall-preset','studio-wall-color','studio-wall-hex','studio-floor-preset','studio-skirting-color','studio-skirting-hex'].map(id=>document.getElementById(id).value)""")

    def change_light(key,value):
        page.locator(f"#light-{key}-range").evaluate("(el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));}",value);settle()

    def colors():
        return evaluate("""()=>{
          const c=document.querySelector('#studio-preview canvas'),gl=c.getContext('webgl');
          function sample(x,y){
            const a=new Uint8Array(4);gl.readPixels(x,y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,a);return Array.from(a);
          }
          return {corners:[[2,2],[1077,2],[2,1077],[1077,1077]].map(p=>sample(...p)),
            wall:sample(28,1030),floor:sample(540,5),floorPatch:[sample(450,10),sample(540,10),sample(650,10)]};
        }""")

    white=[255,255,255,255];original=snapshot();open_studio()
    assert page.locator("#studio-room-mode").input_value()=="catalog" and not materials.is_visible()
    catalog=image();initial_controls=controls();assert all(p==white for p in colors()["corners"])
    capture("white-catalog.png")
    # Rendering must not rebuild any geometry (including the room) on switch.
    evaluate("""()=>{
      window.oldBuild=Curtain3DGeometry.build;window.oldRenderer=Curtain3DRenderer.create;
      window.oldRoom=Curtain3DRoom.create;window.originalCanvas=document.querySelector('#studio-preview canvas');
      Curtain3DGeometry.build=()=>{throw Error('Room rebuilt product');};
      Curtain3DRenderer.create=()=>{throw Error('Room recreated renderer');};
      Curtain3DRoom.create=()=>{throw Error('Room rebuilt interior');};
    }""")
    mode("room");beige=image();beige_colors=colors()
    assert initial_controls==controls() and beige!=catalog
    assert beige_colors["wall"]!=white and beige_colors["floor"]!=white,beige_colors
    capture("beige-light-oak.png")
    # All wall presets actually alter the wall. All floor presets alter the
    # floor, without changing the wall sample.
    walls=[]
    for key in ("white","beige","sand","gray","cream"):
        page.select_option("#studio-wall-preset",key);settle();walls.append(colors()["wall"])
    assert len({tuple(c) for c in walls})==5,walls
    wall=colors()["wall"];floors=[]
    for key in ("lightOak","naturalOak","walnut","gray"):
        page.select_option("#studio-floor-preset",key);settle()
        sample=colors();floors.append(tuple(c for px in sample["floorPatch"] for c in px))
        assert sample["wall"]==wall
    assert len(set(floors))==4,floors
    page.select_option("#studio-wall-preset","gray");page.select_option("#studio-floor-preset","naturalOak");settle()
    capture("gray-natural-oak.png")
    page.select_option("#studio-wall-preset","cream");page.select_option("#studio-floor-preset","walnut");settle()
    capture("cream-walnut.png")
    # HEX wall and skirting editing, invalid input rejection.
    wall_hex=page.locator("#studio-wall-hex")
    wall_hex.fill("#cbd5da");wall_hex.press("Tab");settle()
    assert page.locator("#studio-wall-color").input_value()=="#cbd5da"
    assert page.locator("#studio-wall-preset").input_value()=="custom"
    wall_hex.fill("invalid");wall_hex.press("Tab");settle()
    assert wall_hex.input_value()=="#cbd5da"
    skirting_hex=page.locator("#studio-skirting-hex")
    skirting_hex.fill("#d2b79b");skirting_hex.press("Tab");settle()
    assert page.locator("#studio-skirting-color").input_value()=="#d2b79b"
    custom=image();settings=room_values()
    for _ in range(3):
        mode("catalog");assert image()==catalog and controls()==initial_controls
        mode("room");assert image()==custom and room_values()==settings
    assert evaluate("originalCanvas===document.querySelector('#studio-preview canvas')")
    # Every existing camera preset retains its screen composition through a
    # background round trip; camera/light control values and active marker stay.
    room_views=[]
    for view in presets:
        choose(view);room_pixels=image();saved_controls=controls();room_views.append(room_pixels)
        mode("catalog");catalog_pixels=image()
        assert room_pixels!=catalog_pixels or view=="detail"
        assert saved_controls==controls()
        mode("room")
        assert image()==room_pixels and saved_controls==controls()
        assert page.locator(f'[data-camera-preset="{view}"]').get_attribute("aria-pressed")=="true"
        assert room_values()==settings
    assert len(set(room_views))==5
    choose("front")
    # Free camera drag and numeric focal adjustment remain usable in the room.
    before=controls();rect=plan.bounding_box()
    px=float(plan.get_attribute("data-camera-x"));py=float(plan.get_attribute("data-camera-y"))
    x=rect["x"]+px*rect["width"];y=rect["y"]+py*rect["height"]
    page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+18,y-12,steps=6);page.mouse.up();settle()
    assert controls()!=before
    field=page.locator("#camera-focal-number");field.fill("35");field.press("Enter");settle()
    manual=controls();manual_room=image()
    mode("catalog");assert controls()==manual
    mode("room");assert controls()==manual and image()==manual_room
    choose("front")
    # Opposite light directions and shadow cache invalidation when the room
    # is hidden: the catalog image is exactly reproduced, not merely white.
    edge=int(page.locator("#light-x-range").get_attribute("max"))
    mode("catalog");change_light("x",-edge);left_catalog=image()
    mode("room");left_room=image();mode("catalog");assert image()==left_catalog
    change_light("x",edge);right_catalog=image()
    mode("room");right_room=image();assert left_room!=right_room
    mode("catalog");assert image()==right_catalog and all(p==white for p in colors()["corners"])
    mode("room");page.click("#studio-lighting-reset");settle()
    page.select_option("#studio-wall-preset","beige");page.select_option("#studio-floor-preset","lightOak")
    change_light("size",150);change_light("softness",100);choose("right30");capture("side-soft-light.png")
    # Real WebGL wall receiver: compare against identical room geometry
    # without a blocker to distinguish shadows from distance falloff.
    fixture=evaluate("""()=>{
      const G=Curtain3DGeometry,L=Curtain3DLighting;
      const R={create:oldRenderer},Room={create:oldRoom};
      const blocker=G.box('blocker',[0,0,40],[12,24,2],G.material('#ffffff'));
      const product={meshes:[blocker]},empty={meshes:[]};
      const room=Room.create(product,{x:1000,y:400,w:80,h:100});
      room.setMode('room');
      const light=L.create(product);light.set('height',12);light.set('distance',70);
      light.set('size',1);light.set('softness',0);light.set('intensity',120);
      const camera={eye:[0,0,200],target:[0,0,0],fov:.72,near:1,far:500};
      const makeShadows=Curtain3DShadows.create;
      const subject=m=>{
        const c=document.createElement('canvas');c.width=c.height=256;
        const r=R.create(c,m,room);return {r,gl:c.getContext('webgl')};
      };
      const subjects=[subject(product),subject(empty)];
      // A reference with identical room lighting but no shadow casters
      // detects the broad false self-shadow that flat walls can exhibit.
      try{
        Curtain3DShadows.create=(...args)=>{
          const s=makeShadows(...args);
          return {...s,update:(light)=>s.update(light,[],'no-casters')};
        };
        subjects.push(subject(empty));
      }finally{Curtain3DShadows.create=makeShadows;}
      const mean=(gl,x)=>{
        const ix=Math.round(128+x/(200-room.opening.front)/Math.tan(camera.fov/2)*128);
        const a=new Uint8Array(3*3*4);gl.readPixels(ix-1,127,3,3,gl.RGBA,gl.UNSIGNED_BYTE,a);
        let s=0;for(let i=0;i<a.length;i+=4)s+=(a[i]+a[i+1]+a[i+2])/3;
        return s/9;
      };
      const result=[];
      try{
        for(const x of [-40,40]){
          light.set('x',x);
          const l=light.pose(),sx=-l.eye[0]*(40-room.opening.front)/(l.eye[2]-40);
          for(const s of subjects)s.r.render(camera,l);
          result.push({shadow:subjects.map(s=>mean(s.gl,sx)),
            other:subjects.map(s=>mean(s.gl,-sx)),
            self:Math.max(...[-25,-15,-5,0,5,15,25].map(px=>Math.abs(mean(subjects[1].gl,px)-mean(subjects[2].gl,px)))),
            errors:subjects.map(s=>s.gl.getError())});
        }
      }finally{for(const s of subjects)s.r.dispose();}
      return result;
    }""")
    print("Room wall shadow pixel checks:",fixture,flush=True)
    for check in fixture:
        assert check["shadow"][1]>check["shadow"][0]+8,check
        assert abs(check["other"][1]-check["other"][0])<3,check
        assert check["self"]<3,check
        assert check["errors"]==[0,0,0],check

    page.set_viewport_size({"width":390,"height":844});settle()
    assert evaluate("document.documentElement.scrollWidth <= innerWidth+1")
    assert abs(preview.bounding_box()["width"]-preview.bounding_box()["height"])<2
    assert snapshot()==original
    evaluate("""()=>{Curtain3DGeometry.build=oldBuild;Curtain3DRenderer.create=oldRenderer;Curtain3DRoom.create=oldRoom;}""")
    page.click("#studio-toggle");assert snapshot()==original
    open_studio();assert page.locator("#studio-room-mode").input_value()=="catalog" and image()==catalog
    page.click("#studio-toggle");assert snapshot()==original
    assert not errors,errors
    assert not external,external
    browser.close()
    print("PASS room background: white pixels, wall/floor presets, HEX, stable roundtrips, all camera presets, free camera, light and actual wall shadow pixels, 2D, offline")
