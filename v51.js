/* v51 : sécurité des audios, 100 % sur le téléphone (rien n'est envoyé sur le serveur).
   1) stockage « persistant » demandé au navigateur (évite l'effacement automatique) ;
   2) seconde copie interne de chaque audio (espace privé de l'appli, autre que la base habituelle) ;
   3) à l'ouverture : un audio absent de la base est remis en place depuis la seconde copie ;
   4) alerte si l'écriture échoue (espace plein) ;
   5) écran « Mes audios » (menu) : état de la protection, enregistrement des audios en fichiers par l'utilisateur,
      restauration d'un audio depuis un fichier. Aucune donnée n'est modifiée ni envoyée sans action de l'utilisateur. */
(function () {
  'use strict';
  if (window.__cn51) return; window.__cn51 = 1;
  var MAP = 'cn51_mir';
  function say(t) { try { toast(t); } catch (e) {} }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function map() { try { return JSON.parse(lsGet(MAP) || '{}') || {}; } catch (e) { return {}; } }
  function mapSet(id, size) { var m = map(); if (size == null) delete m[id]; else m[id] = size; lsSet(MAP, JSON.stringify(m)); }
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

  /* ---- 2) / 3) seconde copie interne ---- */
  var MIR = null;                                           /* null = inconnu, true/false après essai */
  async function dir() { var r = await navigator.storage.getDirectory(); return r.getDirectoryHandle('audios', { create: true }); }
  async function mWrite(id, b) {
    var d = await dir(), fh = await d.getFileHandle(id, { create: true }), w = await fh.createWritable();
    await w.write(b); await w.close();
    var back = await (await fh.getFile()).size; if (back !== b.size) throw new Error('taille');
  }
  async function mRead(id, type) {
    var d = await dir(), fh = await d.getFileHandle(id), f = await fh.getFile();
    return f.size ? new Blob([f], { type: type || 'audio/webm' }) : null;
  }
  async function mDel(id) { try { var d = await dir(); await d.removeEntry(id); } catch (e) {} mapSet(id, null); }
  try {
    var fd0 = window.fdel;
    if (typeof fd0 === 'function') window.fdel = async function (id) { try { await mDel(id); } catch (e) {} return fd0.apply(this, arguments); };
  } catch (e) {}

  function audios() {
    var o = [];
    try { D.c.forEach(function (c) { if (c.del) return; (c.pages || []).forEach(function (p) { (p.att || []).forEach(function (x) { if (x.k === 'a' && x.st !== 'rec') o.push({ x: x, c: c, p: p }); }); }); }); } catch (e) {}
    return o.sort(function (a, b) { return (b.x.t || 0) - (a.x.t || 0); });
  }
  var busy = false, LOST = [];
  async function cycle() {
    if (busy) return; busy = true;
    try {
      var list = audios(), m = map(), back = 0; LOST = [];
      for (var i = 0; i < list.length; i++) {
        var x = list[i].x, b = null;
        try { b = await fget(x.id); } catch (e) {}
        if (!b || !b.size) {
          var r = null; try { r = await mRead(x.id, x.m); } catch (e) {}
          if (r && r.size) { await fput(x.id, r); back++; } else LOST.push(list[i]);
          continue;
        }
        if (MIR === false) continue;
        if (m[x.id] !== b.size) {
          try { await mWrite(x.id, b); mapSet(x.id, b.size); MIR = true; }
          catch (e) { if (MIR === null) { MIR = false; break; } }
        }
      }
      if (back) {
        say('✅ ' + back + ' audio(s) remis en place automatiquement');
        try { if (typeof atts === 'function' && pg) atts(); if (typeof clas === 'function') clas(); } catch (e) {}
      }
    } catch (e) {}
    busy = false;
  }
  setTimeout(cycle, 4000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) setTimeout(cycle, 1500); });
  setInterval(cycle, 3 * 60 * 1000);
  var wasRec = false;
  setInterval(function () {
    try {
      var r = typeof mr !== 'undefined' && mr && (mr.state === 'recording' || mr.state === 'paused');
      if (wasRec && !r) setTimeout(cycle, 3000);
      wasRec = !!r;
    } catch (e) {}
  }, 1000);

  /* ---- 5) écran « Mes audios » ---- */
  try {
    var st = document.createElement('style');
    st.textContent = '#cn51{position:fixed;inset:0;z-index:210;background:#0008;display:flex;align-items:flex-end;justify-content:center}' +
      '#cn51 .bx{width:100%;max-width:520px;max-height:90vh;overflow:auto;background:var(--card,#fff);color:var(--ink,#12142b);border-radius:22px 22px 0 0;padding:18px 16px calc(18px + env(safe-area-inset-bottom,0px));box-shadow:0 -10px 40px #0006;font-family:system-ui,sans-serif}' +
      '#cn51 h3{margin:0 0 10px;font:800 18px/1.2 system-ui}#cn51 p{margin:6px 0;font:500 14px/1.35 system-ui;opacity:.85}' +
      '#cn51 .k{display:flex;justify-content:space-between;gap:10px;padding:9px 0;border-bottom:1px solid var(--line,#0002);font:600 15px/1.2 system-ui}' +
      '#cn51 .r{display:flex;align-items:center;gap:8px;padding:9px 0;border-bottom:1px solid var(--line,#0002);font:600 14px/1.25 system-ui}' +
      '#cn51 .r span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis}#cn51 .r small{display:block;font-weight:500;opacity:.65}' +
      '#cn51 button,#cn51 label.b{display:block;width:100%;box-sizing:border-box;text-align:center;border:0;border-radius:14px;padding:14px;margin:10px 0 0;font:800 16px/1 system-ui;background:var(--acc,#4f46e5);color:#fff;cursor:pointer}' +
      '#cn51 .r button,#cn51 .r label.b{width:auto;margin:0;padding:9px 12px;font-size:14px;border-radius:12px;flex:none}' +
      '#cn51 button.g{background:transparent;color:inherit;border:2px solid var(--line,#0003)}#cn51 input[type=file]{display:none}';
    document.head.appendChild(st);
  } catch (e) {}
  function ext(m) { return /mp4|aac|m4a/.test(m || '') ? 'm4a' : /ogg/.test(m || '') ? 'ogg' : /wav/.test(m || '') ? 'wav' : 'webm'; }
  function fname(x) { return (String(x.n || 'Audio').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Audio') + ' ' + new Date(x.t || Date.now()).toISOString().slice(0, 10) + '.' + ext(x.m); }
  async function save(x) {
    var b = await fget(x.id); if (!b || !b.size) return say('Cet audio est absent du téléphone');
    var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = fname(x);
    document.body.appendChild(a); a.click();
    setTimeout(function () { try { a.remove(); URL.revokeObjectURL(a.href); } catch (e) {} }, 60000);
  }
  async function panel() {
    var o = document.getElementById('cn51'); if (o) o.remove();
    o = document.createElement('div'); o.id = 'cn51'; document.body.appendChild(o);
    o.addEventListener('click', function (e) { if (e.target === o) o.remove(); });
    var draw = async function () {
      var list = audios(), have = {}, miss = 0, mir = map(), copies = 0;
      for (var i = 0; i < list.length; i++) {
        var b = null; try { b = await fget(list[i].x.id); } catch (e) {}
        if (b && b.size) { have[list[i].x.id] = b.size; if (mir[list[i].x.id] === b.size) copies++; } else miss++;
      }
      var ver = ''; try { var ai = await window.Capacitor.Plugins.App.getInfo(); ver = 'APK ' + ai.version + ' (build ' + ai.build + ')'; } catch (e) { ver = 'navigateur (PWA)'; }
      var free = QUOTA && QUOTA.quota ? Math.max(0, Math.round((QUOTA.quota - QUOTA.usage) / 1048576)) + ' Mo' : '—';
      var h = '<div class="bx"><h3>🛡 Mes audios</h3>' +
        '<div class="k"><span>Audios sur ce téléphone</span><b>' + (list.length - miss) + ' / ' + list.length + '</b></div>' +
        '<div class="k"><span>Avec copie de sécurité interne</span><b>' + (MIR === false ? 'indisponible' : copies + ' / ' + (list.length - miss)) + '</b></div>' +
        '<div class="k"><span>Stockage protégé</span><b>' + (PERSIST === null ? '…' : PERSIST ? 'oui' : 'non') + '</b></div>' +
        '<div class="k"><span>Espace libre</span><b>' + free + '</b></div>' +
        '<p>Version : ' + ver + '</p>' +
        '<p>Vos audios restent sur ce téléphone : rien n’est envoyé sur internet. Pour les mettre à l’abri (changement de téléphone, désinstallation), enregistrez-les vous-même en fichiers avec ⬇.</p>';
      list.forEach(function (it) {
        var x = it.x, ok = !!have[x.id];
        h += '<div class="r"><span>🎙 ' + esc2(x.n || 'Audio') + '<small>' + esc2(it.c.cours || '') + (x.d ? ' · ' + Math.ceil(x.d / 60) + ' min' : '') + (ok ? '' : ' · ⚠️ absent du téléphone') + '</small></span>' +
          (ok ? '<button type="button" data-s="' + esc2(x.id) + '">⬇</button>' : '<label class="b">Restaurer<input type="file" accept="audio/*,video/webm" data-r="' + esc2(x.id) + '"></label>') + '</div>';
      });
      if (list.length - miss > 1) h += '<button type="button" id="cn51a">⬇ Tout enregistrer en fichiers</button>';
      h += '<button type="button" class="g" id="cn51x">Fermer</button></div>';
      o.innerHTML = h;
      o.querySelector('#cn51x').onclick = function () { o.remove(); };
      var all = o.querySelector('#cn51a');
      if (all) all.onclick = function () { list.forEach(function (it, i) { if (have[it.x.id]) setTimeout(function () { save(it.x); }, i * 1800); }); };
      o.querySelectorAll('button[data-s]').forEach(function (bt) { bt.onclick = function () { var it = list.filter(function (z) { return z.x.id === bt.dataset.s; })[0]; if (it) save(it.x); }; });
      o.querySelectorAll('input[data-r]').forEach(function (inp) {
        inp.onchange = async function () {
          var f = inp.files && inp.files[0]; if (!f) return;
          try { await fput(inp.dataset.r, new Blob([f], { type: f.type || 'audio/webm' })); say('✅ Audio restauré'); setTimeout(cycle, 500); } catch (e) { say('Restauration impossible'); }
          try { if (typeof atts === 'function' && pg) atts(); if (typeof clas === 'function') clas(); } catch (e) {}
          draw();
        };
      });
    };
    await cycle();
    draw();
  }
  window.cn51Panel = panel;
  var menu0 = window.menu;
  if (typeof menu0 === 'function') window.menu = function () {
    var r = menu0.apply(this, arguments);
    try {
      var b = document.querySelector('button[onclick="th()"]');
      if (b && !document.getElementById('cn51m')) {
        var q = document.createElement('button'); q.id = 'cn51m'; q.textContent = '🛡 Mes audios'; q.onclick = panel; b.before(q);
      }
    } catch (e) {}
    return r;
  };
})();
