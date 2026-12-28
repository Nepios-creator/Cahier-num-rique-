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
  var msg = function (e) { return String((e && (e.message || e.errorMessage)) || e).slice(0, 160); };

  /* Panneau de contrôle provisoire : montre chaque étape. À retirer après vérification. */
  var box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:10px;right:10px;bottom:12px;z-index:2147483647;padding:12px;border-radius:14px;background:#0b1f3c;color:#fff;font:600 13px/1.5 system-ui;box-shadow:0 6px 24px #0008';
  var line = document.createElement('div'), go = document.createElement('button'), x = document.createElement('button');
  var css = 'margin:8px 8px 0 0;padding:9px 14px;border:0;border-radius:10px;font:700 13px system-ui;';
  go.style.cssText = css + 'background:#16a34a;color:#fff;display:none';
  x.style.cssText = css + 'background:#334155;color:#fff';
  x.textContent = 'Fermer';
  x.onclick = function () { box.remove(); };
  box.appendChild(line); box.appendChild(go); box.appendChild(x);
  document.body.appendChild(box);
  var label = V ? new Date(V * 1000).toLocaleString('fr-FR') : 'inconnue';
  var say = function (m) { line.textContent = '✨ Mise à jour reçue sans réinstaller · Version ' + label + ' — ' + m; };
  say('démarrage');

  if (!U) { say('ERREUR : module de mise à jour absent'); return; }
  if (!V) { say('ERREUR : numéro de version absent'); return; }

  /* Confirme que la version en cours démarre bien ; sinon le plugin revient à la précédente. */
  if (typeof window.home === 'function') U.notifyAppReady().catch(function (e) { say('ERREUR (démarrage) : ' + msg(e)); });

  function apply() {
    var p = get();
    if (!p) return;
    localStorage.removeItem('cn-ota');
    localStorage.setItem('cn-ota-try', String(p.v));
    say('installation…');
    U.set({ id: p.id }).catch(function (e) { say('ERREUR (installation) : ' + msg(e)); });
  }
  function ready() {
    say('nouvelle version prête');
    go.textContent = 'Mettre à jour maintenant';
    go.style.display = 'inline-block';
    go.onclick = apply;
    if (!box.parentNode) document.body.appendChild(box);
  }

  /* Version déjà téléchargée : appliquée au démarrage, avant toute saisie ou enregistrement. */
  var p = get();
  if (p) {
    if (p.v > V) { apply(); return; }
    localStorage.removeItem('cn-ota');
  }

  var busy = false;
  async function check() {
    if (busy) return;
    if (get()) { ready(); return; }
    if (!H) { say('ERREUR : module réseau absent'); return; }
    if (!navigator.onLine) { say('pas de connexion internet'); return; }
    busy = true;
    var step = 'recherche';
    try {
      say('recherche d’une mise à jour…');
      var r = await H.get({ url: SRC + '?t=' + Date.now() });
      if (r.status && r.status >= 400) throw new Error('serveur ' + r.status);
      var j = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
      if (!j || !j.v) throw new Error('réponse illisible');
      if (j.v <= V) say('à jour ✅');
      else if (String(j.v) === localStorage.getItem('cn-ota-try')) say('ERREUR : la dernière mise à jour n’a pas démarré');
      else {
        step = 'téléchargement';
        say('téléchargement…');
        var b = await U.download({ url: j.file, version: String(j.v), checksum: j.checksum });
        localStorage.setItem('cn-ota', JSON.stringify({ id: b.id, v: j.v }));
        ready();
      }
    } catch (e) { say('ERREUR (' + step + ') : ' + msg(e)); }
    busy = false;
  }
  setTimeout(check, 4000);
  window.addEventListener('online', check);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
})();
