// A session-only DOM overlay; never enters the scene or draws onto its Canvas.
(() => {
  const overlay = $("reference-overlay");
  const controls = $("reference-controls");
  const input = $("reference-file");
  const upload = $("reference-upload");
  const name = $("reference-name");
  const status = $("reference-status");
  const visible = $("reference-visible");
  const fields = Object.fromEntries(["opacity", "scale", "x", "y"].map(key => [key, $("reference-" + key)]));
  const defaults = { opacity: 40, scale: 100, x: 0, y: 0 };
  let current = null, pending = null, generation = 0;
  const canvasSize = 1080;
  const mimeTypes = ["image/png", "image/jpeg", "image/webp"];

  function release(entry) {
    if (!entry || !entry.url) return;
    entry.image.removeAttribute("src");
    URL.revokeObjectURL(entry.url);
    entry.url = null;
  }
  function cancelPending() {
    generation++;
    release(pending);
    pending = null;
    return generation;
  }
  function resetFields(keys) {
    for (const key of keys) fields[key].value = defaults[key];
  }
  function renderOverlay() {
    for (const [key, field] of Object.entries(fields)) {
      $("reference-" + key + "-value").textContent = field.value + (key === "x" || key === "y" ? " px" : " %");
    }
    controls.hidden = !current;
    overlay.hidden = !current || !visible.checked;
    upload.textContent = current ? "↑ Заменить референс" : "↑ Загрузить референс";
    name.textContent = current?.name ?? "";
    if (!current) return;
    const image = current.image;
    const scale = Number(fields.scale.value) / 100;
    const fit = Math.max(image.naturalWidth, image.naturalHeight);
    // Percentages are measured against the square preview, regardless of CSS size.
    Object.assign(image.style, {
      width: `${100 * scale * image.naturalWidth / fit}%`,
      height: `${100 * scale * image.naturalHeight / fit}%`,
      left: `${50 + 100 * Number(fields.x.value) / canvasSize}%`,
      top: `${50 + 100 * Number(fields.y.value) / canvasSize}%`,
      opacity: String(Number(fields.opacity.value) / 100),
    });
  }
  async function loadReference(file) {
    if (!file) return;
    const ticket = cancelPending();
    let candidate = null;
    status.textContent = "Загрузка референса…";
    try {
      if (!mimeTypes.includes(file.type) || !file.size || file.size > 20_000_000)
        throw new Error("Выберите PNG, JPEG или WebP до 20 МБ.");
      // Reuse existing project header validation before decoding large images.
      portableProject.imageHeader(new Uint8Array(await file.arrayBuffer()), file.type);
      if (ticket !== generation) return;
      const image = new Image();
      image.alt = "";
      image.draggable = false;
      candidate = { image, name: file.name, url: URL.createObjectURL(file) };
      pending = candidate;
      image.src = candidate.url;
      await image.decode();
      if (ticket !== generation) return;
      const { maxSide, maxImagePixels } = projectImageLimits;
      const { naturalWidth: w, naturalHeight: h } = image;
      if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 ||
          w > maxSide || h > maxSide || w * h > maxImagePixels)
        throw new Error("Слишком большое или повреждённое изображение (до 8192 px и 32 Мп).");
      const previous = current;
      current = candidate;
      pending = candidate = null;
      overlay.replaceChildren(image);
      release(previous);
      resetFields(Object.keys(defaults));
      visible.checked = true;
      renderOverlay();
      status.textContent = "Референс загружен.";
    } catch (error) {
      if (ticket === generation)
        status.textContent = "Не удалось загрузить референс. " + (error.message || "Проверьте файл.");
    } finally {
      if (pending === candidate) pending = null;
      release(candidate);
    }
  }
  upload.addEventListener("click", () => input.click());
  input.addEventListener("change", () => {
    const file = input.files[0];
    input.value = "";
    return loadReference(file);
  });
  for (const field of Object.values(fields)) field.addEventListener("input", renderOverlay);
  visible.addEventListener("change", renderOverlay);
  $("reference-reset").addEventListener("click", () => {
    resetFields(["scale", "x", "y"]);
    renderOverlay();
  });
  $("reference-remove").addEventListener("click", () => {
    cancelPending();
    overlay.replaceChildren();
    release(current);
    current = null;
    resetFields(Object.keys(defaults));
    visible.checked = true;
    status.textContent = "Референс удалён.";
    renderOverlay();
  });
  renderOverlay();
})();
