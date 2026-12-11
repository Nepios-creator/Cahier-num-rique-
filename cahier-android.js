/* Cahier numérique — pont Android (Capacitor).
   Ne fait RIEN dans un navigateur ni dans la PWA iPhone : tout est gardé par isNativePlatform().
   Apporte à l'application Android : vraies notifications programmées (même app fermée, sans internet),
   export/partage de fichiers, dictée vocale native, bouton Retour. Dépend de carnet-core.js (CC) et carnet-push.js (CC.pushItems). */
(function () {
  'use strict';
  var C = window.Capacitor;
  if (!C || typeof C.isNativePlatform !== 'function' || !C.isNativePlatform() || window.__cnAndroid) return;
  window.__cnAndroid = 1;

  var plug = function (n) { try { return (C.Plugins && C.Plugins[n]) || (C.registerPlugin ? C.registerPlugin(n) : null); } catch (e) { return null; } };
  var LN = plug('LocalNotifications'), APP = plug('App'), SB = plug('StatusBar'), FS = plug('Filesystem'), SH = plug('Share'), SR = plug('SpeechRecognition');
  var CC = window.CC;
  var T = function (m) { try { if (CC && CC.toast) CC.toast(m); else if (typeof toast === 'function') toast(m); } catch (e) {} };
  var CH = 'rappels', TEST_ID = 999001;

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
    } catch (e) { return false; }
  }
  async function channel() {
    if (!LN) return;
    try { await LN.createChannel({ id: CH, name: 'Rappels du Carnet', description: 'Rappels, cours et examens', importance: 5, visibility: 1, vibration: true, lights: true }); } catch (e) {}
  }
  var busy = 0, again = 0, timer = 0;
  async function sync() {
    if (!LN || !CC || typeof CC.pushItems !== 'function') return false;
    if (busy) { again = 1; return false; }
    busy = 1;
    try {
      var now = Date.now();
      var items = CC.pushItems().filter(function (x) { return x.at > now + 3000; }).slice(0, 60);
      var ok = await perm(items.length > 0);
      var pend = await LN.getPending();
      var old = ((pend && pend.notifications) || []).filter(function (n) { return n.id !== TEST_ID; });
      if (old.length) await LN.cancel({ notifications: old.map(function (n) { return { id: n.id }; }) });
      if (!ok || !items.length) return ok;
      var seen = {};
      var list = [];
      items.forEach(function (x) {
        var id = hash(x.id); if (seen[id]) return; seen[id] = 1;
        list.push({ id: id, title: x.t, body: x.b || '', channelId: CH, smallIcon: 'ic_stat_notify', schedule: { at: new Date(x.at), allowWhileIdle: true } });
      });
      await LN.schedule({ notifications: list });
      return true;
    } catch (e) { return false; } finally { busy = 0; if (again) { again = 0; plan(); } }
  }
  function plan() { clearTimeout(timer); timer = setTimeout(sync, 2500); }

  if (CC) {
    var save0 = CC.save;
    if (typeof save0 === 'function') CC.save = function () { var r = save0.apply(this, arguments); plan(); return r; };
    var arm0 = CC.armReminders;
    CC.armReminders = function () { var r = arm0 && arm0.apply(this, arguments); plan(); return r; };
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) plan(); });
  window.addEventListener('online', plan);

  async function test() {
    if (!(await perm(true))) return T('Notifications refusées : autorisez-les dans les réglages du téléphone');
    try {
      await LN.schedule({ notifications: [{ id: TEST_ID, title: '🔔 Test du Carnet', body: 'Les rappels fonctionnent sur ce téléphone.', channelId: CH, smallIcon: 'ic_stat_notify', schedule: { at: new Date(Date.now() + 6000), allowWhileIdle: true } }] });
      T('Test envoyé : fermez l’application, la notification arrive dans quelques secondes');
    } catch (e) { T('Test impossible'); }
  }

  /* Carte dans Réglages (remplace celle des notifications web, inutile ici) */
  try { var st = document.createElement('style'); st.textContent = '#cc-push{display:none!important}'; document.head.appendChild(st); } catch (e) {}
  async function card() {
    var el = document.querySelector('#cc-main');
    if (!el || el.querySelector('#cc-native')) return;
    var ok = await perm(false);
    el.insertAdjacentHTML('beforeend', '<section class="cc-card" id="cc-native"><h3>🔔 Rappels sur ce téléphone</h3><p class="cc-mut" style="margin:0 0 8px"><b>' + (ok ? 'Actifs.' : 'Non autorisés.') + '</b> ' +
      (ok ? 'Vos rappels sonnent même application fermée et sans internet.' : 'Autorisez les notifications pour être alerté même application fermée.') + '</p><div class="cc-row">' +
      (ok ? '<button class="cc-b2" data-a="natest">Envoyer un test</button>' : '<button class="cc-b1" data-a="naperm">Autoriser</button>') + '</div></section>');
  }
  if (CC && typeof CC.act === 'function') {
    CC.act('natest', function () { test(); });
    CC.act('naperm', function () { perm(true).then(function (ok) { if (ok) plan(); if (CC.refresh) CC.refresh(); }); });
  }
  if (CC && typeof CC.go === 'function') {
    var go0 = CC.go;
    CC.go = function (v) { var r = go0.apply(this, arguments); if (v === 'reglages') setTimeout(card, 200); return r; };
  }

  /* ---------- Partage / export de fichiers (le téléchargement par lien ne marche pas dans une WebView) ---------- */
  if (FS && SH) {
    var b64 = function (blob) { return new Promise(function (res, rej) { var f = new FileReader(); f.onload = function () { res(String(f.result).split(',')[1] || ''); }; f.onerror = rej; f.readAsDataURL(blob); }); };
    var clean = function (n) { return String(n || 'cahier.bin').replace(/[\\/:*?"<>|]+/g, '-'); };
    var toCache = async function (blob, name) { var w = await FS.writeFile({ path: clean(name), data: await b64(blob), directory: 'CACHE' }); return w.uri; };
    var abort = function (e) { var m = String((e && e.message) || e); if (/cancel/i.test(m)) { var a = new Error('abort'); a.name = 'AbortError'; return a; } return e; };
    var shareBlob = async function (blob, name) { var uri = await toCache(blob, name); try { await SH.share({ title: clean(name), url: uri, dialogTitle: 'Enregistrer ou partager' }); } catch (e) { throw abort(e); } };

    var click0 = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      var a = this;
      if (a.download && /^(blob|data):/.test(a.href)) {
        fetch(a.href).then(function (r) { return r.blob(); }).then(function (b) { return shareBlob(b, a.download); })
          .catch(function (e) { if (!(e && e.name === 'AbortError')) T('Export impossible sur cet appareil'); });
        return;
      }
      return click0.apply(this, arguments);
    };
    try {
      Object.defineProperty(navigator, 'canShare', { configurable: true, value: function (d) { return !!(d && d.files && d.files.length); } });
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: async function (d) {
          d = d || {};
          if (d.files && d.files.length) {
            var uris = []; for (var i = 0; i < d.files.length; i++) uris.push(await toCache(d.files[i], d.files[i].name));
            try { await SH.share({ title: d.title || 'Cahier numérique', files: uris, dialogTitle: 'Enregistrer ou partager' }); } catch (e) { throw abort(e); }
          } else {
            try { await SH.share({ title: d.title, text: d.text, url: d.url }); } catch (e) { throw abort(e); }
          }
        }
      });
    } catch (e) {}
    var open0 = window.open;
    window.open = function (u) {
      if (typeof u === 'string' && /^blob:/.test(u)) {
        fetch(u).then(function (r) { return r.blob(); }).then(function (b) { return shareBlob(b, 'Document' + (b.type === 'application/pdf' ? '.pdf' : '')); }).catch(function () {});
        return null;
      }
      return open0.apply(window, arguments);
    };
  }

  /* ---------- Dictée vocale : remplace webkitSpeechRecognition (absent de la WebView) ---------- */
  if (SR) {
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
          var m = String((e && e.message) || e);
          if (/no match|no speech|didn.?t understand|timeout/i.test(m) && ++s._fails < 4) { s._on = false; if (s.onend) s.onend(); return; }
          s._err(s._fails >= 4 ? 'service-not-allowed' : 'network');
        }
      })();
    };
    Shim.prototype.stop = Shim.prototype.abort = function () { this._on = false; try { SR.stop(); } catch (e) {} };
    window.SpeechRecognition = window.webkitSpeechRecognition = Shim;
  }

  /* ---------- Bouton Retour, barre d'état, reprise ---------- */
  if (APP) {
    try {
      APP.addListener('backButton', function () {
        var m = document.querySelector('#ak,#sc'); if (m) { m.remove(); return; }
        if (document.querySelector('.ed') && typeof closeP === 'function') { closeP(); return; }
        if (typeof cur !== 'undefined' && cur && typeof home === 'function') { home(); return; }
        APP.exitApp();
      });
      APP.addListener('appStateChange', function (s) { if (s && s.isActive) plan(); });
    } catch (e) {}
  }
  if (SB) { try { SB.setStyle({ style: 'DARK' }); SB.setBackgroundColor({ color: '#0b1020' }); } catch (e) {} }

  channel().then(function () { setTimeout(plan, 3000); });
})();
