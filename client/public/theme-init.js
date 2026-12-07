// Runs before the page is drawn, so a dark-mode visitor never sees a white flash. (A separate file: the
// site's Content-Security-Policy does not allow inline scripts.) Saved choice first, else the device setting.
(function () {
  try {
    var saved = localStorage.getItem('wereuse:theme');
    var dark = saved ? saved === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.classList.toggle('dark', dark);
  } catch (e) {
    /* private mode: light */
  }
})();
