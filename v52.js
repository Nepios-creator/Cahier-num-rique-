/* v52 : enregistrement audio NATIF (APK). L'enregistrement est fait par Android dans un service au premier plan,
   indépendant de la page web : il continue écran éteint, application quittée ou autre application ouverte.
   Barre de commande dans la page (sans rien recouvrir), + boutons dans la notification. Sans effet dans le navigateur / PWA. */
(function () {
  'use strict';
  var C = window.Capacitor;
  if (!C || typeof C.isNativePlatform !== 'function' || !C.isNativePlatform()) return;
  if (window.__cn52) return; window.__cn52 = 1;
  function NR() { return C.Plugins && C.Plugins.NativeRec; }
  function say(t) { try { toast(t); } catch (e) {} }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmt(ms) { var s = Math.floor(Math.max(0, ms) / 1000), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return h ? h + ':' + pad(m) + ':' + pad(x) : pad(m) + ':' + pad(x); }
  function u8(b64) { var bin = atob(b64), n = bin.length, a = new Uint8Array(n); for (var i = 0; i < n; i++) a[i] = bin.charCodeAt(i); return a; }
  function findAtt(id) {
    var r = null;
    try { D.c.forEach(function (c) { (c.pages || []).forEach(function (p) { (p.att || []).forEach(function (x) { if (x.id === id) r = { x: x, p: p, c: c }; }); }); }); } catch (e) {}
    return r;
  }

  try {
    var st = document.createElement('style');
    st.textContent = '#cn49,#v11t0,#cn29p{display:none!important}' +
      '#cn52{flex:none;margin:6px 0;padding:8px 10px;border-radius:16px;background:#111827;color:#fff;box-shadow:0 4px 14px #0004;font-family:system-ui,sans-serif;position:relative;z-index:1}' +
      '#cn52 .r{display:flex;align-items:center;gap:8px}' +
      '#cn52 .d{width:11px;height:11px;border-radius:50%;background:#ef4444;animation:cn52b 1s infinite;flex:none}' +
      '#cn52.p .d{background:#94a3b8;animation:none}' +
      '#cn52 .t{font:800 20px/1 system-ui;font-variant-numeric:tabular-nums;min-width:62px}' +
      '#cn52 .n{flex:1;min-width:0;font:600 12px/1.2 system-ui;opacity:.7;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '#cn52 button{border:0;border-radius:12px;padding:10px 12px;font:800 14px/1 system-ui;color:#fff;background:#334155;cursor:pointer;flex:none}' +
      '#cn52 .bs{background:#dc2626}#cn52 .h{display:block;margin:8px 0 0;width:100%;background:transparent;border:1px solid #ffffff40;font-weight:600;font-size:12px}' +
      '@keyframes cn52b{0%,100%{opacity:1}50%{opacity:.25}}';
    document.head.appendChild(st);
  } catch (e) {}

  var X = null, PG = null, F = null, bar = null, tt = null, nm = null, bp = null, hb = null;
  var base = 0, at = 0, running = false, importing = false, fails = 0, tick = 0, poll = 0;

  function mkBar() {
    if (bar) return;
    bar = document.createElement('div'); bar.id = 'cn52'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Enregistrement audio');
    bar.innerHTML = '<div class="r"><span class="d"></span><span class="t">00:00</span><span class="n"></span><button type="button" class="bp">⏸ Pause</button><button type="button" class="bs">⏹ Terminer</button></div>';
    tt = bar.querySelector('.t'); nm = bar.querySelector('.n'); bp = bar.querySelector('.bp');
    bp.onclick = toggle; bar.querySelector('.bs').onclick = stopRec;
    try {
      var A = C.Plugins && C.Plugins.Alarms;
      if (A && A.status) Promise.resolve(A.status()).then(function (s) {
        if (s && s.battery === false && bar && !hb) {
          hb = document.createElement('button'); hb.type = 'button'; hb.className = 'h'; hb.textContent = '🔋 Autoriser l’arrière-plan (recommandé)';
          hb.onclick = function () { try { A.batteryExempt(); } catch (e) {} hb.remove(); hb = null; };
          bar.appendChild(hb);
        }
      }, function () {});
    } catch (e) {}
  }
  function place() {
    if (!bar) return;
    try {
      var ed = document.querySelector('.ed');
      if (ed) {
        var eh = ed.querySelector('.eh'), ref = eh ? eh.nextSibling : ed.firstChild;
        if (bar.parentNode !== ed || (eh && bar.previousSibling !== eh)) ed.insertBefore(bar, ref);
      } else {
        var app = document.getElementById('app');
        if (app && app.parentNode && (bar.parentNode !== app.parentNode || bar.nextSibling !== app)) app.parentNode.insertBefore(bar, app);
      }
    } catch (e) {}
  }
  function shown() { return base + (running ? Date.now() - at : 0); }
  function paint() {
    if (!bar) return;
    place();
    var p = F && F.state === 'paused';
    bar.className = p ? 'p' : '';
    tt.textContent = fmt(shown());
    bp.textContent = p ? '▶ Reprendre' : '⏸ Pause';
    nm.textContent = X ? (X.n || '') : '';
    try { var r = document.getElementById('rc'); if (r) r.textContent = (p ? '⏸ ' : '⏺ ') + fmt(shown()) + ' · Stop'; } catch (e) {}
  }
  function apply(s) {
    base = s.ms || 0; at = Date.now(); running = s.state === 'recording';
    if (F) F.state = s.state === 'paused' ? 'paused' : 'recording';
    paint();
  }
  function mk() {
    F = { state: 'recording', mimeType: 'audio/aac', start: function () {}, pause: function () { toggle(); }, resume: function () { toggle(); }, stop: function () { stopRec(); }, requestData: function () {} };
    try { mr = F; } catch (e) {}
    mkBar(); document.body.appendChild(bar); paint();
    if (!tick) tick = setInterval(paint, 250);
    if (!poll) poll = setInterval(nsync, 1500);
  }
  function endUI() {
    if (F) F.state = 'inactive';
    F = null; X = null; PG = null; running = false;
    if (tick) { clearInterval(tick); tick = 0; }
    if (poll) { clearInterval(poll); poll = 0; }
    if (bar) { try { bar.remove(); } catch (e) {} } bar = tt = nm = bp = hb = null;
    try { var r = document.getElementById('rc'); if (r) r.textContent = '🎙'; } catch (e) {}
  }

  async function toggle() {
    var n = NR(); if (!n || !F) return;
    try { apply(F.state === 'paused' ? await n.resume() : await n.pause()); } catch (e) { say('Action impossible'); }
  }
  async function stopRec() {
    var n = NR(); if (!n || importing) return;
    try { var s = await n.stop(); await importRec(s); } catch (e) { say('Arrêt impossible, réessayez'); }
  }

  async function importRec(s) {
    if (importing || !s || !s.id) return;
    importing = true;
    var id = s.id;
    try {
      var parts = [], off = 0, size = s.size || 0;
      for (;;) {
        var r = await NR().read({ id: id, offset: off, length: 1048576 });
        if (!r || !r.n) break;
        parts.push(u8(r.data)); off += r.n; size = r.size;
        if (off >= size) break;
      }
      var blob = new Blob(parts, { type: 'audio/aac' });
      if (!blob.size) throw new Error('vide');
      if (size && blob.size !== size) throw new Error('taille');
      await fput(id, blob);
      var chk = await fget(id); if (!chk || chk.size !== blob.size) throw new Error('ecriture');
      var f = findAtt(id);
      if (f) { f.x.d = Math.max(1, Math.round((s.ms || 0) / 1000)); f.x.m = 'audio/aac'; delete f.x.st; delete f.x.nr; f.p.u = Date.now(); f.p.d = 1; raw(); }
      else say('Audio récupéré, mais sa page est introuvable');
      await NR().clear({ id: id });
      fails = 0; endUI();
      try { if (typeof atts === 'function' && typeof pg !== 'undefined' && pg) atts(); if (typeof clas === 'function') clas(); } catch (e) {}
      say(s.state === 'orphan' ? '✅ Enregistrement interrompu récupéré' : 'Enregistrement ajouté au classeur audio');
      setTimeout(function () { try { sync(); } catch (e) {} }, 3000);
    } catch (e) {
      fails++;
      if (fails <= 1) say('Import de l’enregistrement impossible pour l’instant : le fichier reste en sécurité sur le téléphone');
      if (fails >= 3) endUI();
    }
    importing = false;
  }

  function adopt(s) {
    var f = findAtt(s.id);
    if (f) { X = f.x; PG = f.p; }
    mk();
  }
  async function nsync() {
    var n = NR(); if (!n || importing) return;
    var s; try { s = await n.status(); } catch (e) { return; }
    if (!s) return;
    if (s.state === 'recording' || s.state === 'paused') { if (!F) adopt(s); apply(s); }
    else if (s.state === 'stopped' || s.state === 'orphan') { if (fails < 3) await importRec(s); }
    else if (F) endUI();
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) nsync(); });
  setTimeout(nsync, 900);

  /* ---- démarrage ---- */
  var recGo0 = window.recGo;
  window.recGo = async function (name, p) {
    var n = NR();
    if (!n) return recGo0 ? recGo0.apply(this, arguments) : undefined;
    if (F) return say('Un enregistrement est déjà en cours');
    try {
      var L = C.Plugins && C.Plugins.LocalNotifications;
      if (L && L.checkPermissions) { var ps = await L.checkPermissions(); if (ps && ps.display === 'prompt' && L.requestPermissions) await L.requestPermissions(); }
    } catch (e) {}
    var id = uid(), res = null;
    try {
      try { res = await n.start({ id: id }); }
      catch (e) {
        if (String(e && e.message || e).indexOf('perm') < 0) throw e;
        try { var ms = await navigator.mediaDevices.getUserMedia({ audio: true }); ms.getTracks().forEach(function (t) { t.stop(); }); } catch (z) {}
        res = await n.start({ id: id });
      }
    } catch (e) { return say('Micro refusé ou indisponible'); }
    var x = { id: id, k: 'a', n: name, st: 'rec', nr: 1, t: Date.now(), d: 0, m: 'audio/aac' };
    (p.att = p.att || []).push(x); p.u = Date.now(); p.d = 1;
    try { save(); } catch (e) {}
    X = x; PG = p;
    mk(); apply(res || { ms: 0, state: 'recording' });
    try { if (pg == p) atts(); } catch (e) {}
    say('🎙 Enregistrement lancé : il continue écran éteint');
  };

  /* ---- reprise après redémarrage : ne jamais supprimer un enregistrement natif ---- */
  var recover0 = window.recover;
  window.recover = async function () {
    try { await nsync(); } catch (e) {}
    if (F || importing) return;
    var nat = false;
    try { D.c.forEach(function (c) { (c.pages || []).forEach(function (p) { (p.att || []).forEach(function (x) { if (x.st === 'rec' && x.nr) nat = true; }); }); }); } catch (e) {}
    if (nat) return;
    return typeof recover0 === 'function' ? recover0.apply(this, arguments) : undefined;
  };
})();
