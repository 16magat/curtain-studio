function bound(value, min, max) {
  return Math.max(min, Math.min(max, Math.round(value)));
}
function changeDimension(o, key, value, min, max) {
  if (o.locked) return;
  o[key] = bound(value, min, max);
  if (!o.ratio || !["w", "h"].includes(key)) return;
  const maxHeight = sel === 3 && !o.img ? 70 : 2160;
  const width = key === "w" ? o.w : o.h * o.ratio;
  o.w = bound(width, 1, Math.min(2160, Math.round(maxHeight * o.ratio)));
  o.h = bound(
    width / o.ratio,
    1,
    Math.min(maxHeight, Math.round(2160 / o.ratio)),
  );
}
function refreshTools(o) {
  const hasFabric = sel === 4 || sel === 5;
  for (const [id, key, on, off] of [
    ["lock", "locked", "Разблокировать", "Закрепить"],
    ["hide", "hidden", "Показать", "Скрыть"],
    ["ratio", "ratio", "Пропорции сохранены", "Сохранять пропорции"],
  ]) {
    const btn = $(id);
    btn.hidden = !sel && id !== "hide";
    btn.textContent = o[key] ? on : off;
    btn.setAttribute("aria-pressed", String(!!o[key]));
    btn.onclick = () => {
      save();
      o[key] = o[key] ? false : key === "ratio" ? o.w / o.h : true;
      sync();
    };
  }
    const flip = $("flip");
  flip.hidden = !o.img;
  flip.disabled = !!o.locked;
  flip.setAttribute("aria-pressed", String(!!o.flipHorizontal));

  flip.onclick = () => {
    if (!o.img || o.locked) return;
    save();
    o.flipHorizontal = !o.flipHorizontal;
    sync();
  };
  const paneSelect = $("window-panes");
  const drawnWindow = sel === 1 && !o.img;
  $("window-panes-field").hidden = !drawnWindow;
  paneSelect.disabled = !drawnWindow || !!o.locked;
  paneSelect.value = String(o.paneCount === 1 ? 1 : 2);
  paneSelect.onchange = () => {
    const count = Number(paneSelect.value);
    if (sel !== 1 || state[1] !== o || o.img || o.locked ||
        ![1, 2].includes(count) || count === (o.paneCount === 1 ? 1 : 2)) return;
    save();
    o.paneCount = count;
    sync();
  };
  $("rod").hidden = $("sill").hidden = !hasFabric;
  for (const id of ["ratio", "center", "rod", "sill", "upload"])
    $(id).disabled = !!o.locked;
}
function alignTo(target) {
  const o = state[sel];
  if (o.locked) return;
  save();
  o.y = bound(target, -1080, 1080);
  sync();
}
$("rod").onclick = () => alignTo(state[3].y + state[3].h / 2);
function sillPosition(o) {
  return bound(state[2].y - o.h + o.sillOffset, -1080, 1080);
}

$("sill").onclick = () => alignTo(sillPosition(state[sel]));
