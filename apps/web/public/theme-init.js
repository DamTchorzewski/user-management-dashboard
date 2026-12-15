// Applies the saved theme before the first paint (an external file, so the CSP needs no inline script).
(function () {
  var saved = localStorage.getItem("umd-theme");
  var dark = saved ? saved === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.classList.toggle("dark", dark);
})();
