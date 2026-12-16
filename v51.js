/* v51 : sécurité des audios (PWA et APK).
   1) stockage « persistant » demandé au navigateur (évite l'effacement automatique) ;
   2) copie automatique de chaque audio dans le compte en ligne (dossier privé de l'utilisateur) ;
   3) au démarrage : un audio absent du téléphone est récupéré automatiquement depuis la copie en ligne ;
   4) alerte si l'écriture sur le téléphone échoue (espace plein) ;
   5) écran « Sauvegarde des audios » dans le menu. Aucune donnée existante n'est modifiée ni supprimée. */
(function () {
  'use strict';
  if (window.__cn51) return; window.__cn51 = 1;
  var PART = 12 * 1024 * 1024, MAP = 'cn51_bk';
  function say(t) { try { toast(t); } catch (e) {} }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function map() { try { return JSON.parse(lsGet(MAP) || '{}') || {}; } catch (e) { return {}; } }
  function mapSet(id, size) { var m = map(); m[id] = size; lsSet(MAP, JSON.stringify(m)); }
  function esc2(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  /* ---- 1) stockage persistant ---- */
  var PERSIST = null, QUOTA = null;
  function askPersist() {
    try {
      if (navigator.storage && navigator.storage.persist) {
        navigator.storage.persist().then(function (ok) { PERSIST = !!ok; }, function () {});
        if (navigator.storage.persisted) navigator.storage.persisted().then(function (ok) { if (ok) PERSIST = true; }, function () {});
      }
      if (navigator.storage && navigator.storage.estimate) navigator.storage.estimate().then(function (e) { QUOTA = e; }, function () {});
    } catch (e) {}
  }
  askPersist();
  document.addEventListener('click', function f() { askPersist(); document.removeEventListener('click', f, true); }, true);

  /* ---- 4) écriture locale en échec ---- */
  try {
    var put0 = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function () {
      var r = put0.apply(this, arguments);
      try {
        if (this.transaction && this.transaction.db && this.transaction.db.name === 'cn-files') {
          r.addEventListener('error', function () { say('⚠️ Espace insuffisant sur le téléphone : un audio n’a pas pu être gardé. Libérez de la place.'); });
        }
      } catch (e) {}
      return r;
    };
  } catch (e) {}

  /* ---- 2) / 3) copie en ligne et récupération ---- */
  function audios() {
    var o = [];
    try { D.c.forEach(function (c) { if (c.del) return; (c.pages || []).forEach(function (p) { (p.att || []).forEach(function (x) { if (x.k === 'a' && x.st !== 'rec') o.push(x); }); }); }); } catch (e) {}
    return o.sort(function (a, b) { return (b.t || 0) - (a.t || 0); });
  }
  function online() { try { return D && D.s && D.s.access_token && navigator.onLine !== false; } catch (e) { return false; } }
  var url = function (u, id, i) { return SB + '/storage/v1/object/cn-files/' + u + '/aud/' + id + '.p' + i; };

  async function putPart(u, id, i, blob, ct) {
    for (var a = 0; a < 2; a++) {
      var h = Object.assign({}, stH(), { 'Content-Type': a ? 'application/octet-stream' : (ct || 'application/octet-stream'), 'x-upsert': 'true' });
      var r = await fetch(url(u, id, i), { method: 'POST', headers: h, body: blob });
      if (r.ok) return true;
      if (r.status === 401 || r.status === 403) { ERR = 'refus (' + r.status + ')'; return false; }
      ERR = 'erreur ' + r.status;
    }
    return false;
  }
  async function upload(x, b) {
    var u = uidT(), n = Math.max(1, Math.ceil(b.size / PART));
    for (var i = 0; i < n; i++) { if (!(await putPart(u, x.id, i, b.slice(i * PART, (i + 1) * PART), b.type))) return false; }
    mapSet(x.id, b.size); return true;
  }
  async function download(x) {
    var u = uidT(), parts = [];
    for (var i = 0; i < 200; i++) {
      var r = await fetch(SB + '/storage/v1/object/authenticated/cn-files/' + u + '/aud/' + x.id + '.p' + i, { headers: stH() });
      if (!r.ok) { if (i === 0) return null; break; }
      parts.push(await r.blob());
    }
    if (!parts.length) return null;
    return new Blob(parts, { type: x.m || 'audio/webm' });
  }

  var ERR = '', busy = false, LOST = [], LAST = null;
  async function cycle(manual) {
    if (busy) return; if (!online()) { if (manual) say('Connectez-vous à internet pour sauvegarder'); return; }
    busy = true; var up = 0, back = 0, fail = 0; ERR = '';
    try {
      try { await tok(); } catch (e) {}
      var list = audios(), m = map(); LOST = [];
      for (var i = 0; i < list.length; i++) {
        var x = list[i], b = null;
        try { b = await fget(x.id); } catch (e) {}
        if (!b || !b.size) {
          var d = null; try { d = await download(x); } catch (e) {}
          if (d && d.size) { await fput(x.id, d); mapSet(x.id, d.size); back++; }
          else LOST.push(x);
          continue;
        }
        if (m[x.id] === b.size) continue;
        var ok = false; try { ok = await upload(x, b); } catch (e) { ERR = 'réseau'; }
        if (ok) up++; else { fail++; if (ERR === 'réseau') break; }
      }
      LAST = { t: Date.now(), up: up, back: back, fail: fail };
      if (back) say('✅ ' + back + ' audio(s) récupéré(s) depuis votre sauvegarde en ligne');
      else if (manual) say(fail ? 'Sauvegarde incomplète (' + ERR + ')' : (up ? '✅ ' + up + ' audio(s) sauvegardé(s)' : '✅ Tous vos audios sont déjà sauvegardés'));
      try { if (back && typeof atts === 'function' && pg) atts(); if (back && typeof clas === 'function') clas(); } catch (e) {}
    } catch (e) { if (manual) say('Sauvegarde impossible pour le moment'); }
    busy = false;
  }
  setTimeout(function () { cycle(false); }, 9000);
  setInterval(function () { cycle(false); }, 4 * 60 * 1000);
  window.addEventListener('online', function () { setTimeout(function () { cycle(false); }, 2000); });
  /* juste après la fin d'un enregistrement */
  var wasRec = false;
  setInterval(function () {
    try {
      var r = typeof mr !== 'undefined' && mr && (mr.state === 'recording' || mr.state === 'paused');
      if (wasRec && !r) setTimeout(function () { cycle(false); }, 4000);
      wasRec = !!r;
    } catch (e) {}
  }, 1000);

  /* ---- 5) écran dans le menu ---- */
  try {
    var st = document.createElement('style');
    st.textContent = '#cn51{position:fixed;inset:0;z-index:210;background:#0008;display:flex;align-items:flex-end;justify-content:center}' +
      '#cn51 .bx{width:100%;max-width:520px;max-height:88vh;overflow:auto;background:var(--card,#fff);color:var(--ink,#12142b);border-radius:22px 22px 0 0;padding:18px 16px calc(18px + env(safe-area-inset-bottom,0px));box-shadow:0 -10px 40px #0006;font-family:system-ui,sans-serif}' +
      '#cn51 h3{margin:0 0 10px;font:800 18px/1.2 system-ui}#cn51 p{margin:6px 0;font:500 14px/1.35 system-ui}' +
      '#cn51 .k{display:flex;justify-content:space-between;gap:10px;padding:9px 0;border-bottom:1px solid var(--line,#0002);font:600 15px/1.2 system-ui}' +
      '#cn51 button{display:block;width:100%;border:0;border-radius:14px;padding:14px;margin:10px 0 0;font:800 16px/1 system-ui;background:var(--acc,#4f46e5);color:#fff;cursor:pointer}' +
      '#cn51 button.g{background:transparent;color:inherit;border:2px solid var(--line,#0003)}';
    document.head.appendChild(st);
  } catch (e) {}
  async function panel() {
    var o = document.getElementById('cn51'); if (o) o.remove();
    o = document.createElement('div'); o.id = 'cn51';
    document.body.appendChild(o);
    o.addEventListener('click', function (e) { if (e.target === o) o.remove(); });
    var draw = async function () {
      var list = audios(), m = map(), saved = 0, miss = 0;
      for (var i = 0; i < list.length; i++) {
        var b = null; try { b = await fget(list[i].id); } catch (e) {}
        if (!b || !b.size) miss++; else if (m[list[i].id] === b.size) saved++;
      }
      var free = QUOTA && QUOTA.quota ? Math.max(0, Math.round((QUOTA.quota - QUOTA.usage) / 1048576)) + ' Mo' : '—';
      o.innerHTML = '<div class="bx"><h3>🛡 Sauvegarde des audios</h3>' +
        '<div class="k"><span>Audios sur ce téléphone</span><b>' + (list.length - miss) + ' / ' + list.length + '</b></div>' +
        '<div class="k"><span>Copiés en ligne</span><b>' + saved + ' / ' + (list.length - miss) + '</b></div>' +
        (miss ? '<div class="k"><span>⚠️ Absents du téléphone</span><b>' + miss + '</b></div>' : '') +
        '<div class="k"><span>Stockage protégé</span><b>' + (PERSIST === null ? '…' : PERSIST ? 'oui' : 'non') + '</b></div>' +
        '<div class="k"><span>Espace libre</span><b>' + free + '</b></div>' +
        '<p>' + (D && D.s ? 'Chaque audio est copié automatiquement dans votre compte (privé). S’il disparaît du téléphone, il est récupéré tout seul à l’ouverture.' : 'Connectez-vous : la copie en ligne n’est possible qu’avec un compte.') + '</p>' +
        (ERR ? '<p>Dernier problème : ' + esc2(ERR) + '</p>' : '') +
        '<button type="button" id="cn51s">☁️ Sauvegarder / récupérer maintenant</button><button type="button" class="g" id="cn51x">Fermer</button></div>';
      document.getElementById('cn51x').onclick = function () { o.remove(); };
      document.getElementById('cn51s').onclick = async function () { this.textContent = 'En cours…'; await cycle(true); draw(); };
    };
    draw();
  }
  window.cn51Panel = panel;
  var menu0 = window.menu;
  if (typeof menu0 === 'function') window.menu = function () {
    var r = menu0.apply(this, arguments);
    try {
      var b = document.querySelector('button[onclick="th()"]');
      if (b && !document.getElementById('cn51m')) {
        var q = document.createElement('button'); q.id = 'cn51m'; q.textContent = '🛡 Sauvegarde des audios'; q.onclick = panel; b.before(q);
      }
    } catch (e) {}
    return r;
  };
})();
