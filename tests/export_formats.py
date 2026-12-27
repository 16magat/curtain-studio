"""Run with the same Playwright/Chromium setup as tests/smoke.py."""
import base64
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

target = Path(os.environ.get("EDITOR", Path(__file__).resolve().parents[1] / "index.html"))
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.getenv("CHROMIUM"))
    page = browser.new_page(viewport={"width": 1280, "height": 840})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(target.resolve().as_uri())
    format_field = page.locator("#export-format")
    quality = page.locator("#export-quality")
    name = page.locator("#export-name")
    assert format_field.input_value() == "image/png"
    assert quality.input_value() == "95" and not quality.is_visible()
    assert name.input_value() == "curtain-1080"

    def download():
        with page.expect_download() as dl:
            page.click("#export")
        return dl.value.suggested_filename, dl.value.path().read_bytes()

    def check_bytes(data, mime):
        if mime == "image/png":
            assert data.startswith(b"\x89PNG\r\n\x1a\n")
        elif mime == "image/jpeg":
            assert data.startswith(b"\xff\xd8\xff")
        else:
            assert data[:4] == b"RIFF" and data[8:12] == b"WEBP"
        result = page.evaluate("""async ({data, mime}) => {
            const bytes = Uint8Array.from(atob(data), ch => ch.charCodeAt(0));
            const image = await createImageBitmap(new Blob([bytes], {type:mime}));
            const canvas = document.createElement("canvas");
            canvas.width = image.width;
            canvas.height = image.height;
            const ctx = canvas.getContext("2d");
            ctx.drawImage(image, 0, 0);
            const pixel = (x,y) => Array.from(ctx.getImageData(x,y,1,1).data);
            return {size:[image.width,image.height], corner:pixel(10,10),
                    center:pixel(540,540)};
        }""", {"data": base64.b64encode(data).decode(), "mime": mime})
        assert result["size"] == [1080, 1080]
        return result

    # Default PNG and guide overlay do not change the exported bitmap.
    filename, original = download()
    assert filename == "curtain-1080.png"
    check_bytes(original, "image/png")
    page.locator("#guides-toggle").check()
    assert download()[1] == original
    page.locator("#guides-toggle").uncheck()

    # Real encoders and quality on the demo scene.
    for mime, extension in [("image/jpeg", "jpg"), ("image/webp", "webp")]:
        format_field.select_option(mime)
        assert quality.is_visible()
        assert quality.get_attribute("min") == "10"
        assert quality.get_attribute("max") == "100"
        name.fill("sample.PNG")
        quality.fill("10")
        assert page.locator("#export-quality-value").inner_text() == "10%"
        filename, low = download()
        assert filename == "sample." + extension
        check_bytes(low, mime)
        quality.fill("100")
        filename, high = download()
        assert filename == "sample." + extension
        check_bytes(high, mime)
        assert len(high) > len(low), mime

    # Transparent border and semi-transparent red rectangle, rendered via scene.
    page.evaluate("""() => {
        state.forEach(o => o.hidden = true);
        Object.assign(state[0], {hidden:false, x:200, y:200, w:680, h:680,
                                  color:"#ff0000", a:50});
        draw();
    }""")
    before = page.evaluate("JSON.stringify(state)")
    history = page.evaluate("historyList.length")
    for mime, extension in [("image/png", "png"), ("image/jpeg", "jpg"), ("image/webp", "webp")]:
        format_field.select_option(mime)
        assert quality.is_visible() == (mime != "image/png")
        if mime != "image/png":
            quality.fill("95")
        name.fill("")
        filename, data = download()
        assert filename == "curtain-1080." + extension
        result = check_bytes(data, mime)
        if mime == "image/jpeg":
            assert all(v >= 250 for v in result["corner"])
            assert result["center"][0] >= 245
            assert all(abs(v - 127) <= 8 for v in result["center"][1:3])
            assert result["center"][3] == 255
        else:
            assert result["corner"][3] == 0
            assert abs(result["center"][3] - 128) <= 1

    assert page.evaluate("JSON.stringify(state)") == before
    assert page.evaluate("historyList.length") == history

    # Unsupported encoder returning PNG must never download a mislabeled WebP.
    format_field.select_option("image/webp")
    page.evaluate("""() => {
        const original = HTMLCanvasElement.prototype.toBlob;
        HTMLCanvasElement.prototype.toBlob = function(callback) {
            original.call(this, callback, "image/png");
        };
    }""")
    downloads = []
    page.on("download", lambda item: downloads.append(item))
    page.click("#export")
    page.wait_for_function('document.getElementById("export-status").textContent.includes("WebP")')
    assert not downloads
    assert page.locator("#export").is_enabled()

    page.set_viewport_size({"width": 390, "height": 844})
    assert page.evaluate("document.body.scrollWidth <= 390")
    assert not errors, errors
    print("PASS", target)
    browser.close()
