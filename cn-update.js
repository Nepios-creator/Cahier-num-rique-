/* Cahier numérique : mise à jour automatique de l'application Android (sans réinstaller).
   La nouvelle version est téléchargée en arrière-plan, puis appliquée à la prochaine ouverture.
   Les notes et les audios restent sur le téléphone. Ne fait rien dans un navigateur. */
(function () {
  'use strict';
  var C = window.Capacitor;
  if (!C || typeof C.isNativePlatform !== 'function' || !C.isNativePlatform()) return;
  var plug = function (n) { try { return (C.Plugins && C.Plugins[n]) || (C.registerPlugin ? C.registerPlugin(n) : null); } catch (e) { return null; } };
  var U = plug('CapacitorUpdater'), H = plug('CapacitorHttp');
  if (!U) return;
  var SRC = 'https://www.answerhouse.net/api/cahier-maj';
  var V = Number('__CN_WEB__') || 0; // remplacé à la compilation
  if (!V) return;
  var get = function () { try { return JSON.parse(localStorage.getItem('cn-ota')); } catch (e) { return null; } };

  /* Confirme que la version en cours démarre bien ; sinon le plugin revient à la précédente. */
  if (typeof window.home === 'function') U.notifyAppReady().catch(function () {});

  /* Version déjà téléchargée : on l'applique maintenant, au démarrage, avant toute saisie ou enregistrement. */
  var p = get();
  if (p) {
    localStorage.removeItem('cn-ota');
    if (p.v > V) {
      localStorage.setItem('cn-ota-try', String(p.v));
      U.set({ id: p.id }).catch(function () {});
      return;
    }
  }

  /* TEST de la mise à jour automatique : visible dans l'application seulement. À retirer après vérification. */
  var t = document.createElement('button');
  t.textContent = '✅ Mise à jour automatique reçue (test 1) ✕';
  t.style.cssText = 'position:fixed;left:12px;right:12px;bottom:16px;z-index:2147483647;padding:14px;border:0;border-radius:14px;background:#15803d;color:#fff;font:700 15px system-ui';
  t.onclick = function () { t.remove(); };
  document.body.appendChild(t);

  var busy = false;
  async function check() {
    if (busy || !H || !navigator.onLine) return;
    busy = true;
    try {
      var r = await H.get({ url: SRC + '?t=' + Date.now() });
      var j = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
      var q = get();
      if (j && j.v > V && String(j.v) !== localStorage.getItem('cn-ota-try') && !(q && q.v === j.v)) {
        var b = await U.download({ url: j.file, version: String(j.v) });
        localStorage.setItem('cn-ota', JSON.stringify({ id: b.id, v: j.v }));
        if (typeof toast === 'function') toast('Mise à jour prête : elle s’installera à la prochaine ouverture');
      }
    } catch (e) { /* hors ligne ou réseau faible : on réessaiera */ }
    busy = false;
  }
  setTimeout(check, 8000);
  window.addEventListener('online', check);
})();
