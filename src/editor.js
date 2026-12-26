function sync() {
  const o = state[sel];
  refreshTools(o);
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
  for (let [key, label, min, max] of [
    ["a", "Непрозрачность", 0, 100],
    ["w", "Ширина", 1, 2160],
    ["h", "Высота", 1, sel === 3 && !o.img ? 70 : 2160],
    ["x", "По горизонтали", -1080, 1080],
    ["y", "По вертикали", -1080, 1080],
    ["handleHeight", "Высота ручек", 40, 70],
    ["color", "Цвет"],
  ]) {
    if (
      (!sel && ["x", "y", "w", "h"].includes(key)) ||
            (o.img && key === "color") ||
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
       o[key] + (["a", "handleHeight"].includes(key) ? " %" : key === "color" ? "" : " px"));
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
      } else o[key] = min === undefined ? inp.value : +inp.value;
      update();
      draw();
    };
    inp.onchange = () => {
      started = false;
      if (key === "a" || key === "color") sync();
    };
    $("fields").append(el);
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
$("upload").onclick = () => $("file").click();
$("file").onchange = async (e) => {
  let f = e.target.files[0];
  if (!f) return;
  e.target.value = "";
  let i = sel,
    url = URL.createObjectURL(f),
    img = new Image();
  try {
    if (
      !["image/png", "image/webp", "image/jpeg"].includes(f.type) ||
      f.size > 20000000
    )
      throw Error();
    img.src = url;
    await img.decode();
    save();
    let o = state[i];
    o.img = img;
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
$("export").onclick = () => {
  let a = document.createElement("a");
  a.download = "curtain-1080.png";
  a.href = cv.toDataURL();
  a.click();
};
sync();
