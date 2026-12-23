// Runs before the first paint: keep the page covered until the vault is ready.
// If the main script is slow or fails, show the plain page instead.
(function (c) {
  c.add('boot');
  setTimeout(function () { c.remove('boot'); }, 8000);
})(document.documentElement.classList);
