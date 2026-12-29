// The stored position is always the top of the layer in canvas pixels.
// The fabric control can instead display its lower edge relative to the sill.
let fabricRelative = true;
function syncVerticalField(o) {
  const field = $("fields").querySelector("[data-field=y]");
  if (!field) return;
  const relative = fabricRelative && (sel === 4 || sel === 5);
  const origin = relative ? state[2].y - o.h : 0;
  for (const input of [field, field.parentElement.querySelector("input[type=number]")]) {
    input.min = -1080 - origin;
    input.max = 1080 - origin;
    input.value = o.y - origin;
  }
}

function sync() {
  const o = state[sel];
  refreshTools(o);
  refreshExteriorTools(o);
  refreshSillTextureTools(o);
  $("title").textContent = o.name;
  $("help").textContent = hints[sel];
  $("layers").replaceChildren();
  $("fields").replaceChildren();
  $("center").hidden = !sel || sel === 1;
  const sameColor = state[1].color === state[2].color;
  $("preset").value = sameColor ? state[1].color : "";
  if ($("preset").selectedIndex < 0) $("preset").value = "";
  $("undo").disabled = !historyList.length;
  state.forEach((s, i) => {
    let b = document.createElement("button");
    b.innerHTML =
      "<span>" +
      (!s.a || s.hidden ? "○" : s.img ? "▧" : "◈") +
      "</span>" +
      s.name;
    b.className = i === sel ? "on" : "";
    b.onclick = () => {
      sel = i;
      sync();
    };
    $("layers").prepend(b);
  });
  if (sel === 3 && !o.img) {
    const label = document.createElement("label");
    label.textContent = "Форма наконечников";
    const select = document.createElement("select");
    select.setAttribute("aria-label", label.textContent);
    select.dataset.field = "finialShape";
    const names = [
      "Круглые",
      "Цилиндрические",
      "Конические",
      "Без наконечников",
    ];
    rodFinialShapes.forEach((value, i) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = names[i];
      select.append(option);
    });
    select.value = rodFinialShape(o.finialShape);
    select.onchange = () => {
      const shape = rodFinialShape(select.value);
      if (shape === rodFinialShape(o.finialShape)) return;
      save();
      o.finialShape = shape;
      sync();
    };
    label.append(select);
    $("fields").append(label);
  }
  const isFabric = sel === 4 || sel === 5;
  const relative = isFabric && fabricRelative;
  for (let [key, label, min, max] of [
    ["a", "Непрозрачность", 0, 100],
    ["brightness", "Яркость", 0, 200],
    ["w", "Ширина", 1, 2160],
    ["h", sel === 1 ? "Высота окна" : sel === 3 && !o.img ? "Толщина штанги" : "Высота", 1, sel === 3 && !o.img ? 70 : 2160],
    ["x", "По горизонтали", -1080, 1080],
    ["y", relative ? "Низ от подоконника" : "Верх от края кадра", -1080, 1080],
    ["handleHeight", o.paneCount === 1 ? "Ручка от верха рамы" : "Ручки от верха рамы", 40, 70],
    ["color", "Цвет"],
  ]) {
    if (
      (!sel && ["x", "y", "w", "h"].includes(key)) ||
            (o.img && key === "color") ||
            (key === "brightness" && !o.img) ||
            (key === "handleHeight" && (sel !== 1 || o.img))
    )
      continue;
    let el = document.createElement("div");
    el.innerHTML = '<div class="row"><output></output></div><input>';
    const row = el.firstElementChild;
    if (key === "y" && isFabric) {
      const mode = document.createElement("select");
      mode.id = "vertical-reference";
      mode.setAttribute("aria-label", "Положение ткани по вертикали");
      mode.add(new Option("Низ от подоконника", "sill"));
      mode.add(new Option("Верх от края кадра", "canvas"));
      mode.value = relative ? "sill" : "canvas";
      mode.onchange = () => {
        fabricRelative = mode.value === "sill";
        sync();
        $("vertical-reference").focus();
      };
      row.prepend(mode);
    } else row.prepend(label);
    const position = value => key === "y" && relative ? value + state[2].y - o.h : value;
    let inp = el.querySelector("input"),
      out = el.querySelector("output");
    inp.setAttribute("aria-label", label);
    inp.type = min === undefined ? "color" : "range";
    if (min !== undefined) {
      inp.min = min;
      inp.max = max;
    }
    inp.value = o[key];
    let update = () =>
      (out.textContent =
          o[key] + (["a", "handleHeight", "brightness"].includes(key) ? " %" : key === "color" ? "" : " px"));
    update();
    if (["x", "y", "w", "h"].includes(key)) {
      inp.disabled = !!o.locked;
      const num = document.createElement("input");
      num.type = "number";
      num.min = min;
      num.max = max;
      num.value = o[key];
      num.disabled = inp.disabled;
      num.setAttribute("aria-label", label + " в пикселях");
      out.replaceChildren(num);
      num.onchange = () => {
        if (!Number.isFinite(num.valueAsNumber)) {
          num.value = inp.value;
          return;
        }
        const value = bound(position(num.valueAsNumber), min, max);
        if (value === o[key]) {
          num.value = inp.value;
          return;
        }
        save();
        changeDimension(o, key, value, min, max);
        sync();
      };
      update = () => {
        num.value = inp.value;
      };
    }
    inp.dataset.field = key;
    let started = false;
    inp.oninput = () => {
      if (!started) save();
      started = true;
      if (["x", "y", "w", "h"].includes(key)) {
        changeDimension(o, key, position(+inp.value), min, max);
        if (o.ratio && ["w", "h"].includes(key)) {
          for (const el of $("fields").querySelectorAll(
            "[data-field=w],[data-field=h]",
          )) {
            el.value = o[el.dataset.field];
            el.parentElement.querySelector("input[type=number]").value =
              el.value;
          }
        }
        if (isFabric) syncVerticalField(o);
      } else o[key] = min === undefined ? inp.value : +inp.value;
      update();
      draw();
    };
    inp.onchange = () => {
      started = false;
      if (key === "a" || key === "color") sync();
    };
    $("fields").append(el);
    if (key === "y" && isFabric) {
      syncVerticalField(o);
      if (relative) {
        const hint = document.createElement("small");
        hint.textContent = "0 — вровень, минус — выше, плюс — ниже (px)";
        el.append(hint);
      }
    }
    if (key === "brightness") {
      const reset = document.createElement("button");
      reset.type = "button";
      reset.textContent = "Сбросить яркость";
      reset.onclick = () => {
        if (o.brightness === 100) return;
        save();
        o.brightness = 100;
        sync();
      };
      $("fields").append(reset);
    }
  }
  draw();
}
$("center").onclick = () => {
  const x = bound(
    state[1].x + (state[1].w - state[sel].w) / 2,
    -1080,
    1080,
  );
  if (state[sel].locked || x === state[sel].x) return;
  save();
  state[sel].x = x;
  sync();
};
$("undo").onclick = () => {
  if (historyList.length) state = historyList.pop();
  sync();
};
$("reset").onclick = () => {
  save();
  state = structuredClone(base);
  sync();
};
$("remove").onclick = () => {
  save();
  state[sel] = { ...base[sel] };
  sync();
};
$("preset").onchange = (e) => {
  save();
  state[1].color = state[2].color = e.target.value;
  sync();
};
const photoRequests = new WeakMap();
$("upload").onclick = () => $("file").click();
$("file").onchange = async (e) => {
  let f = e.target.files[0];
  if (!f) return;
  e.target.value = "";
  let i = sel,
    target = state[i],
    url = URL.createObjectURL(f),
    img = new Image();
  const request = {};
  photoRequests.set(target, request);
  try {
    if (
      !["image/png", "image/webp", "image/jpeg"].includes(f.type) ||
      f.size > 20000000
    )
      throw Error();
    img.src = url;
    await img.decode();
    if (photoRequests.get(target) !== request || state[i] !== target || target.locked) return;
    const problem = projectImageProblem(i, "img", img);
    if (problem) { $("status").textContent = problem; return; }
    projectImageFiles.set(img, f);
    save();
    let o = target;
    o.img = img;
    o.brightness = 100;
    o.flipHorizontal = false;
    o.hidden = false;
    o.ratio = null;
    o.a = 100;
    if (i) {
      let scale = Math.min(
        960 / img.width,
        (i === 2 ? 100 : i === 3 ? 70 : 950) / img.height,
        o.w / img.width,
      );
      o.w = Math.max(1, Math.round(img.width * scale));
      o.h = Math.max(1, Math.round(img.height * scale));
      o.x = Math.round((1080 - o.w) / 2);
      o.ratio = o.w / o.h;
    }
    $("status").textContent = "Фото загружено";
    sync();
  } catch {
    if (photoRequests.get(target) === request && state[i] === target)
      $("status").textContent = "Выберите PNG, JPEG или WebP до 20 МБ.";
  } finally {
    URL.revokeObjectURL(url);
  }
};
cv.onpointerdown = (e) => {
  if (!sel || drag || state[sel].locked || state[sel].hidden || !state[sel].a) return;
  cv.setPointerCapture(e.pointerId);
  drag = {
    id: e.pointerId,
    x: e.clientX,
    y: e.clientY,
    o: { ...state[sel] },
  };
};
cv.onpointermove = (e) => {
  if (drag?.id !== e.pointerId) return;
  if (!drag.moved && e.clientX === drag.x && e.clientY === drag.y) return;
  if (!drag.moved) save();
  drag.moved = true;
  for (let key of ["x", "y"])
    state[sel][key] = Math.max(
      -1080,
      Math.min(
        1080,
        Math.round(
          drag.o[key] +
            ((e[key === "x" ? "clientX" : "clientY"] - drag[key]) * 1080) /
              cv.clientWidth,
        ),
      ),
    );
  const x = $("fields").querySelector("[data-field=x]");
  x.value = x.parentElement.querySelector("input[type=number]").value = state[sel].x;
  syncVerticalField(state[sel]);
  draw();
};
cv.onlostpointercapture = () => {
  drag = null;
  sync();
};
let keyboardMove = null;

document.addEventListener("keydown", (e) => {
  if ($("editor-2d")?.hidden) return;
  const directions = {
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
  };

  if (!directions[e.key] || e.ctrlKey || e.metaKey || e.altKey)
    return;

  if (e.target.closest?.("input, textarea, select, [contenteditable]"))
    return;

  const o = state[sel];
  if (!sel || drag || o.locked || o.hidden || !o.a)
    return;

  e.preventDefault();

  const step = e.shiftKey ? 10 : 1;
  const [dx, dy] = directions[e.key];

  const x = bound(o.x + dx * step, -1080, 1080);
  const y = bound(o.y + dy * step, -1080, 1080);

  if (x === o.x && y === o.y) return;

  if (!e.repeat || keyboardMove?.key !== e.key ||
      keyboardMove?.layer !== o) {
    save();
  }

  keyboardMove = { key: e.key, layer: o };

  o.x = x;
  o.y = y;
  sync();
});

document.addEventListener("keyup", (e) => {
  if (keyboardMove?.key === e.key) keyboardMove = null;
});

window.addEventListener("blur", () => {
  keyboardMove = null;
});
sync();
