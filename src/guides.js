// Editor-only overlay: no changes to Canvas pixels or scene history.
(() => {
  const toggle = document.getElementById("guides-toggle");
  const guides = document.getElementById("alignment-guides");
  toggle.checked = false;
  guides.hidden = true;
  toggle.addEventListener("change", () => {
    guides.hidden = !toggle.checked;
  });
})();
