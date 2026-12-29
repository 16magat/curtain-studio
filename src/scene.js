const $ = (id) => document.getElementById(id),
  cv = document.querySelector("canvas"),
  c = cv.getContext("2d");
const layer = (name, x, y, w, h, color, a = 100) => ({
  name,
  x,
  y,
  w,
  h,
  color,
  a,
});
const rodFinialShapes = ["round", "cylinder", "cone", "none"];
const rodFinialShape = value => rodFinialShapes.includes(value) ? value : "round";
const base = [
  layer("Фон", 0, 0, 1080, 1080, "#ffffff"),
  { ...layer("Окно", 182, 110, 716, 760, "#915e3c"), handleHeight: 59, exteriorBlur: 0, paneCount: 2 },
  layer("Подоконник", 145, 870, 790, 26, "#915e3c"),
  { ...layer("Карниз", 118, 48, 844, 20, "#bc9060"), finialShape: "round" },
  { ...layer("Вуаль", 165, 65, 750, 788, "#ffffff", 72), sillOffset: 0 },
  { ...layer("Штора", 141, 44, 798, 865, "#ac9076"), sillOffset: 0 },
];
const hints = [
  "Фото заполняет фон с обрезкой по краям.",
  "Для готового фото с подоконником скройте лишний слой.",
  "Можно заменить своим PNG.",
  "Настройте ширину и цвет штанги.",
  "Загрузите полупрозрачную ткань отдельным PNG.",
  "Для целой шторы с вуалью скройте демо-вуаль. Лучше использовать PNG без фона.",
];
let state = structuredClone(base),
  sel = 5,
  historyList = [],
  drag = null;
// Keep original local image bytes available while the image (including Undo) lives.
const projectImageFiles = new WeakMap();
// The live editor and portable project must accept the same image dimensions.
const projectImageLimits = { maxSide: 8192, maxImagePixels: 32_000_000, maxTotalPixels: 64_000_000 };
const projectImageKeys = i => ["img", ...(i === 1 ? ["exteriorImg"] : i === 2 ? ["sillTexture"] : [])];
function projectImageProblem(index, key, image) {
  const { maxSide, maxImagePixels, maxTotalPixels } = projectImageLimits;
  const { naturalWidth: w, naturalHeight: h } = image;
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 ||
      w > maxSide || h > maxSide || w * h > maxImagePixels)
    return "Слишком большое или повреждённое изображение (до 8192 px и 32 Мп).";
  let total = w * h;
  state.forEach((layer, i) => {
    for (const field of projectImageKeys(i)) {
      if (i === index && field === key) continue;
      const existing = layer[field];
      if (existing) total += existing.naturalWidth * existing.naturalHeight;
    }
  });
  return total > maxTotalPixels ? "Общий размер изображений проекта превышает 64 Мп." : "";
}

function save() {
  historyList.push(state.map((o) => ({ ...o })));
  if (historyList.length > 18) historyList.shift();
  $("undo").disabled = false;
}
