// Applies the saved theme before the first paint, so the page doesn't flash.
try {
  var t = localStorage.getItem("ds-theme");
  var dark = t === "dark" || (t !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  var b = localStorage.getItem("ds-brand");
  if (b === "moon" || b === "glass") document.documentElement.dataset.brand = b;
} catch (e) {}
