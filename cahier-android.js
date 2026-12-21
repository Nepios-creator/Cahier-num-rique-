/* Cahier numérique — pont Android (Capacitor), v3.
   Ne fait RIEN dans un navigateur ni dans la PWA iPhone : tout est gardé par isNativePlatform().
   Chaque bloc est isolé : une erreur dans l'un n'empêche pas les autres, et elle est visible dans « ⋯ > Diagnostic Android ». */
(function () {
  'use strict';
  var C = window.Capacitor;
  if (!C || typeof C.isNativePlatform !== 'function' || !C.isNativePlatform() || window.__cnAndroid) return;
  window.__cnAndroid = 1;

  /* La WebView expose un sélecteur de dossier inutilisable : on le retire pour que la sauvegarde passe par le partage Android. */
  try { delete window.showDirectoryPicker; } catch (e) {}
  try { Object.defineProperty(window, 'showDirectoryPicker', { value: undefined, configurable: true, writable: true }); } catch (e) {}

  var errs = [];
  var msg = function (e) { return String((e && (e.message || e.errorMessage)) || e); };
  var fail = function (w, e) { errs.push(w + ' : ' + msg(e).slice(0, 140)); if (errs.length > 8) errs.shift(); };
  var sec = function (n, fn) { try { fn(); } catch (e) { fail(n, e); } };
  var plug = function (n) { try { return (C.Plugins && C.Plugins[n]) || (C.registerPlugin ? C.registerPlugin(n) : null); } catch (e) { return null; } };
  var LN = plug('LocalNotifications'), APP = plug('App'), FS = plug('Filesystem'), SH = plug('Share'), SR = plug('SpeechRecognition'), REC = plug('Recording'), ALM = plug('Alarms');
  var CC = window.CC;
  var T = function (m) { try { if (CC && CC.toast) CC.toast(m); else if (typeof toast === 'function') toast(m); } catch (e) {} };
  var CH = 'rappels', TEST_ID = 999001;
  var shareBlob = null;

  /* ---------- Style : pas d'animation du logo, carte web des notifications masquée ---------- */
  sec('css', function () {
    var st = document.createElement('style');
    st.textContent = '#cc-push{display:none!important}#sp img{animation:none!important}';
    document.head.appendChild(st);
  });

  /* ---------- Rappels : notifications locales programmées ---------- */
  var hash = function (s) { var h = 7; s = String(s); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (Math.abs(h) % 2147480000) + 1; };
  async function perm(ask) {
    if (!LN) return false;
    try {
      var s = await LN.checkPermissions();
      if (s.display === 'granted') return true;
      if (!ask) return false;
      s = await LN.requestPermissions();
      return s.display === 'granted';
    } catch (e) { fail('autorisation', e); return false; }
  }
  async function channel() {
    if (!LN) return;
    try { await LN.createChannel({ id: CH, name: 'Rappels du Carnet', description: 'Rappels, cours et examens', importance: 5, visibility: 1, vibration: true, lights: true }); } catch (e) { fail('canal', e); }
  }
  var busyN = 0, again = 0, timer = 0;
  async function syncN() {
    if (!LN || !CC || typeof CC.pushItems !== 'function') return false;
    if (busyN) { again = 1; return false; }
    busyN = 1;
    try {
      var now = Date.now();
      var late = {}; try { late = JSON.parse(localStorage.getItem('cn-late') || '{}'); } catch (e) {}
      var items = [], seenL = {};
      CC.pushItems().forEach(function (x) {
        if (x.at > now + 3000) { items.push(x); return; }
        /* rappel déjà « en retard » (ex. événement dans 5 min avec rappel 10 min avant) : il sonne une seule fois, tout de suite */
        var base = String(x.id).split('~')[0];
        if (seenL[base]) return;
        seenL[base] = 1;
        if (late[base] && late[base] < now - 1000) return;            // déjà sonné
        if (!late[base]) late[base] = now + 4000;
        items.push({ id: base + '~late', t: x.t, b: x.b, at: late[base] });
      });
      Object.keys(late).forEach(function (k) { if (now - late[k] > 7 * 864e5) delete late[k]; });
      try { localStorage.setItem('cn-late', JSON.stringify(late)); } catch (e) {}
      items = items.slice(0, 60);
      window.__cnItems = items.map(function (x) { return { id: hash(x.id), at: x.at, t: x.t, b: x.b || '' }; });
      var ok = await perm(items.length > 0);
      var pend = await LN.getPending();
      var old = ((pend && pend.notifications) || []).filter(function (n) { return n.id !== TEST_ID; });
      if (old.length) await LN.cancel({ notifications: old.map(function (n) { return { id: n.id }; }) });
      if (ALM) {
        var seenA = {}, la = [];
        if (ok) items.forEach(function (x) { var id = hash(x.id); if (seenA[id]) return; seenA[id] = 1; la.push({ id: id, at: x.at, t: x.t, b: x.b || '' }); });
        await ALM.schedule({ items: la });
        return ok;
      }
      if (!ok || !items.length) return ok;
      var seen = {}, list = [];
      items.forEach(function (x) {
        var id = hash(x.id); if (seen[id]) return; seen[id] = 1;
        list.push({ id: id, title: x.t, body: x.b || '', channelId: CH, smallIcon: 'ic_stat_notify', schedule: { at: new Date(x.at), allowWhileIdle: true } });
      });
      await LN.schedule({ notifications: list });
      return true;
    } catch (e) { fail('programmation', e); return false; } finally { busyN = 0; if (again) { again = 0; plan(); } }
  }
  function plan() { clearTimeout(timer); timer = setTimeout(syncN, 2500); }

  async function test() {
    try {
      if (!LN) throw new Error('plugin notifications absent');
      if (!(await perm(true))) { alert('Notifications non autorisées : autorisez-les dans Réglages Android > Applications > Cahier numérique > Notifications.'); return; }
      await channel();
      if (ALM) {
        var cur = []; try { cur = JSON.parse(JSON.stringify(window.__cnItems || [])); } catch (e) {}
        await ALM.schedule({ items: cur.concat([{ id: TEST_ID, at: Date.now() + 6000, t: '🔔 Test du Carnet', b: 'Les rappels fonctionnent sur ce téléphone.' }]) });
        T('Test envoyé : éteignez l’écran, la notification arrive dans 6 secondes');
        return;
      }
      await LN.schedule({ notifications: [{ id: TEST_ID, title: '🔔 Test du Carnet', body: 'Les rappels fonctionnent sur ce téléphone.', channelId: CH, smallIcon: 'ic_stat_notify', schedule: { at: new Date(Date.now() + 6000), allowWhileIdle: true } }] });
      T('Test envoyé : verrouillez le téléphone, la notification arrive dans 6 secondes');
    } catch (e) { fail('test', e); alert('Test impossible : ' + msg(e)); }
  }

  sec('rappels', function () {
    if (!CC) return;
    var save0 = CC.save;
    if (typeof save0 === 'function') CC.save = function () { var r = save0.apply(this, arguments); plan(); return r; };
    var arm0 = CC.armReminders;
    CC.armReminders = function () { var r = arm0 && arm0.apply(this, arguments); plan(); return r; };
    document.addEventListener('visibilitychange', function () { if (!document.hidden) plan(); });
    window.addEventListener('online', plan);
  });

  /* ---------- Partage / export de fichiers (le téléchargement par lien ne marche pas dans une WebView) ---------- */
  sec('partage', function () {
    if (!FS || !SH) throw new Error('plugin fichiers/partage absent');
    var b64 = function (blob) { return new Promise(function (res, rej) { var f = new FileReader(); f.onload = function () { res(String(f.result).split(',')[1] || ''); }; f.onerror = rej; f.readAsDataURL(blob); }); };
    var clean = function (n) { return String(n || 'cahier.bin').replace(/[\\/:*?"<>|]+/g, '-'); };
    var toCache = async function (blob, name) { var w = await FS.writeFile({ path: clean(name), data: await b64(blob), directory: 'CACHE' }); return w.uri; };
    var abort = function (e) {
      var a = new Error('abort'); a.name = 'AbortError';
      if (/cancel/i.test(msg(e))) return a;
      fail('partage', e); alert('Partage impossible : ' + msg(e));
      return a;
    };
    shareBlob = async function (blob, name) {
      var uri = await toCache(blob, name);
      try { await SH.share({ title: clean(name), url: uri, dialogTitle: 'Enregistrer ou partager' }); } catch (e) { throw abort(e); }
    };
    var click0 = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      var a = this;
      if (a.download && /^(blob|data):/.test(a.href)) {
        fetch(a.href).then(function (r) { return r.blob(); }).then(function (b) { return shareBlob(b, a.download); })
          .catch(function (e) { if (!(e && e.name === 'AbortError')) { fail('export', e); alert('Export impossible : ' + msg(e)); } });
        return;
      }
      return click0.apply(this, arguments);
    };
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: function (d) { return !!(d && d.files && d.files.length); } });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async function (d) {
        d = d || {};
        if (d.files && d.files.length) {
          var uris = [];
          for (var i = 0; i < d.files.length; i++) uris.push(await toCache(d.files[i], d.files[i].name));
          try { await SH.share({ title: d.title || 'Cahier numérique', files: uris, dialogTitle: 'Enregistrer ou partager' }); } catch (e) { throw abort(e); }
        } else {
          try { await SH.share({ title: d.title, text: d.text, url: d.url }); } catch (e) { throw abort(e); }
        }
      }
    });
    var open0 = window.open;
    window.open = function (u) {
      if (typeof u === 'string' && /^blob:/.test(u)) {
        fetch(u).then(function (r) { return r.blob(); }).then(function (b) { return shareBlob(b, 'Document' + (b.type === 'application/pdf' ? '.pdf' : '')); }).catch(function () {});
        return null;
      }
      return open0.apply(window, arguments);
    };
  });

  /* ---------- Dictée vocale : remplace webkitSpeechRecognition (absent de la WebView) ---------- */
  sec('dictée', function () {
    if (!SR) throw new Error('plugin dictée absent');
    var Shim = function () { this.lang = 'fr-FR'; this.continuous = false; this.interimResults = false; this.onresult = this.onerror = this.onend = this.onstart = null; this._on = false; this._fails = 0; };
    Shim.prototype._err = function (code) { this._on = false; if (this.onerror) this.onerror({ error: code }); if (this.onend) this.onend(); };
    Shim.prototype.start = function () {
      var s = this; if (s._on) return; s._on = true;
      (async function () {
        try {
          var p = await SR.checkPermissions();
          if (!p || p.speechRecognition !== 'granted') p = await SR.requestPermissions();
          if (!p || p.speechRecognition !== 'granted') return s._err('not-allowed');
          var av = await SR.available(); if (!av || !av.available) return s._err('service-not-allowed');
          if (s.onstart) s.onstart();
          var r = await SR.start({ language: s.lang || 'fr-FR', maxResults: 1, partialResults: false, popup: false });
          var t = r && r.matches && r.matches[0];
          if (t && s.onresult) { var alt = [{ transcript: t, confidence: 1 }]; alt.isFinal = true; s.onresult({ resultIndex: 0, results: [alt] }); }
          s._fails = 0; s._on = false; if (s.onend) s.onend();
        } catch (e) {
          if (/no match|no speech|didn.?t understand|timeout/i.test(msg(e)) && ++s._fails < 4) { s._on = false; if (s.onend) s.onend(); return; }
          fail('dictée', e); s._err(s._fails >= 4 ? 'service-not-allowed' : 'network');
        }
      })();
    };
    Shim.prototype.stop = Shim.prototype.abort = function () { this._on = false; try { SR.stop(); } catch (e) {} };
    window.SpeechRecognition = window.webkitSpeechRecognition = Shim;
  });

  /* ---------- Enregistrement : service au premier plan (continue écran éteint) ---------- */
  sec('enregistrement', function () {
    var keep0 = window.keep;
    if (typeof keep0 !== 'function' || !REC) return;
    window.keep = function (on) {
      var r = keep0.apply(this, arguments);
      try { (on ? REC.start({ title: 'Enregistrement en cours' }) : REC.stop()).catch(function (e) { fail('service micro', e); }); } catch (e) { fail('service micro', e); }
      return r;
    };
  });

  /* ---------- Écran d'accueil stable : on attend la fin de la synchro avant de montrer les cahiers ---------- */
  sec('accueil', function () {
    var h0 = window.hideSp; if (typeof h0 !== 'function') return;
    var waiting = false;
    window.hideSp = function () {
      var self = this, args = arguments;
      var logged = (typeof D !== 'undefined' && D && D.s);
      if (!logged || !navigator.onLine) return h0.apply(self, args);
      if (waiting) return;
      waiting = true;
      var b = document.querySelector('#sp button'); if (b) b.textContent = 'Chargement…';
      var t0 = Date.now();
      (function tick() {
        var bz = (typeof busy !== 'undefined') ? busy : 0;
        if (!bz || Date.now() - t0 > 3500) { window.hideSp = h0; h0.apply(self, args); return; }
        setTimeout(tick, 120);
      })();
    };
  });

  /* ---------- Diagnostic Android (menu ⋯) ---------- */
  async function report() {
    var L = [];
    L.push('Plugins : ' + [['Notif', LN], ['Fichiers', FS], ['Partage', SH], ['Dictée', SR], ['Enreg.', REC], ['Alarmes', ALM]].map(function (x) { return x[0] + (x[1] ? ' ok' : ' absent'); }).join(' · '));
    try { L.push('Autorisation notifications : ' + (await LN.checkPermissions()).display); } catch (e) { L.push('Autorisation notifications : ' + msg(e)); }
    if (ALM) { try { var st = await ALM.status(); L.push('Alarmes natives : ' + st.count + ' programmée(s) · exactes : ' + st.exact + ' · batterie sans restriction : ' + st.battery + ' · son : ' + st.sound); } catch (e) { L.push('Alarmes natives : ' + msg(e)); } } else L.push('Alarmes natives : plugin absent');
    try { L.push('Alarmes exactes : ' + (await LN.checkExactNotificationSetting()).exact_alarm); } catch (e) { L.push('Alarmes exactes : ' + msg(e)); }
    try { L.push('Notifications programmées : ' + ((await LN.getPending()).notifications || []).length); } catch (e) { L.push('Programmées : ' + msg(e)); }
    try { L.push('Rappels à venir dans le Carnet : ' + CC.pushItems().length); } catch (e) { L.push('Rappels du Carnet : ' + msg(e)); }
    L.push(errs.length ? 'Erreurs : ' + errs.join(' | ') : 'Erreurs : aucune');
    return L.join('\n');
  }
  async function diag() {
    var o = document.getElementById('ak'); if (o) o.remove();
    o = document.createElement('div'); o.id = 'ak';
    o.innerHTML = '<div class="scb"><div class="drh"><b>Diagnostic Android</b><button id="cn-x">✕</button></div><pre id="cn-r" style="white-space:pre-wrap;font:13px/1.5 monospace;margin:10px 0">Analyse…</pre><div class="f"><button class="p" id="cn-n">Tester une notification (6 s)</button><button id="cn-s">Tester le partage de fichier</button><button id="cn-u">Actualiser</button></div></div>';
    document.body.appendChild(o);
    var fill = async function () { var r = document.getElementById('cn-r'); if (r) r.textContent = await report(); };
    document.getElementById('cn-x').onclick = function () { o.remove(); };
    document.getElementById('cn-n').onclick = async function () { await test(); setTimeout(fill, 600); };
    document.getElementById('cn-s').onclick = async function () {
      if (!shareBlob) { alert('Partage indisponible : ' + (errs.join(' | ') || 'plugin absent')); return; }
      try { await shareBlob(new Blob(['Test du Cahier numérique'], { type: 'text/plain' }), 'test-cahier.txt'); } catch (e) { if (!(e && e.name === 'AbortError')) alert('Partage : ' + msg(e)); }
    };
    document.getElementById('cn-u').onclick = fill;
    fill();
  }
  sec('menu', function () {
    var m0 = window.menu; if (typeof m0 !== 'function') return;
    window.menu = function () {
      var r = m0.apply(this, arguments);
      try {
        var f = document.querySelector('#app .f');
        if (f) { f.insertAdjacentHTML('beforeend', '<button id="cn-diag">🔧 Diagnostic Android</button>'); document.getElementById('cn-diag').onclick = diag; }
      } catch (e) { fail('menu', e); }
      return r;
    };
  });
  sec('réglages', function () {
    if (!CC) return;
    if (typeof CC.act === 'function') {
      CC.act('natest', function () { test(); });
      CC.act('nadiag', function () { diag(); });
      CC.act('nasound', async function () { try { var r = await ALM.pickSound(); if (r && r.changed) T('Son choisi : ' + r.sound); } catch (e) { fail('son', e); alert('Choix du son impossible : ' + msg(e)); } var o = document.getElementById('cc-native'); if (o) o.remove(); card(); });
      CC.act('nabat', async function () { try { await ALM.batteryExempt(); } catch (e) { fail('batterie', e); } });
      CC.act('naperm', function () { perm(true).then(function (ok) { if (ok) plan(); if (CC.refresh) CC.refresh(); }); });
    }
    if (typeof CC.go === 'function') {
      var go0 = CC.go;
      CC.go = function (v) { var r = go0.apply(this, arguments); if (v === 'reglages') setTimeout(card, 200); return r; };
    }
  });
  async function card() {
    var el = document.querySelector('#cc-main');
    if (!el || el.querySelector('#cc-native')) return;
    var ok = await perm(false), snd = '', bat = true;
    if (ALM) { try { var st = await ALM.status(); snd = st.sound; bat = st.battery; } catch (e) {} }
    el.insertAdjacentHTML('beforeend', '<section class="cc-card" id="cc-native"><h3>🔔 Rappels sur ce téléphone</h3><p class="cc-mut" style="margin:0 0 8px"><b>' + (ok ? 'Autorisés.' : 'Non autorisés.') + '</b> ' +
      (ok ? 'Vos rappels sonnent même application fermée et sans internet.' : 'Autorisez les notifications pour être alerté même application fermée.') + '</p><div class="cc-row">' +
      (ok ? '<button class="cc-b2" data-a="natest">Envoyer un test</button>' : '<button class="cc-b1" data-a="naperm">Autoriser</button>') +
      '<button class="cc-b2" data-a="nadiag">Diagnostic</button></div>' +
      (ALM ? '<p class="cc-mut" style="margin:10px 0 6px">Son des rappels : <b>' + snd + '</b></p><div class="cc-row"><button class="cc-b2" data-a="nasound">🎵 Choisir le son</button>' + (bat ? '' : '<button class="cc-b2" data-a="nabat">🔋 Autoriser en arrière-plan</button>') + '</div>' : '') + '</section>');
  }

  /* ---------- Clavier : la ligne en cours de saisie reste visible au-dessus du clavier ---------- */
  sec('clavier', function () {
    var tk = 0;
    function reveal() {
      var e = document.getElementById('ed');
      if (!e || !e.isContentEditable || document.activeElement !== e) return;
      var s = window.getSelection();
      if (!s || !s.rangeCount || !e.contains(s.anchorNode)) return;
      var r = s.getRangeAt(0).cloneRange();
      r.collapse(false);
      var q = r.getClientRects();
      var c = q.length ? q[q.length - 1] : r.getBoundingClientRect();
      if (!c || (!c.height && !c.top)) return;
      var vv = window.visualViewport;
      var bas = Math.min(e.getBoundingClientRect().bottom, vv ? vv.offsetTop + vv.height : window.innerHeight) - 16;
      if (c.bottom > bas) e.scrollTop += c.bottom - bas;
    }
    var voir = function () { clearTimeout(tk); tk = setTimeout(reveal, 60); setTimeout(reveal, 350); };
    document.addEventListener('input', function (ev) { if (ev.target && ev.target.id === 'ed') voir(); }, true);
    document.addEventListener('focusin', function (ev) { if (ev.target && ev.target.id === 'ed') voir(); });
    window.addEventListener('resize', voir);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', voir);
  });

  /* ---------- Bouton Retour, reprise ---------- */
  sec('retour', function () {
    if (!APP) return;
    APP.addListener('backButton', function () {
      var m = document.querySelector('#ak,#sc'); if (m) { m.remove(); return; }
      if (document.querySelector('.ed') && typeof closeP === 'function') { closeP(); return; }
      if (typeof cur !== 'undefined' && cur && typeof home === 'function') { home(); return; }
      APP.exitApp();
    });
    APP.addListener('appStateChange', function (s) { if (s && s.isActive) plan(); });
  });

  sec('démarrage', function () {
    channel().then(function () { setTimeout(function () { perm(true); plan(); }, 3500); });
  });
})();
