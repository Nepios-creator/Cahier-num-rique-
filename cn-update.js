/* Cahier numérique : mise à jour automatique de l'application Android (sans réinstaller).
   La nouvelle version est téléchargée en arrière-plan, puis appliquée à la prochaine ouverture.
   Les notes et les audios restent sur le téléphone. Ne fait rien dans un navigateur. */
(function () {
  'use strict';
  var C = window.Capacitor;
  if (!C || typeof C.isNativePlatform !== 'function' || !C.isNativePlatform()) return;
  var plug = function (n) { try { return (C.Plugins && C.Plugins[n]) || (C.registerPlugin ? C.registerPlugin(n) : null); } catch (e) { return null; } };
  var U = plug('CapacitorUpdater'), H = plug('CapacitorHttp');
  var SRC = 'https://www.answerhouse.net/api/cahier-maj';
  var V = Number('__CN_WEB__') || 0; // remplacé à la compilation
  var get = function () { try { return JSON.parse(localStorage.getItem('cn-ota')); } catch (e) { return null; } };
  if (!U || !V) return;

  /* Confirme que la version en cours démarre bien ; sinon le plugin revient à la précédente. */
  if (typeof window.home === 'function') U.notifyAppReady().catch(function () {});

  /* Version déjà téléchargée : appliquée au démarrage, avant toute saisie ou enregistrement. */
  var p = get();
  if (p) {
    localStorage.removeItem('cn-ota');
    if (p.v > V) {
      localStorage.setItem('cn-ota-try', String(p.v)); // une version qui échoue n'est pas retentée en boucle
      U.set({ id: p.id }).catch(function () {});
      return;
    }
  }

  var busy = false;
  async function check() {
    if (busy || get() || !H || !navigator.onLine) return;
    busy = true;
    try {
      var r = await H.get({ url: SRC + '?t=' + Date.now() });
      var j = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
      if (j && j.v > V && String(j.v) !== localStorage.getItem('cn-ota-try')) {
        var b = await U.download({ url: j.file, version: String(j.v), checksum: j.checksum });
        localStorage.setItem('cn-ota', JSON.stringify({ id: b.id, v: j.v }));
      }
    } catch (e) {} // pas de réseau : nouvel essai plus tard
    busy = false;
  }
  setTimeout(check, 4000);
  window.addEventListener('online', check);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
})();
