// Export only the Canvas bitmap; HTML guides and editor controls stay outside.
(() => {
  const format = $("export-format");
  const quality = $("export-quality");
  const qualityField = $("export-quality-field");
  const qualityValue = $("export-quality-value");
  const name = $("export-name");
  const button = $("export");
  const status = $("export-status");
  const formats = {
    "image/png": { label: "PNG", extension: "png" },
    "image/jpeg": { label: "JPEG", extension: "jpg" },
    "image/webp": { label: "WebP", extension: "webp" },
  };

  function updateControls() {
    qualityField.hidden = format.value === "image/png";
    qualityValue.value = quality.value + "%";
    button.textContent = "↓ Скачать " + formats[format.value].label;
    status.textContent = "";
  }

  function fileName(extension) {
    // Replace a supplied image extension instead of appending a second one.
    let stem = name.value.trim()
      .replace(/(?:\.(?:png|jpe?g|webp))+$/i, "")
      .replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g, "_")
      .replace(/[. ]+$/g, "");
    return (stem || "curtain-1080") + "." + extension;
  }

  async function matchesFormat(blob, mime) {
    if (!blob || blob.type !== mime) return false;
    const bytes = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
    const starts = (signature) => signature.every((v, i) => bytes[i] === v);
    if (mime === "image/png")
      return starts([137, 80, 78, 71, 13, 10, 26, 10]);
    if (mime === "image/jpeg") return starts([255, 216, 255]);
    return starts([82, 73, 70, 70]) &&
      [87, 69, 66, 80].every((v, i) => bytes[8 + i] === v);
  }

  format.addEventListener("change", updateControls);
  quality.addEventListener("input", updateControls);

  button.onclick = async () => {
    const mime = format.value;
    const selected = formats[mime];
    const compression = Math.max(10, Math.min(100, Number(quality.value))) / 100;
    const filename = fileName(selected.extension);
    button.disabled = true;
    status.textContent = "";
    try {
      let source = cv;
      if (mime === "image/jpeg") {
        // JPEG has no alpha channel. Flatten onto white without changing the scene.
        source = document.createElement("canvas");
        source.width = cv.width;
        source.height = cv.height;
        const ctx = source.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, source.width, source.height);
        ctx.drawImage(cv, 0, 0);
      }

      const blob = await new Promise((resolve) => {
        source.toBlob(resolve, mime, mime === "image/png" ? undefined : compression);
      });

      // Browsers may fall back to PNG for unsupported encoders.
      if (!(await matchesFormat(blob, mime))) {
        status.textContent = "Не удалось сохранить " + selected.label +
          ". Выберите другой формат или браузер.";
        return;
      }

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.download = filename;
      link.href = url;
      document.body.append(link);
      try {
        link.click();
      } finally {
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
      }
    } catch {
      status.textContent = "Не удалось сохранить изображение. Попробуйте ещё раз.";
    } finally {
      button.disabled = false;
    }
  };

  updateControls();
})();
