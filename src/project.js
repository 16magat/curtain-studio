// Portable, versioned scene files. Original image bytes never leave the browser.
const portableProject = (() => {
  const format = "curtain-studio";
  const version = 1;
  const maxImageBytes = 20_000_000;
  const maxProjectBytes = 214_000_000; // Eight images, base64 expansion, metadata.
  const { maxSide, maxImagePixels, maxTotalPixels } = projectImageLimits;
  const mimeTypes = ["image/png", "image/jpeg", "image/webp"];
  const imageKeys = projectImageKeys;
  const fail = (message) => { throw new Error(message); };
  const require = (condition, message = "Некорректная структура проекта.") => {
    if (!condition) fail(message);
  };
  const record = (o) => o !== null && typeof o === "object" && !Array.isArray(o);
  const integer = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
  const onlyKeys = (o, keys) => record(o) && Object.keys(o).every(k => keys.includes(k));
  const checkSize = (w, h) => {
    require(integer(w, 1, maxSide) && integer(h, 1, maxSide) &&
      w * h <= maxImagePixels, "Слишком большое изображение (до 8192 px и 32 Мп).");
  };

  // Read actual dimensions before handing potentially large images to the decoder.
  function imageHeader(bytes, mime) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const ascii = (pos, str) => [...str].every((ch, j) => bytes[pos + j] === ch.charCodeAt(0));
    const signature = (sig) => sig.every((b, i) => bytes[i] === b);
    const u24 = (p) => bytes[p] + bytes[p + 1] * 256 + bytes[p + 2] * 65536;
    let w, h;
    if (mime === "image/png" && bytes.length >= 33 &&
        signature([137,80,78,71,13,10,26,10]) && view.getUint32(8) === 13 && ascii(12, "IHDR")) {
      w = view.getUint32(16); h = view.getUint32(20);
    } else if (mime === "image/jpeg" && signature([255,216,255])) {
      // Scan JPEG segments until a Start Of Frame marker supplies dimensions.
      for (let p = 2; p < bytes.length;) {
        if (bytes[p++] !== 255) break;
        while (bytes[p] === 255) p++;
        const marker = bytes[p++];
        if (marker === 0xda || marker === 0xd9 || p + 2 > bytes.length) break;
        if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
        const length = view.getUint16(p);
        if (length < 2 || p + length > bytes.length) break;
        if ([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)) {
          if (length >= 8) { h = view.getUint16(p + 3); w = view.getUint16(p + 5); }
          break;
        }
        p += length;
      }
    } else if (mime === "image/webp" && bytes.length >= 25 &&
        ascii(0, "RIFF") && ascii(8, "WEBP") && view.getUint32(4, true) + 8 === bytes.length) {
      // VP8X canvas, lossless VP8L, or lossy VP8 frame.
      const chunkSize = view.getUint32(16, true);
      if (20 + chunkSize <= bytes.length) {
        if (ascii(12, "VP8X") && chunkSize === 10) {
          w = 1 + u24(24); h = 1 + u24(27);
        } else if (ascii(12, "VP8L") && chunkSize >= 5 && bytes[20] === 0x2f) {
          const bits = view.getUint32(21, true);
          w = 1 + (bits & 0x3fff); h = 1 + ((bits >>> 14) & 0x3fff);
        } else if (ascii(12, "VP8 ") && chunkSize >= 10 &&
            bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
          w = view.getUint16(26, true) & 0x3fff;
          h = view.getUint16(28, true) & 0x3fff;
        }
      }
    }
    require(w > 0 && h > 0, "Тип или содержимое изображения не поддерживается.");
    checkSize(w, h);
    return [w, h];
  }

  function layerSettings(o, i) {
    // Whitelist values, never copy arbitrary properties from untrusted JSON.
    const result = {
      name: base[i].name, x: o.x, y: o.y, w: o.w, h: o.h, color: o.color,
      a: o.a, brightness: o.brightness ?? 100, hidden: !!o.hidden,
      locked: !!o.locked, flipHorizontal: !!o.flipHorizontal, ratio: o.ratio || null,
    };
    if (i === 1) {
      result.handleHeight = o.handleHeight ?? 59;
      result.exteriorBlur = o.exteriorBlur ?? 0;
      result.paneCount = o.paneCount ?? 2;
    }
    if (i === 3) result.finialShape = o.finialShape ?? "round";
    if (i === 4 || i === 5) result.sillOffset = o.sillOffset ?? 0;
    return result;
  }

  function validateLayer(o, i) {
    const settings = layerSettings(base[i], i);
    const keys = Object.keys(settings);
    require(onlyKeys(o, [...keys, ...imageKeys(i)]) &&
      // Older v1 files omit the finial shape; keep their round default.
      keys.every(k => k === "finialShape" || Object.hasOwn(o, k)) &&
      o.name === settings.name &&
      integer(o.x, -1080, 1080) && integer(o.y, -1080, 1080) &&
      integer(o.w, 1, 2160) && integer(o.h, 1, 2160) &&
      (i !== 3 || o.img || o.h <= 70) &&
      typeof o.color === "string" && /^#[0-9a-f]{6}$/i.test(o.color) &&
      integer(o.a, 0, 100) && integer(o.brightness, 0, 200) &&
      ["hidden", "locked", "flipHorizontal"].every(k => typeof o[k] === "boolean") &&
      (o.ratio === null || (Number.isFinite(o.ratio) && o.ratio >= 1 / 2160 && o.ratio <= 2160)) &&
      (i !== 1 || (integer(o.handleHeight, 40, 70) && integer(o.exteriorBlur, 0, 20) &&
        [1, 2].includes(o.paneCount))) &&
      (i !== 3 || !Object.hasOwn(o, "finialShape") || rodFinialShapes.includes(o.finialShape)) &&
      ((i !== 4 && i !== 5) || integer(o.sillOffset, -60, 60)));
    return layerSettings(o, i);
  }

  function imageRecord(o) {
    require(onlyKeys(o, ["mime", "width", "height", "base64"]) &&
      mimeTypes.includes(o.mime) && typeof o.base64 === "string" &&
      o.base64.length > 0 && o.base64.length <= 4 * Math.ceil(maxImageBytes / 3) &&
      o.base64.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(o.base64),
      "Некорректные данные изображения. Внешние ссылки запрещены.");
    checkSize(o.width, o.height);
    const length = o.base64.length / 4 * 3 - (o.base64.endsWith("==") ? 2 : o.base64.endsWith("=") ? 1 : 0);
    require(length > 0 && length <= maxImageBytes, "Размер изображения превышает 20 МБ.");
  }

  function validate(data) {
    require(record(data) && data.format === format, "Это не файл проекта Curtain Studio.");
    require(data.version === version, "Версия файла проекта не поддерживается.");
    require(onlyKeys(data, ["format", "version", "selected", "layers"]) &&
      integer(data.selected, 0, base.length - 1) &&
      Array.isArray(data.layers) && data.layers.length === base.length);
    let totalPixels = 0;
    data.layers.forEach((o, i) => {
      validateLayer(o, i);
      for (const key of imageKeys(i)) {
        if (!Object.hasOwn(o, key)) continue;
        const image = o[key];
        imageRecord(image);
        totalPixels += image.width * image.height;
        require(totalPixels <= maxTotalPixels, "Общий размер изображений превышает 64 Мп.");
      }
    });
  }

  function readBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(",", 2)[1]);
      reader.onerror = () => reject(new Error("Не удалось прочитать изображение."));
      reader.readAsDataURL(blob);
    });
  }

  async function encodeImage(img) {
    const file = projectImageFiles.get(img);
    require(file && mimeTypes.includes(file.type) && file.size > 0 &&
      file.size <= maxImageBytes, "Не удалось получить исходное изображение. Загрузите его заново.");
    checkSize(img.naturalWidth, img.naturalHeight);
    imageHeader(new Uint8Array(await file.arrayBuffer()), file.type);
    return { mime: file.type, width: img.naturalWidth, height: img.naturalHeight,
      base64: await readBase64(file) };
  }

  async function encode(layers, selected) {
    // Capture a snapshot synchronously: later edits cannot affect an in-flight save.
    const snapshot = layers.map(o => ({ ...o }));
    const data = { format, version, selected, layers: snapshot.map(layerSettings) };
    let totalPixels = 0;
    for (let i = 0; i < snapshot.length; i++) {
      for (const key of imageKeys(i)) {
        const image = snapshot[i][key];
        if (!image) continue;
        checkSize(image.naturalWidth, image.naturalHeight);
        totalPixels += image.naturalWidth * image.naturalHeight;
        require(totalPixels <= maxTotalPixels, "Общий размер изображений превышает 64 Мп.");
      }
    }
    for (let i = 0; i < snapshot.length; i++) {
      for (const key of imageKeys(i)) {
        if (snapshot[i][key]) data.layers[i][key] = await encodeImage(snapshot[i][key]);
      }
    }
    validate(data);
    return data;
  }

  async function decodeImage(o) {
    const binary = atob(o.base64);
    const bytes = Uint8Array.from(binary, ch => ch.charCodeAt(0));
    const [w, h] = imageHeader(bytes, o.mime);
    // JPEG EXIF may rotate the decoded dimensions by 90 degrees.
    require((w === o.width && h === o.height) ||
      (o.mime === "image/jpeg" && h === o.width && w === o.height),
      "Размер изображения не совпадает с данными проекта.");
    const blob = new Blob([bytes], { type: o.mime });
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      require(img.naturalWidth === o.width && img.naturalHeight === o.height,
        "Размер изображения не совпадает с данными проекта.");
      projectImageFiles.set(img, blob);
      return img;
    } catch {
      fail("Не удалось декодировать изображение проекта.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function decode(data) {
    validate(data);
    // Do not touch the live scene or Undo until every image has been decoded.
    const layers = data.layers.map(validateLayer);
    for (let i = 0; i < layers.length; i++) {
      for (const key of imageKeys(i)) {
        if (Object.hasOwn(data.layers[i], key))
          layers[i][key] = await decodeImage(data.layers[i][key]);
      }
    }
    return { layers, selected: data.selected };
  }

  return { maxProjectBytes, encode, decode, validate, imageHeader };
})();

(() => {
  const saveButton = $("project-save");
  const openButton = $("project-open");
  const input = $("project-file");
  const status = $("project-status");
  let busy = false;
  function setBusy(value) {
    busy = saveButton.disabled = openButton.disabled = value;
  }
  saveButton.onclick = async () => {
    if (busy) return;
    setBusy(true);
    status.textContent = "Сохранение проекта…";
    try {
      const data = await portableProject.encode(state, sel);
      const blob = new Blob([JSON.stringify(data)], { type: "application/json" });
      if (blob.size > portableProject.maxProjectBytes) throw new Error("Слишком большой файл проекта.");
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "curtain-project.curtain.json";
      document.body.append(link);
      try { link.click(); }
      finally {
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
      }
      status.textContent = "Проект сохранён.";
    } catch (error) {
      status.textContent = "Не удалось сохранить проект. " + error.message;
    } finally { setBusy(false); }
  };
  openButton.onclick = () => { if (!busy) input.click(); };
  input.onchange = async () => {
    const file = input.files[0];
    input.value = "";
    if (!file || busy) return;
    setBusy(true);
    status.textContent = "Открытие проекта…";
    const originalState = state;
    const originalLayers = state.map(o => ({ ...o }));
    const unchanged = () => state === originalState && state.every((o, i) => {
      const before = originalLayers[i];
      return Object.keys(o).length === Object.keys(before).length &&
        Object.keys(o).every(k => Object.hasOwn(before, k) && Object.is(o[k], before[k]));
    });
    try {
      if (!file.size || file.size > portableProject.maxProjectBytes)
        throw new Error("Пустой или слишком большой файл.");
      let data;
      try { data = JSON.parse(await file.text()); }
      catch { throw new Error("Файл JSON повреждён."); }
      const restored = await portableProject.decode(data);
      // Do not replace a scene that was edited (or opened in 3D) during decoding.
      if (!unchanged() || $("editor-2d")?.hidden)
        throw new Error("Сцена изменилась во время загрузки. Текущая композиция не изменена; откройте файл повторно.");
      save();
      state = restored.layers;
      sel = restored.selected;
      drag = null;
      keyboardMove = null;
      sync();
      status.textContent = "Проект открыт. Действие можно отменить.";
    } catch (error) {
      status.textContent = "Не удалось открыть проект. " + error.message;
    } finally { setBusy(false); }
  };
})();
