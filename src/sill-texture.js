// A material sample is local image data, not a replacement photo of the layer.
// Compose it with the original base color before drawing the shadow and shading.
let sillMaterialCache = null;
function sillMaterial(o) {
  const { w, h, color, sillTexture: texture } = o;
  if (sillMaterialCache && sillMaterialCache.texture === texture &&
      sillMaterialCache.w === w && sillMaterialCache.h === h &&
      sillMaterialCache.color === color) return sillMaterialCache.canvas;

  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(w);
  canvas.height = Math.ceil(h);
  const ctx = canvas.getContext("2d");
  ctx.scale(canvas.width / w, canvas.height / h);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, w, h);
  const scale = Math.max(w / texture.naturalWidth, h / texture.naturalHeight);
  const width = texture.naturalWidth * scale, height = texture.naturalHeight * scale;
  // The buffer clips the centered cover crop to the exact sill rectangle.
  // Transparent areas of a PNG reveal the current solid material color.
  ctx.drawImage(texture, (w - width) / 2, (h - height) / 2, width, height);
  sillMaterialCache = { texture, w, h, color, canvas };
  return canvas;
}

function drawSillSurface(ctx, o) {
  // Draw a single opaque surface, just like the original color rectangle,
  // so layer opacity and the existing shadow behave the same way.
  ctx.drawImage(sillMaterial(o), 0, 0, o.w, o.h);
}

function refreshSillTextureTools(o) {
  const available = sel === 2 && !o.img;
  $("sill-texture-panel").hidden = !available;
  $("sill-texture-upload").disabled = !available || !!o.locked;
  $("sill-texture-reset").disabled = !available || !!o.locked || !o.sillTexture;
  $("sill-texture-status").textContent = available && o.sillTexture ? "Текстура загружена." : "";
}

(() => {
  const input = $("sill-texture-file");
  const status = $("sill-texture-status");
  let request = 0;
  const editable = () => !state[2].img && !state[2].locked;

  $("sill-texture-upload").onclick = () => {
    if (sel === 2 && editable()) input.click();
  };
  input.onchange = async (event) => {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file || sel !== 2 || !editable()) return;
    const token = ++request;
    const layer = state[2];
    let url = null;
    status.textContent = "Загрузка текстуры…";
    try {
      if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
          file.size > 20000000) {
        status.textContent = "Выберите PNG, JPEG или WebP до 20 МБ.";
        return;
      }
      url = URL.createObjectURL(file);
      const img = new Image();
      img.src = url;
      await img.decode();
      if (!img.naturalWidth || !img.naturalHeight) throw new Error("Empty image");
      // A newer upload, Undo, reset, lock or full layer replacement may have
      // invalidated this asynchronous request while the file was decoding.
      if (token !== request) return;
      if (state[2] !== layer || !editable()) {
        if (sel === 2) status.textContent = "Загрузка отменена: слой изменился.";
        return;
      }
      const problem = projectImageProblem(2, "sillTexture", img);
      if (problem) { status.textContent = problem; return; }
      projectImageFiles.set(img, file);
      save();
      layer.sillTexture = img;
      sync();
    } catch {
      if (token === request && sel === 2)
        status.textContent = "Не удалось открыть текстуру. Проверьте файл.";
    } finally {
      if (url !== null) URL.revokeObjectURL(url);
    }
  };
  $("sill-texture-reset").onclick = () => {
    if (sel !== 2 || !editable()) return;
    ++request;
    if (!state[2].sillTexture) return;
    save();
    delete state[2].sillTexture;
    sillMaterialCache = null;
    sync();
    status.textContent = "Текстура сброшена.";
  };
})();
