// Extra blur, in canvas pixels. Keep older layer data at the original 0 px.
function exteriorBlurValue(value) {
  return Number.isFinite(value) ? Math.max(0, Math.min(20, Math.round(value))) : 0;
}

function glassPath(ctx, w, h, frame, panes = 2) {
  const glassHeight = h - 2 * frame;
  if (panes === 1) {
    ctx.rect(frame, frame, w - 2 * frame, glassHeight);
  } else {
    const paneWidth = w / 2 - 2 * frame;
    ctx.rect(frame, frame, paneWidth, glassHeight);
    ctx.rect(w / 2 + frame, frame, paneWidth, glassHeight);
  }
}

// One centered cover crop across the entire window, regardless of pane count.
function paintExteriorPhoto(ctx, img, w, h, frame) {
  const glassWidth = w - 2 * frame;
  const glassHeight = h - 2 * frame;
  const scale = Math.max(glassWidth / img.naturalWidth, glassHeight / img.naturalHeight);
  const width = img.naturalWidth * scale;
  const height = img.naturalHeight * scale;
  ctx.drawImage(img, (w - width) / 2, (h - height) / 2, width, height);
}

function paintDemoExterior(ctx, w, h) {
  // Preserve the original stylized demonstration landscape.
  ctx.filter = "blur(19px)";
  for (let j = 0; j < 44; j++) {
    ctx.beginPath();
    ctx.arc((j * 193) % w, h * (0.45 + 0.49 * Math.abs(Math.sin(j))), 30 + j, 0, 7);
    ctx.fillStyle = ["#a2ac8166", "#f4eec288", "#6c937366"][j % 3];
    ctx.fill();
  }
}

// Build a seamless, edge-extended image before filtering. The padding exceeds
// four times the maximum blur radius, so the transparent canvas edge stays out
// of the glass. Reuse it across slider updates and moves of the same window.
const exteriorPadding = 82;
let exteriorBuffer;
function paddedExterior(img, w, h, frame) {
  if (exteriorBuffer && exteriorBuffer.img === img &&
      exteriorBuffer.w === w && exteriorBuffer.h === h) return exteriorBuffer.canvas;
  const width = Math.ceil(w - 2 * frame), height = Math.ceil(h - 2 * frame);
  const source = document.createElement("canvas");
  source.width = width;
  source.height = height;
  const sc = source.getContext("2d");
  sc.scale(width / (w - 2 * frame), height / (h - 2 * frame));
  sc.translate(-frame, -frame);
  if (img) paintExteriorPhoto(sc, img, w, h, frame);
  else paintDemoExterior(sc, w, h);

  const pad = exteriorPadding;
  const canvas = document.createElement("canvas");
  canvas.width = width + 2 * pad;
  canvas.height = height + 2 * pad;
  const pc = canvas.getContext("2d");
  // Copy the center and stretch its edge rows, columns and corner pixels.
  // No new color is introduced and transparency within PNGs is retained.
  pc.imageSmoothingEnabled = false;
  const columns = [[0, 1, 0, pad], [0, width, pad, width], [width - 1, 1, pad + width, pad]];
  const rows = [[0, 1, 0, pad], [0, height, pad, height], [height - 1, 1, pad + height, pad]];
  for (const [sx, sw, dx, dw] of columns)
    for (const [sy, sh, dy, dh] of rows)
      pc.drawImage(source, sx, sy, sw, sh, dx, dy, dw, dh);
  exteriorBuffer = { img, w, h, canvas };
  return canvas;
}

function drawWindowExterior(ctx, img, w, h, frame, blur = 0, panes = 2) {
  ctx.save();
  ctx.beginPath();
  glassPath(ctx, w, h, frame, panes);
  ctx.clip();
  if (blur > 0) {
    const padded = paddedExterior(img, w, h, frame);
    const sx = (w - 2 * frame) / (padded.width - 2 * exteriorPadding);
    const sy = (h - 2 * frame) / (padded.height - 2 * exteriorPadding);
    ctx.filter = `blur(${blur}px)`;
    ctx.drawImage(padded, frame - exteriorPadding * sx, frame - exteriorPadding * sy,
      padded.width * sx, padded.height * sy);
  } else {
    paintExteriorPhoto(ctx, img, w, h, frame);
  }
  ctx.restore();
}

function drawDemoExterior(ctx, w, h, frame, blur, panes = 2) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  // With additional blur keep the original rendering behind the frame, even
  // when the entire window layer is semi-transparent.
  if (blur > 0) glassPath(ctx, w, h, frame, panes);
  ctx.clip("evenodd");
  paintDemoExterior(ctx, w, h);
  ctx.restore();
  if (blur > 0) drawWindowExterior(ctx, null, w, h, frame, blur, panes);
}

let exteriorBlurGesture = null;

function refreshExteriorTools(o) {
  const available = sel === 1 && !o.img;
  $("window-exterior").hidden = !available;
  $("exterior-upload").disabled = !available || !!o.locked;
  $("exterior-reset").disabled = !available || !!o.locked || !o.exteriorImg;
  $("exterior-status").textContent = available && o.exteriorImg ? "Пейзаж загружен." : "";
  const blur = exteriorBlurValue(o.exteriorBlur);
  $("exterior-blur").value = blur;
  $("exterior-blur").disabled = !available || !!o.locked;
  $("exterior-blur-value").textContent = blur + " px";
  exteriorBlurGesture = null;
}

(() => {
  const input = $("exterior-file");
  const status = $("exterior-status");
  let request = 0;
  const editable = () => !state[1].img && !state[1].locked;

  const blurSlider = $("exterior-blur");
  blurSlider.oninput = () => {
    if (sel !== 1 || !editable()) return;
    const layer = state[1];
    const value = exteriorBlurValue(+blurSlider.value);
    if (value === exteriorBlurValue(layer.exteriorBlur)) return;
    if (exteriorBlurGesture !== layer) {
      save();
      exteriorBlurGesture = layer;
    }
    layer.exteriorBlur = value;
    $("exterior-blur-value").textContent = value + " px";
    draw();
  };
  blurSlider.onchange = blurSlider.onblur = () => { exteriorBlurGesture = null; };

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
      const problem = projectImageProblem(1, "exteriorImg", img);
      if (problem) { status.textContent = problem; return; }
      projectImageFiles.set(img, file);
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
