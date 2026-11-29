/* Runs before first paint (classic script: the CSP forbids inline code). */
(function () {
  var theme = "indigo";
  var mode = "auto";
  try {
    var saved = JSON.parse(localStorage.getItem("bol-khata:appearance") || "{}");
    if (saved.theme === "emerald" || saved.theme === "gold") theme = saved.theme;
    if (saved.mode === "light" || saved.mode === "dark") mode = saved.mode;
  } catch (e) {
    /* keep defaults */
  }
  if (mode === "auto") {
    mode = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  document.documentElement.dataset.t = theme;
  document.documentElement.dataset.m = mode;
})();
