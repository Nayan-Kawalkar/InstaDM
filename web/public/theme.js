// Applies the saved theme before the first paint, so the page doesn't flash.
try {
  var t = localStorage.getItem("ds-theme");
  document.documentElement.dataset.theme = t === "dark" || (t !== "light" && matchMedia("(prefers-color-scheme: dark)").matches) ? "dark" : "light";
} catch (e) {}
