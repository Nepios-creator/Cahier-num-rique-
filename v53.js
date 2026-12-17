/* v53 : lecture à voix haute sans dépendre de la page web (APK). Tous les morceaux restants sont confiés d'un coup
   à la file d'attente native Android (service au premier plan) : écran éteint, la page web peut être endormie,
   la lecture continue jusqu'au bout. La page ne fait que suivre la progression. Sans effet dans le navigateur / PWA. */
(function () {
  'use strict';
  var C = window.Capacitor;
  if (!C || typeof C.isNativePlatform !== 'function' || !C.isNativePlatform()) return;
  if (window.__cn53) return; window.__cn53 = 1;
  if (typeof window.v9run !== 'function' || typeof V9 === 'undefined') return;
  window.v9run = function () {
    var id = V9.id;
    return new Promise(function (res) { setTimeout(res, 80); }).then(function () {
      if (id !== V9.id || V9.st !== 1) return;
      var S = window.speechSynthesis, q = V9.q, n = q.length, from = V9.i;
      if (!S) return;
      function finish() {
        if (id !== V9.id || V9.st !== 1) return;
        V9.st = 0; V9.i = 0;
        try { ui('🔊'); } catch (e) {}
        try { v9hold(0); } catch (e) {}
      }
      if (from >= n) return finish();
      for (var k = from; k < n; k++) {
        (function (k) {
          var u = new SpeechSynthesisUtterance(String(q[k]));
          u.lang = 'fr-FR'; u.rate = 0.95;
          function next() {
            if (id !== V9.id || V9.st !== 1) return;
            V9.i = k + 1;
            if (k === n - 1) finish();
          }
          u.onend = next; u.onerror = next;
          try { S.speak(u); } catch (e) { next(); }
        })(k);
      }
    });
  };
})();
