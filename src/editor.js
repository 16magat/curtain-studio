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
  $("preset").value = state[1].color;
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
  for (let [key, label, min, max] of [
    ["a", "Непрозрачность", 0, 100],
    ["brightness", "Яркость", 0, 200],
    ["w", "Ширина", 1, 2160],
    ["h", "Высота", 1, sel === 3 && !o.img ? 70 : 2160],
    ["x", "По горизонтали", -1080, 1080],
    ["y", "По вертикали", -1080, 1080],
    ["handleHeight", "Высота ручек", 40, 70],
    ["sillOffset", "Отступ от подоконника", -60, 60],
    ["color", "Цвет"],
  ]) {
    if (
      (!sel && ["x", "y", "w", "h"].includes(key)) ||
            (o.img && key === "color") ||
            (key === "brightness" && !o.img) ||
            (key === "sillOffset" && sel !== 4 && sel !== 5) ||
            (key === "handleHeight" && (sel !== 1 || o.img))
    )
      continue;
    let el = document.createElement("label");
    el.innerHTML =
      '<div class="row">' + label + "<output></output></div><input>";
    let inp = el.querySelector("input"),
      out = el.querySelector("output");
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
          num.value = o[key];
          return;
        }
        save();
        changeDimension(o, key, num.valueAsNumber, min, max);
        sync();
      };
      update = () => {
        num.value = o[key];
      };
    }
    if (key === "sillOffset") {
      inp.step = 1;
      inp.disabled = !!o.locked;
    }
    inp.dataset.field = key;
    let started = false;
    inp.oninput = () => {
      if (!started) save();
      started = true;
      if (["x", "y", "w", "h"].includes(key)) {
        changeDimension(o, key, +inp.value, min, max);
        if (o.ratio && ["w", "h"].includes(key)) {
          for (const el of $("fields").querySelectorAll(
            "[data-field=w],[data-field=h]",
          )) {
            el.value = o[el.dataset.field];
            el.parentElement.querySelector("input[type=number]").value =
              el.value;
          }
        }
            } else if (key === "sillOffset") {
        if (o.locked) return;
        o.sillOffset = +inp.value;
        o.y = sillPosition(o);

        const yInput = $("fields").querySelector("[data-field=y]");
        yInput.value = o.y;
        yInput.parentElement.querySelector("input[type=number]").value = o.y;
      } else o[key] = min === undefined ? inp.value : +inp.value;
      update();
      draw();
    };
    inp.onchange = () => {
      started = false;
      if (key === "a" || key === "color") sync();
    };
    $("fields").append(el);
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
  save();
  state[sel].x = bound(
    state[1].x + (state[1].w - state[sel].w) / 2,
    -1080,
    1080,
  );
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
  if (!sel || drag || state[sel].locked || state[sel].hidden) return;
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
