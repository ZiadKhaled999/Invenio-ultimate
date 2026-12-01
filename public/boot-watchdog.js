/*
 * Boot watchdog (external script so strict CSP needs no unsafe-inline).
 * Recovers once if stale cached index.html references missing hashed chunks.
 */
(function () {
  var RECOVERY_KEY = 'invenio_boot_recovery';
  function alreadyTried() {
    try { return sessionStorage.getItem(RECOVERY_KEY) === '1'; } catch (e) { return false; }
  }
  function markTried() {
    try { sessionStorage.setItem(RECOVERY_KEY, '1'); } catch (e) {}
  }
  function revealFallback() {
    // The static home shell is hidden by `html.invenio-booting` (see
    // index.html) so the landing page is what visitors see first. If boot
    // ultimately fails, reveal that shell instead of an empty black page.
    try { document.documentElement.classList.remove('invenio-booting'); } catch (e) {}
  }
  function recover(reason) {
    if (navigator.onLine === false) return;
    if (window.__invenioBooted || alreadyTried()) return;
    // The home shell is hidden until the app boots; never leave the visitor
    // on a black page while the recovery reload is prepared.
    revealFallback();
    markTried();
    if (window.console && console.warn) console.warn('[invenio] boot recovery:', reason);
    var finished = false;
    function reload() {
      if (finished) return;
      finished = true;
      window.location.reload();
    }
    try {
      var jobs = [];
      if ('serviceWorker' in navigator) {
        jobs.push(navigator.serviceWorker.getRegistrations().then(function (regs) {
          return Promise.all(regs.map(function (r) { return r.unregister(); }));
        }));
      }
      if (window.caches && caches.keys) {
        jobs.push(caches.keys().then(function (keys) {
          return Promise.all(keys.map(function (k) { return caches.delete(k); }));
        }));
      }
      Promise.all(jobs).then(reload, reload);
      setTimeout(reload, 2500);
    } catch (e) {
      reload();
    }
  }

  window.addEventListener('error', function (event) {
    var el = event.target;
    if (!el) return;
    var isScript = el.tagName === 'SCRIPT';
    var isStylesheet = el.tagName === 'LINK' && el.rel === 'stylesheet';
    if (!isScript && !isStylesheet) return;
    var url = el.src || el.href || '';
    if (url && url.indexOf(window.location.origin) !== 0) return;
    recover('failed to load ' + url);
  }, true);

  window.addEventListener('unhandledrejection', function (event) {
    if (navigator.onLine === false) return;
    var reason = event && event.reason;
    var message = '';
    try { message = (reason && reason.message) ? reason.message : String(reason); } catch (e) { message = ''; }
    if (!message) return;
    if (!/dynamically imported module|Outdated Optimize Dep/i.test(message)) return;
    if (message.indexOf(window.location.origin) === -1 && message.indexOf('/node_modules/.vite/') === -1 && message.indexOf('/assets/') === -1) return;
    if (alreadyTried()) return;
    markTried();
    if (window.console && console.warn) console.warn('[invenio] dynamic import recovery:', message);
    var finished = false;
    function reload() {
      if (finished) return;
      finished = true;
      window.location.reload();
    }
    try {
      var jobs = [];
      if ('serviceWorker' in navigator) {
        jobs.push(navigator.serviceWorker.getRegistrations().then(function (regs) {
          return Promise.all(regs.map(function (r) { return r.unregister(); }));
        }));
      }
      if (window.caches && caches.keys) {
        jobs.push(caches.keys().then(function (keys) {
          return Promise.all(keys.map(function (k) { return caches.delete(k); }));
        }));
      }
      Promise.all(jobs).then(reload, reload);
      setTimeout(reload, 2500);
    } catch (e) {
      reload();
    }
  });

  window.addEventListener('load', function () {
    setTimeout(function () {
      if (window.__invenioBooted) return;
      var root = document.getElementById('root');
      if (!root) return;
      revealFallback();
      if (!alreadyTried()) {
        recover('app did not mount');
        return;
      }
      var fallback = document.getElementById('boot-status');
      if (fallback) {
        fallback.innerHTML = 'Unable to load INVENIO. <a href="/" class="underline text-[#E50914]">Reload</a>';
      }
    }, 20000);
  });
})();
