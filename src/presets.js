// Named, versioned scene settings. Never serialize image objects or image URLs.
(() => {
  const storageKey = "curtain-studio.presets.v1";
  const nameInput = $("custom-preset-name");
  const list = $("custom-preset-list");
  const applyButton = $("custom-preset-apply");
  const renameButton = $("custom-preset-rename");
  const deleteButton = $("custom-preset-delete");
  const status = $("custom-preset-status");
  let presets = [];
  let damaged = false;

  function message(text) {
    status.textContent = text;
  }

  function validName(name) {
    return typeof name === "string" && name === name.trim() &&
      name.length > 0 && name.length <= 80;
  }

  function sameName(a, b) {
    return a.toLowerCase() === b.toLowerCase();
  }

  function captureLayer(o, i) {
    // Whitelist primitive properties; keep layer identities independent of photos.
    const layer = {
      name: base[i].name,
      x: o.x, y: o.y, w: o.w, h: o.h,
      color: o.color, a: o.a, brightness: o.brightness ?? 100,
      hidden: !!o.hidden, locked: !!o.locked,
      flipHorizontal: !!o.flipHorizontal, ratio: o.ratio || null,
    };
    if (i === 1) {
      layer.handleHeight = o.handleHeight ?? 59;
      layer.exteriorBlur = o.exteriorBlur ?? 0;
      layer.paneCount = o.paneCount === 1 ? 1 : 2;
    }
    if (i === 3) layer.finialShape = rodFinialShape(o.finialShape);
    if (i === 4 || i === 5) layer.sillOffset = o.sillOffset ?? 0;
    return layer;
  }

  function validLayer(o, i) {
    const within = (value, min, max) =>
      Number.isFinite(value) && value >= min && value <= max;
    return o && typeof o === "object" && !Array.isArray(o) &&
      o.name === base[i].name &&
      within(o.x, -1080, 1080) && within(o.y, -1080, 1080) &&
      within(o.w, 1, 2160) && within(o.h, 1, 2160) &&
      typeof o.color === "string" && /^#[0-9a-f]{6}$/i.test(o.color) &&
      within(o.a, 0, 100) && within(o.brightness, 0, 200) &&
      ["hidden", "locked", "flipHorizontal"].every(k => typeof o[k] === "boolean") &&
      (o.ratio === null || within(o.ratio, 1 / 2160, 2160)) &&
      (i !== 1 || (within(o.handleHeight, 40, 70) &&
        (o.exteriorBlur === undefined ||
          (Number.isInteger(o.exteriorBlur) && within(o.exteriorBlur, 0, 20))) &&
        (o.paneCount === undefined || [1, 2].includes(o.paneCount)))) &&
      (i !== 3 || o.finialShape === undefined || rodFinialShapes.includes(o.finialShape)) &&
      ((i !== 4 && i !== 5) || within(o.sillOffset, -60, 60));
  }

  function readPresets() {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw === null) {
        presets = [];
        damaged = false;
        return;
      }
      const data = JSON.parse(raw);
      const names = new Set();
      if (!data || data.version !== 1 || !Array.isArray(data.presets))
        throw new Error("Invalid preset storage");
      const loaded = data.presets.map(preset => {
        if (!preset || !validName(preset.name) ||
            names.has(preset.name.toLowerCase()) ||
            !Array.isArray(preset.layers) || preset.layers.length !== base.length ||
            !preset.layers.every(validLayer))
          throw new Error("Invalid preset");
        names.add(preset.name.toLowerCase());
        return { name: preset.name, layers: preset.layers.map(captureLayer) };
      });
      presets = loaded;
      damaged = false;
    } catch (error) {
      // Keep damaged storage untouched until the user explicitly agrees to replace it.
      if (error instanceof SyntaxError || error.message === "Invalid preset storage" ||
          error.message === "Invalid preset") {
        damaged = true;
        presets = [];
        message("Данные шаблонов повреждены. При новом сохранении потребуется подтверждение.");
      } else {
        message("Хранилище недоступно. Проверьте настройки браузера.");
      }
    }
  }

  function selectedPreset() {
    return presets.find(preset => preset.name === list.value);
  }

  function updateButtons() {
    const disabled = !selectedPreset();
    applyButton.disabled = renameButton.disabled = deleteButton.disabled = disabled;
  }

  function renderList(selected = "") {
    list.replaceChildren();
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = presets.length ? "Выберите шаблон" : "Нет шаблонов";
    list.append(placeholder);
    for (const preset of presets) {
      const option = document.createElement("option");
      option.value = option.textContent = preset.name;
      list.append(option);
    }
    list.value = presets.some(p => p.name === selected) ? selected : "";
    updateButtons();
  }

  function persist(next, selected, success) {
    if (damaged && !confirm("Повреждённые данные будут заменены. Продолжить?")) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify({ version: 1, presets: next }));
    } catch {
      message("Не удалось сохранить шаблоны. Хранилище недоступно или заполнено.");
      return;
    }
    presets = next;
    damaged = false;
    renderList(selected);
    message(success);
  }

  function requestedName() {
    const name = nameInput.value.trim();
    if (!validName(name)) {
      message("Введите название шаблона (до 80 символов).");
      nameInput.focus();
      return null;
    }
    return name;
  }

  $("custom-preset-save").onclick = () => {
    const name = requestedName();
    if (name === null) return;
    const existing = presets.findIndex(p => sameName(p.name, name));
    if (existing !== -1 && !confirm("Перезаписать шаблон «" + presets[existing].name + "»?"))
      return;
    const layers = state.map(captureLayer);
    if (!layers.every(validLayer)) {
      message("Не удалось сохранить: параметры сцены некорректны.");
      return;
    }
    const next = presets.slice();
    const preset = { name, layers };
    if (existing === -1) next.push(preset);
    else next[existing] = preset;
    persist(next, name, "Шаблон сохранён.");
  };

  list.onchange = () => {
    const selected = selectedPreset();
    if (selected) nameInput.value = selected.name;
    updateButtons();
  };

  applyButton.onclick = () => {
    const selected = selectedPreset();
    if (!selected) return;
    save();
    state = state.map((o, i) => {
      // Keep current photos and unrelated layer properties.
      const restored = { ...o, ...captureLayer(selected.layers[i], i) };
      // A drawn rod uses the editor's existing 70 px height limit.
      if (i === 3 && !restored.img) restored.h = Math.min(restored.h, 70);
      return restored;
    });
    sync();
    message("Шаблон применён. Действие можно отменить.");
  };

  renameButton.onclick = () => {
    const selected = selectedPreset();
    if (!selected) return;
    const name = requestedName();
    if (name === null || name === selected.name) return;
    if (presets.some(p => p !== selected && sameName(p.name, name))) {
      message("Шаблон с таким названием уже существует.");
      return;
    }
    const next = presets.map(p => p === selected ? { ...p, name } : p);
    persist(next, name, "Шаблон переименован.");
  };

  deleteButton.onclick = () => {
    const selected = selectedPreset();
    if (!selected || !confirm("Удалить шаблон «" + selected.name + "»?")) return;
    persist(presets.filter(p => p !== selected), "", "Шаблон удалён.");
  };

  readPresets();
  renderList();
  window.addEventListener("storage", event => {
    if (event.key !== storageKey && event.key !== null) return;
    const previous = list.value;
    readPresets();
    renderList(previous);
  });
})();
