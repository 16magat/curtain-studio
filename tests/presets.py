"""Run with the same Playwright/Chromium setup as tests/smoke.py."""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

target = Path(os.environ.get("EDITOR", Path(__file__).resolve().parents[1] / "index.html"))
key = "curtain-studio.presets.v1"
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    page = browser.new_page(viewport={"width": 1280, "height": 840})
    errors, dialogs, answers = [], [], []
    page.on("pageerror", lambda error: errors.append(str(error)))

    def handle_dialog(dialog):
        dialogs.append(dialog.message)
        (dialog.accept if answers and answers.pop(0) else dialog.dismiss)()

    page.on("dialog", handle_dialog)
    page.goto(target.resolve().as_uri())
    name = page.locator("#custom-preset-name")
    choices = page.locator("#custom-preset-list")
    status = page.locator("#custom-preset-status")
    click = page.click
    eval_js = page.evaluate

    def stored():
        return json.loads(eval_js("key => localStorage.getItem(key)", key))

    def select(label):
        choices.select_option(label=label)

    def save_as(label):
        name.fill(label)
        click("#custom-preset-save")

    def snapshot():
        return eval_js("""JSON.stringify(state.map(({img, ...settings}) => settings))""")

    assert page.locator("#custom-preset-apply").is_disabled()
    save_as("  ")
    assert "Введите название" in status.inner_text()
    # Synthetic demo images; no actual product photos.
    eval_js("""async () => {
        window.makeDemoPhoto = async color => {
            const canvas = document.createElement("canvas");
            canvas.width = canvas.height = 8;
            const ctx = canvas.getContext("2d");
            ctx.fillStyle = color;
            ctx.fillRect(0,0,8,8);
            const img = new Image();
            img.src = canvas.toDataURL();
            await img.decode();
            return img;
        };
        state[5].img = await window.makeDemoPhoto("green");
        Object.assign(state[1], {x:201,y:125,w:715,h:700,handleHeight:66,color:"#383e42"});
        Object.assign(state[4], {sillOffset:-25,hidden:true,a:46});
        Object.assign(state[5], {x:217,y:36,w:600,h:800,a:83,brightness:145,
                                flipHorizontal:true, locked:true,ratio:.75,sillOffset:23});
        sync();
    }""")
    save_as("Demo A")
    data = stored()
    assert data["version"] == 1
    assert len(data["presets"]) == 1
    layers = data["presets"][0]["layers"]
    assert len(layers) == 6
    assert layers[1]["handleHeight"] == 66
    assert layers[5]["brightness"] == 145 and layers[5]["flipHorizontal"]
    assert layers[4]["sillOffset"] == -25 and layers[4]["hidden"]
    assert layers[5]["locked"] and layers[5]["ratio"] == .75
    serialized = json.dumps(data)
    assert '"img"' not in serialized and "data:image" not in serialized
    assert eval_js("historyList.length") == 0

    eval_js("""async () => {
        window.currentPhoto = await window.makeDemoPhoto("blue");
        state[5].img = window.currentPhoto;
        Object.assign(state[1], {x:111,handleHeight:40,color:"#915e3c"});
        Object.assign(state[4], {sillOffset:0,hidden:false,a:72});
        Object.assign(state[5], {x:333,y:80,w:700,h:700,a:100,brightness:70,
                                flipHorizontal:false,locked:false,ratio:null,sillOffset:0});
        sync();
    }""")
    before = snapshot()
    save_as("Demo B")
    assert len(stored()["presets"]) == 2

    # Cancel an overwrite, then apply the original scene over the current photo.
    answers.append(False)
    save_as("demo a")
    assert "Перезаписать" in dialogs[-1]
    assert stored()["presets"][0]["layers"] == layers
    select("Demo A")
    click("#custom-preset-apply")
    assert eval_js("state[5].img === window.currentPhoto")
    assert eval_js("state[5].x === 217 && state[5].y === 36 && state[5].w === 600 && state[5].h === 800")
    assert eval_js("state[1].handleHeight === 66 && state[4].hidden && state[4].sillOffset === -25")
    assert eval_js("state[5].brightness === 145 && state[5].flipHorizontal && state[5].locked")
    assert eval_js("state[5].ratio === .75 && state[5].a === 83 && state[5].sillOffset === 23")
    assert eval_js("historyList.length") == 1
    click("#undo")
    assert snapshot() == before and eval_js("state[5].img === window.currentPhoto")

    # Rename and reload; the storage survives while photo data is not persisted.
    select("Demo A")
    name.fill("Demo B")
    click("#custom-preset-rename")
    assert "уже существует" in status.inner_text()
    name.fill("Renamed")
    click("#custom-preset-rename")
    assert [p["name"] for p in stored()["presets"]] == ["Renamed", "Demo B"]
    page.reload()
    select("Renamed")
    click("#custom-preset-apply")
    assert eval_js("state[5].x === 217 && !state[5].img")
    click("#undo")
    assert eval_js("state[5].x === base[5].x")

    # Confirm successful overwrite and both delete paths.
    answers.append(True)
    save_as("Renamed")
    assert stored()["presets"][0]["layers"][5]["x"] == 141
    select("Renamed")
    answers.append(False)
    click("#custom-preset-delete")
    assert len(stored()["presets"]) == 2
    answers.append(True)
    click("#custom-preset-delete")
    assert [p["name"] for p in stored()["presets"]] == ["Demo B"]
    page.reload()
    assert choices.locator("option").count() == 2

    # Corrupted data: don't destroy it on startup or without consent.
    eval_js("key => localStorage.setItem(key, '{bad json')", key)
    page.reload()
    assert "повреждены" in status.inner_text()
    answers.append(False)
    save_as("Recovery")
    assert eval_js("key => localStorage.getItem(key)", key) == "{bad json"
    answers.append(True)
    save_as("Recovery")
    assert stored()["presets"][0]["name"] == "Recovery"

    # Failed storage write cannot mutate the in-memory list or destroy saved values.
    eval_js("""() => {
        Storage.prototype.setItem = function() {
            throw new DOMException("Quota exceeded", "QuotaExceededError");
        };
    }""")
    save_as("Rejected")
    assert "Не удалось сохранить" in status.inner_text()
    assert choices.locator("option").count() == 2
    page.reload()
    assert stored()["presets"][0]["name"] == "Recovery"

    # Unavailable localStorage is a user-visible error, not an uncaught exception.
    page.add_init_script("""Storage.prototype.getItem = function() {
        throw new DOMException("Blocked", "SecurityError");
    };""")
    page.reload()
    assert "Хранилище недоступно" in status.inner_text()
    assert page.locator("#custom-preset-apply").is_disabled()
    page.set_viewport_size({"width": 390, "height": 844})
    assert eval_js("document.body.scrollWidth <= 390")
    assert not errors, errors
    assert not answers, answers
    print("PASS", target)
    browser.close()
