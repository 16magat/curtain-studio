// One centered cover crop across both panes, clipped to their actual glass area.
function drawWindowExterior(ctx, img, w, h, frame) {
  const glassWidth = w - 2 * frame;
  const glassHeight = h - 2 * frame;
  const paneWidth = w / 2 - 2 * frame;
  const scale = Math.max(glassWidth / img.naturalWidth, glassHeight / img.naturalHeight);
  const width = img.naturalWidth * scale;
  const height = img.naturalHeight * scale;

  ctx.save();
  ctx.beginPath();
  ctx.rect(frame, frame, paneWidth, glassHeight);
  ctx.rect(w / 2 + frame, frame, paneWidth, glassHeight);
  ctx.clip();
  // A future blur filter can be applied here without affecting the frame.
  ctx.drawImage(img, frame + (glassWidth - width) / 2,
    frame + (glassHeight - height) / 2, width, height);
  ctx.restore();
}

function refreshExteriorTools(o) {
  const available = sel === 1 && !o.img;
  $("window-exterior").hidden = !available;
  $("exterior-upload").disabled = !available || !!o.locked;
  $("exterior-reset").disabled = !available || !!o.locked || !o.exteriorImg;
  $("exterior-status").textContent = available && o.exteriorImg ? "Пейзаж загружен." : "";
}

(() => {
  const input = $("exterior-file");
  const status = $("exterior-status");
  let request = 0;
  const editable = () => !state[1].img && !state[1].locked;

  $("exterior-upload").onclick = () => {
    if (sel === 1 && editable()) input.click();
  };

  input.onchange = async (event) => {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file || !editable()) return;
    const token = ++request;
    const windowLayer = state[1];
    let url = null;
    status.textContent = "Загрузка пейзажа…";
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
      // Ignore stale loads if the window was reset, replaced, or locked meanwhile.
      if (token !== request) return;
      if (state[1] !== windowLayer || !editable()) {
        status.textContent = "Загрузка отменена: слой окна изменился.";
        return;
      }
      save();
      windowLayer.exteriorImg = img;
      sync();
    } catch {
      if (token === request)
        status.textContent = "Не удалось открыть пейзаж. Проверьте файл.";
    } finally {
      if (url !== null) URL.revokeObjectURL(url);
    }
  };

  $("exterior-reset").onclick = () => {
    if (sel !== 1 || !editable() || !state[1].exteriorImg) return;
    ++request;
    save();
    delete state[1].exteriorImg;
    sync();
    status.textContent = "Стандартный вид восстановлен.";
  };
})();
