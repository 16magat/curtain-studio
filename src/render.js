function rect(x, y, w, h, col) {
  c.fillStyle = col;
  c.fillRect(x, y, w, h);
}
function shade(x, y, w, h, vertical = false) {
  let g = c.createLinearGradient(
    x,
    y,
    vertical ? x : x + w,
    vertical ? y + h : y,
  );
  ["#29170977", "#fff3", "#fff6", "#fff1", "#36200f55"].forEach((v, i) =>
    g.addColorStop(i / 4, v),
  );
  rect(x, y, w, h, g);
}
// Draw one end in rod-local coordinates; the right profile is a mirror of the left.
function drawFinial(x, h, color, shape, right) {
  if (shape === "none") return;
  c.save();
  c.translate(x, h / 2);
  if (right) c.scale(-1, 1);

  c.beginPath();
  if (shape === "cylinder") {
    c.rect(-1.3 * h, -0.75 * h, 1.65 * h, 1.5 * h);
  } else if (shape === "cone") {
    c.moveTo(-1.45 * h, 0);
    c.lineTo(0.35 * h, -0.85 * h);
    c.lineTo(0.35 * h, 0.85 * h);
    c.closePath();
  } else {
    c.arc(0, 0, 1.05 * h, 0, Math.PI * 2);
  }

  const rgb = color.slice(1).match(/.{2}/g).map(part => parseInt(part, 16));
  const tint = amount => "rgb(" + rgb.map(v =>
    Math.round(amount >= 0 ? v + (255 - v) * amount : v * (1 + amount))
  ).join(",") + ")";
  const gradient = shape === "round"
    ? c.createRadialGradient(0, -0.4 * h, 0, 0, 0, 1.1 * h)
    : c.createLinearGradient(0, -h, 0, h);
  gradient.addColorStop(0, tint(0.55));
  gradient.addColorStop(0.5, color);
  gradient.addColorStop(1, tint(-0.3));
  c.fillStyle = gradient;
  c.shadowColor = "#221a1340";
  c.shadowBlur = h * 0.35;
  c.shadowOffsetY = h * 0.18;
  c.fill();
  c.restore();
}
function render(i, o) {
  let { w, h, color: k, img } = o;
  if (img) {
    c.save();
    c.filter = `brightness(${o.brightness ?? 100}%)`;

    if (o.flipHorizontal) {
      c.translate(w, 0);
      c.scale(-1, 1);
    }
    if (i === 0) {
      let s = Math.max(w / img.width, h / img.height);
      c.drawImage(
        img,
        (w - img.width * s) / 2,
        (h - img.height * s) / 2,
        img.width * s,
        img.height * s,
      );
    } else c.drawImage(img, 0, 0, w, h);
    c.restore();
    return;
  }
  if (i === 0) return rect(0, 0, w, h, k);
  if (i === 1) {
    let g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#dbe9ef");
    g.addColorStop(0.52, "#eef2ed");
    g.addColorStop(1, "#93a487");
    rect(0, 0, w, h, g);
    let d = Math.min(w, h) * 0.049;
    const blur = exteriorBlurValue(o.exteriorBlur);
    const panes = o.paneCount === 1 ? 1 : 2;
    if (o.exteriorImg) drawWindowExterior(c, o.exteriorImg, w, h, d, blur, panes);
    else drawDemoExterior(c, w, h, d, blur, panes);
    for (let x of panes === 1 ? [0, w - d] : [0, w / 2 - d, w / 2, w - d]) {
      rect(x, 0, d, h, k);
      shade(x, 0, d, h);
    }
    for (let y of [0, h - d]) {
      rect(0, y, w, d, k);
      shade(0, y, w, d, true);
    }
    // Keep both original handles unchanged in double-pane mode. The single
    // handle sits on the right rail and also fits very small window sizes.
    const handleY = h * (o.handleHeight / 100);
    const handleWidth = panes === 1 ? Math.min(12, d) : 12;
    const handleHeight = panes === 1 ? Math.min(65, h - handleY) : 65;
    for (let x of panes === 1 ? [w - d / 2] : [w / 2 - d / 2, w / 2 + d / 2]) {
      rect(x - handleWidth / 2, handleY, handleWidth, handleHeight, "#726c61");
      shade(x - handleWidth / 2, handleY, handleWidth, handleHeight);
    }
  } else if (i === 2 || i === 3) {
    c.shadowColor = "#221a1340";
    c.shadowBlur = 14;
    c.shadowOffsetY = 9;
    if (i === 2 && o.sillTexture) drawSillSurface(c, o);
    else rect(0, 0, w, h, k);
    c.shadowColor = "transparent";
    shade(0, 0, w, h, true);
    if (i === 3) {
      const shape = rodFinialShape(o.finialShape);
      drawFinial(0, h, k, shape, false);
      drawFinial(w, h, k, shape, true);
    }
  } else if (i === 4) {
    rect(0, 0, w, h, k);
    for (let j = 0; j < 22; j++) {
      let x = (j * w) / 22;
      c.globalAlpha = o.a / 500;
      shade(x, 0, w / 22, h);
      rect(x + 6, 0, 2, h, "#72756e");
    }
    c.globalAlpha = o.a / 100;
    rect(0, h - 12, w, 5, "#dfded8");
  } else {
    for (let side of [0, 1]) {
      c.save();
      if (side) {
        c.translate(w, 0);
        c.scale(-1, 1);
      }
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(w * 0.29, 0);
      c.bezierCurveTo(
        w * 0.28,
        h * 0.4,
        w * 0.12,
        h * 0.52,
        w * 0.11,
        h * 0.68,
      );
      c.quadraticCurveTo(w * 0.12, h * 0.86, w * 0.21, h);
      c.lineTo(0, h);
      c.closePath();
      c.clip();
      rect(0, 0, w, h, k);
      for (let j = 0; j < 6; j++) shade(j * w * 0.048, 0, w * 0.048, h);
      rect(0, h * 0.66, w * 0.14, h * 0.04, "#76563c");
      shade(0, h * 0.66, w * 0.14, h * 0.04, true);
      c.restore();
    }
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(w, 0);
    c.lineTo(w, h * 0.19);
    c.quadraticCurveTo(w * 0.5, h * 0.04, 0, h * 0.19);
    c.closePath();
    c.clip();
    rect(0, 0, w, h, k);
    for (let j = 0; j < 23; j++) shade((j * w) / 23, 0, w / 23, h * 0.2);
  }
}
function draw() {
  c.clearRect(0, 0, 1080, 1080);
  state.forEach((o, i) => {
    if (!o.a || o.hidden) return;
    c.save();
    c.translate(o.x, o.y);
    c.globalAlpha = o.a / 100;
    render(i, o);
    c.restore();
  });
}
