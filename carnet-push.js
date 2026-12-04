/* Carnet intelligent : rappels même application fermée (notifications Web Push).
   Le téléphone s'inscrit auprès du serveur (cn_push_sync) avec la liste des rappels à venir ; le serveur envoie
   la notification à l'heure dite (cn-push, passage chaque minute). Dépend de carnet-core.js et carnet-agenda.js. */
(function () {
  'use strict';
  var CC = window.CC; if (!CC || CC.pushOn) return; CC.pushOn = 1;
  var PUB = 'BFY2Zq4KYQBFTXAg0HvmdNcvBfGM82Iy2OzCYqTvF4MckIyDt5HQy6GAKnYJToVBRb_jPdG-AnXDQ66hpByQxQs';
  var esc = CC.esc, $ = CC.$, T = CC.toast, tmr = 0, on = false, nav = 0;
  var email = function () { return (typeof D !== 'undefined' && D && D.s && D.s.email ? D.s.email : 'local').toLowerCase(); };
  var offKey = function () { return 'carnet-push-off:' + email(); }, laterKey = function () { return 'carnet-push-later:' + email(); };
  var lsGet = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
  var lsSet = function (k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} };
  var supported = function () { return !!(navigator.serviceWorker && 'PushManager' in window && 'Notification' in window); };
  var isIos = function () { return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); };
  var standalone = function () { try { return navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches; } catch (e) { return false; } };
  var key64 = function (s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
  var sameKey = function (sub) {
    try { var k = sub.options && sub.options.applicationServerKey; if (!k) return true; var a = new Uint8Array(k), b = key64(PUB); if (a.length !== b.length) return false; for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; } catch (e) { return true; }
  };
  var getReg = function () { try { return navigator.serviceWorker.getRegistration().then(function (r) { return r || null; }); } catch (e) { return Promise.resolve(null); } };
  var getSub = function () { return getReg().then(function (r) { return r && r.pushManager ? r.pushManager.getSubscription() : null; }).catch(function () { return null; }); };
  var rpc = async function (name, body) { if (typeof tok === 'function') await tok(); return api('/rest/v1/rpc/' + name, { m: 'POST', b: body }); };

  /* Rappels à envoyer : ceux que l'application n'a pas encore déclenchés */
  CC.pushItems = function () {
    var now = Date.now(), trig = function (e) { return e.snooze || (e.at - Math.max(0, e.rem) * 60000); };
    return CC.S().ev.filter(function (e) { var t = trig(e); return !e.done && e.rem >= 0 && !e.fired && isFinite(t) && t > now - 6 * 3600000 && t < now + 120 * 864e5; })
      .reduce(function (out, e) {
        /* 3 envois à 1 minute d'écart (id~1, id~2) : le téléphone resonne tant que le Carnet n'est pas ouvert */
        for (var k = 0; k < 3; k++) { var at = trig(e) + k * 60000; if (at > now - 6 * 3600000) out.push({ id: k ? e.id + '~' + k : e.id, t: '⏰ ' + e.t, b: CC.fhm(e.at) + (e.lieu ? ' · ' + e.lieu : ''), at: at }); }
        return out;
      }, [])
      .sort(function (a, b) { return a.at - b.at; }).slice(0, 200);
  };

  async function sync() {
    if (!CC.logged() || !navigator.onLine || typeof api !== 'function' || !supported() || Notification.permission !== 'granted') return false;
    var sub = await getSub(); if (!sub) return false;
    var j = sub.toJSON(); if (!j.keys) return false;
    try {
      await rpc('cn_push_sync', { p_sub: { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, ua: String(navigator.userAgent).slice(0, 150) }, p_items: CC.pushItems() });
      CC.pushSynced = Date.now(); return true;
    } catch (e) { return false; }
  }
  var plan = function () { if (!on) return; clearTimeout(tmr); tmr = setTimeout(sync, 4000); };

  async function status() {
    if (!supported()) return isIos() && !standalone() ? 'ios' : 'unsupported';
    if (isIos() && !standalone()) return 'ios';
    if (Notification.permission === 'denied') return 'denied';
    if (Notification.permission === 'granted' && !lsGet(offKey())) { var s = await getSub(); if (s) return 'on'; }
    return 'off';
  }

  async function enable() {
    var st = await status();
    if (st === 'ios') return T('Sur iPhone : ajoutez d’abord l’app à l’écran d’accueil');
    if (st === 'unsupported') return T('Ce navigateur ne gère pas les rappels en arrière-plan');
    var p = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (p !== 'granted') return T('Notifications refusées : autorisez-les dans les réglages du navigateur');
    var reg = await getReg(); if (!reg) return T('Service indisponible : rechargez l’application');
    try {
      var sub = await reg.pushManager.getSubscription();
      if (sub && !sameKey(sub)) { await sub.unsubscribe(); sub = null; }
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key64(PUB) });
    } catch (e) { return T('Impossible d’activer les rappels sur cet appareil'); }
    lsSet(offKey(), null); on = true;
    var ok = await sync(); T(ok ? 'Rappels activés, même application fermée' : 'Activé ; synchronisation dès que la connexion revient');
  }
  async function disable() {
    var sub = await getSub(); lsSet(offKey(), '1'); on = false;
    if (sub) { try { await rpc('cn_push_off', { p_endpoint: sub.endpoint }); } catch (e) {} try { await sub.unsubscribe(); } catch (e) {} }
    T('Rappels app fermée désactivés');
  }
  async function test() {
    if (!(await sync())) return T('Synchronisation impossible : vérifiez la connexion');
    try { await rpc('cn_push_test', {}); T('Test envoyé : fermez l’application, la notification arrive en moins d’une minute'); } catch (e) { T('Test impossible'); }
  }
  CC.act('pushon', function () { enable().then(function () { CC.refresh(); }); });
  CC.act('pushoff', function () { if (!confirm('Désactiver les rappels quand l’application est fermée ?')) return; disable().then(function () { CC.refresh(); }); });
  CC.act('pushtest', function () { test(); });
  CC.act('pushlater', function () { lsSet(laterKey(), String(Date.now())); CC.refresh(); });

  /* Démarrage : si l'autorisation est déjà donnée, on inscrit l'appareil sans rien demander */
  async function init() {
    if (!CC.logged() || !supported() || Notification.permission !== 'granted' || lsGet(offKey())) return;
    if (isIos() && !standalone()) return;
    var sub = await getSub();
    if (!sub) { try { var reg = await getReg(); if (reg) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key64(PUB) }); } catch (e) { return; } }
    if (!sub) return;
    on = true; plan();
  }
  var save0 = CC.save; CC.save = function () { var r = save0.apply(this, arguments); plan(); return r; };
  var arm0 = CC.armReminders; CC.armReminders = function () { var r = arm0 && arm0.apply(this, arguments); init(); return r; };
  document.addEventListener('visibilitychange', function () { if (!document.hidden) plan(); });
  window.addEventListener('online', plan);
  try { navigator.serviceWorker.addEventListener('message', function (e) { var d = e.data || {}; if (d.carnetPush === 'ok') T('🔔 Notification reçue par l’appareil : ' + (d.t || '')); else if (d.carnetPush === 'err') T('Notification reçue mais non affichée : ' + d.m); }); } catch (x) {}

  /* Cartes dans Réglages et Agenda */
  var TXT = {
    on: ['Actif sur cet appareil', 'Vos rappels sonnent même quand le Carnet est fermé.'],
    off: ['Désactivé', 'Activez-les pour être alerté même quand le Carnet est fermé.'],
    denied: ['Bloqué', 'Les notifications sont bloquées pour ce site : autorisez-les dans les réglages du navigateur.'],
    ios: ['Installation requise', 'Sur iPhone/iPad : touchez Partager, puis « Sur l’écran d’accueil », et rouvrez l’app depuis son icône.'],
    unsupported: ['Non pris en charge', 'Ce navigateur ne sait pas envoyer de rappels application fermée.']
  };
  CC.go = (function (go0) {
    return function (v, a) {
      var r = go0.apply(this, arguments), my = ++nav;
      if (v === 'reglages' || v === 'agenda') status().then(function (s) {
        if (my !== nav) return; var el = $('#cc-main'); if (!el || el.querySelector('#cc-push')) return;
        if (v === 'reglages') {
          el.insertAdjacentHTML('beforeend', '<section class="cc-card" id="cc-push"><h3>🔔 Rappels application fermée</h3><p class="cc-mut" style="margin:0 0 8px"><b>' + TXT[s][0] + '.</b> ' + TXT[s][1] + '</p><div class="cc-row">' +
            (s === 'off' ? '<button class="cc-b1" data-a="pushon">Activer</button>' : '') + (s === 'on' ? '<button class="cc-b2" data-a="pushtest">Envoyer un test</button><button class="cc-b2" data-a="pushoff">Désactiver</button>' : '') + '</div></section>');
        } else if (s === 'off' && !(Date.now() - Number(lsGet(laterKey()) || 0) < 7 * 864e5)) {
          var bar = el.querySelector('.cc-bar'); if (bar) bar.insertAdjacentHTML('afterend', '<section class="cc-card" id="cc-push"><h3>🔔 Rappels application fermée</h3><p class="cc-mut" style="margin:0 0 8px">Sans cela, un rappel ne sonne que si le Carnet est ouvert.</p><div class="cc-row"><button class="cc-b1" data-a="pushon">Activer</button><button class="cc-b2" data-a="pushlater">Plus tard</button></div></section>');
        }
      });
      return r;
    };
  })(CC.go);
})();
