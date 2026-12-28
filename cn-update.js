/* Cahier numérique : mise à jour automatique de l'application Android (sans réinstaller).
   La nouvelle version est téléchargée en arrière-plan puis proposée, après « Ouvrir mon cahier », par une fenêtre datée.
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

  /* NOUVEAUTÉS affichées après la mise à jour : remplacer ces lignes à chaque nouvelle version. */
  var NEWS = [
    'Les mises à jour s’annoncent maintenant par une fenêtre avec leur date, après « Ouvrir mon cahier ».',
    'Un seul bouton « Mettre à jour », sans réinstaller l’application.',
    'Vos notes et vos audios restent sur votre téléphone.'
  ];

  /* Confirme que la version en cours démarre bien ; sinon le plugin revient à la précédente. */
  if (typeof window.home === 'function') U.notifyAppReady().catch(function () {});

  var LS = window.localStorage;
  if (get() && get().v <= V) LS.removeItem('cn-ota');
  var later = false, busy = false;

  var $ = function (id) { return document.getElementById(id); };
  var day = function (v) { return new Date(v * 1000).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }); };
  function recording() { try { return typeof mr !== 'undefined' && !!mr && (mr.state === 'recording' || mr.state === 'paused'); } catch (e) { return false; } }
  function free() { return !$('sp') && !$('cn-wa') && !$('v22o') && !$('ak') && !$('v6t') && !document.hidden && !recording(); }

  /* Fenêtre du bas, présentée comme celle de WhatsApp. */
  function sheet(title, date, body, ok, onOk, other) {
    var o = document.createElement('div'); o.id = 'cn-wa';
    o.style.cssText = 'position:fixed;top:0;right:0;bottom:0;left:0;z-index:90;background:#000a;display:flex;align-items:flex-end;justify-content:center';
    var c = document.createElement('div');
    c.style.cssText = 'width:100%;max-width:560px;max-height:90%;overflow:auto;box-sizing:border-box;padding:22px 20px 18px;border-radius:26px 26px 0 0;background:var(--bg,#fff);color:var(--ink,#111b21);text-align:center;font:500 15px/1.5 system-ui';
    c.innerHTML = '<img src="icon-192.png" alt="" style="width:64px;height:64px;border-radius:16px">' +
      '<div style="font:700 21px/1.3 system-ui;margin-top:12px">' + title + '</div>' +
      '<div style="opacity:.6;font-size:13px;margin:4px 0 14px">' + date + '</div>' + body +
      '<button id="cn-ok" style="display:block;width:100%;margin-top:18px;padding:14px;border:0;border-radius:30px;background:#00a884;color:#fff;font:700 16px system-ui">' + ok + '</button>' +
      (other ? '<button id="cn-no" style="display:block;width:100%;margin-top:6px;padding:12px;border:0;background:none;color:#00a884;font:700 15px system-ui">' + other + '</button>' : '');
    o.appendChild(c); document.body.appendChild(o);
    $('cn-ok').onclick = function () { o.remove(); if (onOk) onOk(); };
    if (other) $('cn-no').onclick = function () { o.remove(); later = true; };
  }

  function apply() {
    var p = get();
    if (!p) return;
    LS.setItem('cn-ota-try', String(p.v)); // une version qui échoue n'est pas reproposée en boucle
    LS.setItem('cn-ota-go', '1');
    LS.removeItem('cn-ota');
    U.set({ id: p.id }).catch(function () {
      LS.removeItem('cn-ota-try'); LS.removeItem('cn-ota-go'); // elle sera retéléchargée
      later = true;
      if (window.toast) window.toast('Mise à jour impossible pour le moment');
    });
  }

  function show() {
    if (!free()) return;
    if (LS.getItem('cn-ota-try') === String(V) && LS.getItem('cn-ota-vu') !== String(V)) {
      LS.setItem('cn-ota-vu', String(V));
      sheet('Nouveautés', 'Mise à jour du ' + day(V),
        '<ul style="text-align:left;margin:0;padding-left:20px">' + NEWS.map(function (n) { return '<li style="margin:8px 0">' + n + '</li>'; }).join('') + '</ul>', 'OK');
      return;
    }
    var p = get();
    if (p && !later) sheet('Mise à jour disponible', day(p.v),
      '<div>Une nouvelle version du Cahier numérique est prête. Mettez à jour pour profiter des dernières nouveautés.</div>', 'Mettre à jour', apply, 'Plus tard');
  }

  async function check() {
    if (busy || !H || !navigator.onLine) return;
    busy = true;
    try {
      var r = await H.get({ url: SRC + '?t=' + Date.now() });
      var j = typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
      var p = get();
      if (j && j.v > (p ? p.v : V) && String(j.v) !== LS.getItem('cn-ota-try')) {
        var b = await U.download({ url: j.file, version: String(j.v), checksum: j.checksum });
        LS.setItem('cn-ota', JSON.stringify({ id: b.id, v: j.v }));
      }
    } catch (e) {} // pas de réseau : nouvel essai plus tard
    busy = false;
  }

  /* Juste après une mise à jour demandée par l'utilisateur : on revient directement dans le cahier. */
  if (LS.getItem('cn-ota-go')) {
    LS.removeItem('cn-ota-go');
    setTimeout(function () { if ($('sp') && window.hideSp) window.hideSp(); }, 600);
  }
  setInterval(show, 1200);
  setTimeout(check, 4000);
  window.addEventListener('online', check);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
})();
