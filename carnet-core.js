/* Carnet intelligent : noyau (espace « bureau »). À charger après v32.js et avant cahier-demo.js.
   Aucune donnée du Cahier n'est lue ni modifiée : stockage propre « carnet-num-v1:<email> » + IndexedDB « cn-carnet ».
   Interface en calque plein écran (#cc) : le Cahier dessous n'est jamais touché. */
(function () {
  'use strict';
  if (window.CC && window.CC.core) return;
  var CC = window.CC = window.CC || {}; CC.core = 1;
  CC.ADMIN_ONLY = true;   /* phase pilote : réservé aux comptes administrateurs ; passer à false pour ouvrir à tous les abonnés */
  var ACT = {}, FORM = {}, INP = {}, VIEWS = {}, S = null, tm = 0, cur = { v: 'accueil', a: '' }, HIST = [];
  var esc = CC.esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var uid = CC.uid = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); };
  var $ = CC.$ = function (s, r) { return (r || document).querySelector(s); };
  var T = CC.toast = function (m) { if (typeof window.toast === 'function') window.toast(m); else console.log(m); };
  CC.act = function (n, f) { ACT[n] = f; }; CC.form = function (n, f) { FORM[n] = f; }; CC.inp = function (n, f) { INP[n] = f; }; CC.reg = function (n, f) { VIEWS[n] = f; };
  var logged = CC.logged = function () { return typeof D !== 'undefined' && D && D.s; };
  var email = function () { return (logged() && D.s.email ? D.s.email : 'local').toLowerCase(); };
  var ukey = function () { return 'carnet-num-v1:' + email(); };
  var tokSub = function () { try { return JSON.parse(atob(D.s.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub; } catch (e) { return null; } };

  /* ---------- Données ---------- */
  var TILES = {
    audio: ['🎙️', 'Enregistrer', 'go:audio'], note: ['📝', 'Note rapide', 'newnote'], agenda: ['📅', 'Agenda', 'go:agenda'],
    dossiers: ['🗂️', 'Dossiers', 'go:dossiers'], demande: ['❓', 'Demande', 'go:demande'], calc: ['🧮', 'Calculatrice', 'go:outils:calc'],
    devise: ['💱', 'Devises', 'go:outils:devise'], dico: ['📖', 'Dictionnaire', 'go:outils:dico'], cal: ['🗓️', 'Calendrier', 'go:agenda:mois'], recues: ['📥', 'Reçues', 'go:recues']
  };
  CC.TILES = TILES;
  var blank = function () {
    return { v: 1, prefs: { theme: 'nuit', accent: '#c9a24b', tiles: ['audio', 'note', 'agenda', 'dossiers', 'demande', 'recues', 'calc', 'devise', 'dico', 'cal'], nom: '', org: '', resp: '' },
      dos: [{ id: 'inbox', nom: 'Boîte de réception', ico: '📥', col: '#6b7a8f' }], docs: [], ev: [], maj: 0 };
  };
  CC.load = function () {
    try {
      var r = JSON.parse(localStorage.getItem(ukey()) || 'null');
      if (r && r.v === 1) { var b = blank(); r.prefs = Object.assign(b.prefs, r.prefs); if (!r.dos || !r.dos.length) r.dos = b.dos; r.docs = r.docs || []; r.ev = r.ev || []; S = r; return S; }
    } catch (e) { /* données illisibles : on repart d'un carnet vide */ }
    S = blank(); return S;
  };
  var st = CC.S = function () { return S || CC.load(); };
  CC.save = function () {
    st().maj = Date.now();
    try { localStorage.setItem(ukey(), JSON.stringify(S)); } catch (e) { T('Stockage plein : libérez de la place ou exportez votre carnet'); }
    clearTimeout(tm); tm = setTimeout(CC.push, 15000);
  };
  CC.push = async function () {
    if (!logged() || !navigator.onLine || typeof api !== 'function') return false;
    try { await tok(); await api('/rest/v1/cn_carnet_data?on_conflict=user_id', { m: 'POST', h: { Prefer: 'resolution=merge-duplicates,return=minimal' }, b: { user_id: tokSub(), data: st(), maj: st().maj } }); CC.synced = Date.now(); return true; } catch (e) { return false; }
  };
  CC.pull = async function (force) {
    if (!logged() || !navigator.onLine || typeof api !== 'function') return false;
    try {
      await tok(); var r = await api('/rest/v1/cn_carnet_data?select=data,maj');
      if (r && r[0] && r[0].data && (force || r[0].maj > st().maj)) { S = r[0].data; localStorage.setItem(ukey(), JSON.stringify(S)); return true; }
    } catch (e) { /* hors ligne : on garde la copie locale */ }
    return false;
  };

  /* ---------- Accès (abonnement « Carnet », séparé de celui du Cahier) ---------- */
  CC.acces = async function () {
    if (!logged()) return { actif: false, raison: 'connexion' };
    var ck = 'carnet-acces:' + email();
    try {
      await tok(); var a = await api('/rest/v1/rpc/cn_carnet_acces', { m: 'POST', b: {} });
      if (a && typeof a.actif === 'boolean') { try { localStorage.setItem(ck, JSON.stringify({ a: a, t: Date.now() })); } catch (e) {} return a; }
    } catch (e) { /* réseau : tolérance hors ligne ci-dessous */ }
    try {
      var c = JSON.parse(localStorage.getItem(ck) || 'null');
      if (c && c.a && c.a.actif && Date.now() - c.t < 7 * 864e5 && (!c.a.acces_jusqu || new Date(c.a.acces_jusqu) > new Date())) return c.a;
    } catch (e) {}
    return { actif: false, raison: 'reseau' };
  };

  /* ---------- Aides ---------- */
  var MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  CC.MOIS = MOIS;
  CC.fdate = function (t) { var d = new Date(t); return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }); };
  CC.fhm = function (t) { var d = new Date(t); return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); };
  CC.download = function (name, mime, content) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([content], { type: mime })); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  };
  CC.print = function (html, title) {
    var w = window.open('', '_blank'); if (!w) return T('Autorisez les fenêtres pour imprimer');
    w.document.write('<!doctype html><meta charset=utf-8><title>' + esc(title) + '</title><style>body{font:15px/1.5 Georgia,serif;max-width:760px;margin:24px auto;padding:0 16px;color:#111}h1{font-size:22px;border-bottom:2px solid #333;padding-bottom:6px}h2{font-size:16px;margin:18px 0 4px;text-transform:uppercase;letter-spacing:.04em}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:5px 8px;text-align:left}small{color:#555}</style>' + html);
    w.document.close(); setTimeout(function () { w.print(); }, 300);
  };
  CC.sheet = function (o, cb) {
    var r = $('#cc'); if (!r) return; var old = $('.cc-sh', r); if (old) old.remove();
    var h = '<div class="cc-sh"><form class="cc-shb"><h3>' + esc(o.t) + '</h3>' + (o.p ? '<p class="cc-mut">' + o.p + '</p>' : '') +
      (o.f || []).map(function (f) {
        return '<label>' + esc(f.l) + (f.rows ? '<textarea name="' + f.k + '" rows="' + f.rows + '">' + esc(f.v || '') + '</textarea>' : f.opts ? '<select name="' + f.k + '">' + f.opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(f.v) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select>' : '<input name="' + f.k + '" type="' + (f.type || 'text') + '" value="' + esc(f.v || '') + '" ' + (f.ph ? 'placeholder="' + esc(f.ph) + '"' : '') + '>') + '</label>';
      }).join('') + '<div class="cc-row"><button type="button" class="cc-b2" data-x="no">Annuler</button><button class="cc-b1">' + esc(o.ok || 'OK') + '</button></div></form></div>';
    r.insertAdjacentHTML('beforeend', h); var sh = $('.cc-sh', r), fm = $('form', sh);
    sh.onclick = function (e) { if (e.target === sh || (e.target.dataset && e.target.dataset.x === 'no')) sh.remove(); };
    fm.onsubmit = function (e) { e.preventDefault(); var v = {}; (o.f || []).forEach(function (f) { v[f.k] = fm.elements[f.k].value; }); sh.remove(); cb(v); };
    var i = $('input,textarea', fm); if (i) i.focus();
  };

  /* ---------- Coque (calque plein écran) ---------- */
  var TABS = [['accueil', '🏠', 'Accueil'], ['dossiers', '🗂️', 'Dossiers'], ['audio', '🎙️', ''], ['agenda', '📅', 'Agenda'], ['outils', '🧰', 'Outils']];
  function css() {
    if ($('#cc-css')) return; var s = document.createElement('style'); s.id = 'cc-css';
    s.textContent = '#cc{position:fixed;inset:0;z-index:9000;display:flex;flex-direction:column;font:16px/1.45 system-ui,sans-serif;background:var(--bg);color:var(--tx);--ac:#c9a24b}' +
      '#cc[hidden]{display:none}#cc[data-th=nuit]{--bg:#0f1b2d;--cd:#16263d;--bd:#243a59;--tx:#e8eef7;--mu:#8fa3bf}' +
      '#cc[data-th=jour]{--bg:#f4f6fa;--cd:#fff;--bd:#d9e0ec;--tx:#14213a;--mu:#5d6d88}#cc[data-th=papier]{--bg:#f3ecdc;--cd:#fbf6ea;--bd:#dccfb0;--tx:#2b2418;--mu:#7a6a4c}' +
      '#cc *{box-sizing:border-box}#cc button{font:inherit;cursor:pointer}.cc-h{display:flex;align-items:center;gap:10px;padding:10px 12px;border-bottom:1px solid var(--bd);background:var(--cd)}' +
      '.cc-t{flex:1;line-height:1.15}.cc-t small{color:var(--mu);font-size:12px;letter-spacing:.06em;text-transform:uppercase}.cc-ib{border:1px solid var(--bd);background:transparent;color:var(--tx);border-radius:10px;width:42px;height:42px;font-size:20px}' +
      '#cc-main{flex:1;overflow:auto;padding:14px 14px 90px;-webkit-overflow-scrolling:touch}.cc-tabs{position:absolute;left:0;right:0;bottom:0;display:flex;background:var(--cd);border-top:1px solid var(--bd);padding:6px 4px calc(6px + env(safe-area-inset-bottom))}' +
      '.cc-tabs button{flex:1;border:0;background:transparent;color:var(--mu);font-size:11px;display:flex;flex-direction:column;align-items:center;gap:2px;padding:4px 0}.cc-tabs button span{font-size:21px}.cc-tabs button.on{color:var(--ac);font-weight:600}' +
      '.cc-tabs button.mid{margin-top:-22px}.cc-tabs button.mid span{background:var(--ac);color:#111;width:54px;height:54px;border-radius:50%;display:grid;place-items:center;box-shadow:0 4px 14px #0006}' +
      '.cc-hi{margin:4px 0 0;font-size:24px}.cc-sub,.cc-mut{color:var(--mu);margin:2px 0 10px;font-size:14px}.cc-card{background:var(--cd);border:1px solid var(--bd);border-radius:14px;padding:12px 14px;margin:12px 0}.cc-card h3{margin:0 0 6px;font-size:13px;letter-spacing:.07em;text-transform:uppercase;color:var(--ac)}' +
      '.cc-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:12px 0}.cc-tile{border:1px solid var(--bd);background:var(--cd);color:var(--tx);border-radius:14px;padding:14px 4px;display:flex;flex-direction:column;align-items:center;gap:4px;font-size:13px}.cc-tile span{font-size:26px}' +
      '.cc-ask{display:flex;gap:8px;margin:10px 0}.cc-ask input,#cc input,#cc textarea,#cc select{width:100%;padding:11px 12px;border-radius:12px;border:1px solid var(--bd);background:var(--cd);color:var(--tx);font:inherit}.cc-ask button,.cc-b1{background:var(--ac);color:#111;border:0;border-radius:12px;padding:11px 16px;font-weight:600}' +
      '.cc-b2{background:transparent;color:var(--tx);border:1px solid var(--bd);border-radius:12px;padding:11px 16px}.cc-row{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap}.cc-row>*{flex:1}' +
      '.cc-li{display:flex;gap:10px;align-items:center;padding:10px 4px;border-bottom:1px solid var(--bd);width:100%;background:none;border-left:0;border-right:0;border-top:0;color:var(--tx);text-align:left}.cc-li:last-child{border-bottom:0}.cc-li .i{font-size:22px;width:34px;text-align:center}.cc-li .m{flex:1;min-width:0}.cc-li b{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.cc-li small{color:var(--mu)}' +
      '.cc-sh{position:absolute;inset:0;background:#0009;display:flex;align-items:flex-end;z-index:5}.cc-shb{background:var(--cd);width:100%;padding:16px;border-radius:18px 18px 0 0;max-height:88%;overflow:auto}.cc-shb label{display:block;margin:8px 0;font-size:13px;color:var(--mu)}.cc-shb label input,.cc-shb label textarea{margin-top:4px}' +
      '.cc-chip{display:inline-block;border:1px solid var(--bd);border-radius:20px;padding:3px 10px;font-size:12px;color:var(--mu);margin:2px}.cc-dot{width:12px;height:12px;border-radius:50%;display:inline-block;margin-right:6px;vertical-align:middle}' +
      '.cc-bar{display:flex;gap:8px;align-items:center;margin:4px 0 10px}.cc-bar h2{flex:1;margin:0;font-size:20px}.cc-pre{white-space:pre-wrap;word-break:break-word}.cc-ac{display:inline-block;width:30px;height:30px;border-radius:50%;border:2px solid var(--bd);margin:3px}.cc-ac.on{border-color:var(--tx)}' +
      '.cc-pv h1{font-size:19px}.cc-pv h2{font-size:13px;margin:14px 0 4px;color:var(--ac);text-transform:uppercase;letter-spacing:.06em}.cc-pv table{width:100%;border-collapse:collapse;font-size:14px}.cc-pv td,.cc-pv th{border:1px solid var(--bd);padding:5px 7px;text-align:left}' +
      '.cc-rec{text-align:center;padding:24px 0}.cc-rec .t{font-size:44px;font-variant-numeric:tabular-nums}.cc-big{width:92px;height:92px;border-radius:50%;border:0;background:#d6403a;color:#fff;font-size:34px;box-shadow:0 0 0 8px #d6403a33}.cc-big.st{border-radius:18px}';
    document.head.appendChild(s);
  }
  function root() {
    var r = $('#cc'); if (r) { r.hidden = false; return r; }
    css(); r = document.createElement('div'); r.id = 'cc'; document.body.appendChild(r);
    r.addEventListener('click', function (e) { var b = e.target.closest && e.target.closest('[data-a]'); if (!b) return; var n = b.dataset.a, i = n.indexOf(':'), k = i < 0 ? n : n.slice(0, i), a = i < 0 ? '' : n.slice(i + 1); if (ACT[k]) { try { ACT[k](a, b, e); } catch (x) { console.error(x); T('Action impossible'); } } });
    r.addEventListener('submit', function (e) { var n = e.target.dataset && e.target.dataset.f; if (n && FORM[n]) { e.preventDefault(); FORM[n](e.target); } });
    var inp = function (e) { var n = e.target.dataset && e.target.dataset.i; if (!n) return; var i = n.indexOf(':'), k = i < 0 ? n : n.slice(0, i); if (INP[k]) INP[k](i < 0 ? '' : n.slice(i + 1), e.target, e); };
    r.addEventListener('input', inp); r.addEventListener('change', inp);
    document.body.style.overflow = 'hidden'; return r;
  }
  function theme() { var r = $('#cc'); if (!r) return; var p = st().prefs; r.setAttribute('data-th', p.theme); r.style.setProperty('--ac', p.accent); }
  function shell() {
    var r = root(); theme();
    if (!$('#cc-main', r)) r.innerHTML = '<div class="cc-h"><button class="cc-ib" data-a="close" title="Retour au Cahier">📓</button><div class="cc-t"><b id="cc-title">Carnet intelligent</b><br><small>Espace bureau</small></div><button class="cc-ib" data-a="go:reglages" title="Réglages">⚙️</button></div><main id="cc-main"></main>' +
      '<nav class="cc-tabs">' + TABS.map(function (t, i) { return '<button data-a="go:' + t[0] + '" data-t="' + t[0] + '" class="' + (i === 2 ? 'mid' : '') + '"><span>' + t[1] + '</span>' + t[2] + '</button>'; }).join('') + '</nav>';
    return r;
  }
  CC.go = function (v, a, noHist) {
    shell(); if (!noHist && cur.v !== v) HIST.push(cur); cur = { v: v, a: a || '' }; var el = $('#cc-main');
    Array.prototype.forEach.call(document.querySelectorAll('.cc-tabs button'), function (b) { b.classList.toggle('on', b.dataset.t === v); });
    el.scrollTop = 0; (VIEWS[v] || VIEWS.accueil)(el, a || '');
  };
  CC.refresh = function () { CC.go(cur.v, cur.a, true); };
  CC.back = function () { var h = HIST.pop(); if (h) CC.go(h.v, h.a, true); else CC.go('accueil', '', true); };
  CC.close = function () { var r = $('#cc'); if (r) r.hidden = true; document.body.style.overflow = ''; if (typeof window.home === 'function') { try { window.home(); } catch (e) {} } };
  ACT.close = function () { CC.close(); };
  ACT.go = function (a) { var p = a.split(':'); CC.go(p[0], p.slice(1).join(':')); };
  ACT.back = function () { CC.back(); };

  /* ---------- Ouverture et accès ---------- */
  CC.open = async function () {
    if (!logged()) { T('Connectez-vous pour utiliser le Carnet intelligent'); if (typeof window.menu === 'function') window.menu(); return; }
    var r = root(); CC.load(); theme(); r.innerHTML = '<div style="margin:auto;text-align:center;color:var(--mu)">Ouverture du carnet…</div>';
    var a = await CC.acces();
    if (CC.ADMIN_ONLY && !a.admin) { r.hidden = true; document.body.style.overflow = ''; return T('Le Carnet intelligent sera bientôt disponible.'); }
    if (!a.actif) { CC.access = a; r.innerHTML = ''; shell(); return CC.go('paywall', '', true); }
    CC.access = a; await CC.pull(); r.innerHTML = ''; shell(); theme(); CC.go('accueil', '', true); if (CC.armReminders) CC.armReminders();
  };
  window.carnetOpen = function () { return CC.open(); };
  window.carnetGate = function () { return CC.open(); };

  VIEWS.paywall = function (el) {
    var a = CC.access || {}; var msg = a.raison === 'reseau' ? 'Connexion indisponible : impossible de vérifier votre abonnement au Carnet.' : (a.acces_jusqu ? 'Votre abonnement au Carnet a pris fin le ' + CC.fdate(a.acces_jusqu) + '.' : 'Le Carnet intelligent est un espace payant, distinct du Cahier.');
    el.innerHTML = '<div class="cc-card" style="text-align:center;margin-top:30px"><div style="font-size:46px">💼</div><h2>Carnet intelligent</h2><p class="cc-mut">' + esc(msg) + '</p>' +
      '<p style="text-align:left;font-size:14px">• Dossiers classés avec ordre<br>• Audio → texte → résumé → PV structuré<br>• Agenda avec rappels · Calculatrice · Devises · Dictionnaire<br>• « Demande à ton carnet »</p>' +
      '<p class="cc-mut">Même tarif que le Cahier : mensuel, trimestriel ou annuel.</p><div class="cc-row"><button class="cc-b2" data-a="close">‹ Cahier</button>' + (a.raison === 'reseau' ? '<button class="cc-b1" data-a="retry">Réessayer</button>' : '<button class="cc-b1" data-a="subscribe">S’abonner au Carnet</button>') + '</div></div>';
  };
  ACT.retry = function () { CC.open(); };
  ACT.subscribe = function () { $('#cc').hidden = true; document.body.style.overflow = ''; if (CC.choisirEspace) CC.choisirEspace('carnet'); else T('Paiement indisponible'); };

  /* ---------- Accueil ---------- */
  var greet = function () { var h = new Date().getHours(); return h < 5 ? 'Bonsoir' : h < 18 ? 'Bonjour' : 'Bonsoir'; };
  var DI = { note: '📝', audio: '🎙️', pv: '📄', recu: '📥' };
  CC.docLine = function (d) {
    var dos = st().dos.filter(function (x) { return x.id === d.dos; })[0];
    return '<button class="cc-li" data-a="doc:' + d.id + '"><span class="i">' + (DI[d.t] || '📝') + '</span><span class="m"><b>' + (d.epi ? '⭐ ' : '') + esc(d.titre || 'Sans titre') + '</b><small>' + (dos ? esc(dos.nom) + ' · ' : '') + CC.fdate(d.maj || d.cre) + '</small></span></button>';
  };
  VIEWS.accueil = function (el) {
    var s = st(), p = s.prefs, nx = CC.nextEvents ? CC.nextEvents(3) : [];
    var rec = s.docs.slice().sort(function (a, b) { return (b.maj || 0) - (a.maj || 0); }).slice(0, 4);
    el.innerHTML = '<h2 class="cc-hi">' + greet() + (p.nom ? ', ' + esc(p.nom) : '') + '</h2><p class="cc-sub">' + new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) + '</p>' +
      '<form class="cc-ask" data-f="ask"><input id="cc-q" placeholder="Demande à ton carnet…" enterkeyhint="search" autocomplete="off"><button>➜</button></form>' +
      '<section class="cc-card"><h3>À venir</h3>' + (nx.length ? nx.map(CC.evLine).join('') : '<p class="cc-mut" style="margin:0">Rien de prévu. Ajoutez un rendez-vous dans l’agenda.</p>') + '</section>' +
      '<div class="cc-grid">' + p.tiles.filter(function (k) { return TILES[k]; }).map(function (k) { var t = TILES[k]; return '<button class="cc-tile" data-a="' + t[2] + '"><span>' + t[0] + '</span>' + t[1] + '</button>'; }).join('') + '</div>' +
      (rec.length ? '<section class="cc-card"><h3>Récents</h3>' + rec.map(CC.docLine).join('') + '</section>' : '');
  };
  CC.form('ask', function (f) { var q = $('#cc-q').value.trim(); if (!q) return; CC.go('demande', q); });

  /* ---------- Dossiers et documents ---------- */
  var cnt = function (id) { return st().docs.filter(function (d) { return d.dos === id; }).length; };
  VIEWS.dossiers = function (el, q) {
    var s = st(); q = q || '';
    el.innerHTML = '<div class="cc-bar"><h2>Dossiers</h2><button class="cc-b1" data-a="newdos">＋ Dossier</button></div><input data-i="sq" placeholder="Rechercher dans tout le carnet…" value="' + esc(q) + '"><div id="cc-dl"></div>';
    CC.listDos();
  };
  CC.listDos = function () {
    var s = st(), q = (($('[data-i=sq]') || {}).value || '').trim().toLowerCase(), o = $('#cc-dl'); if (!o) return;
    if (q) {
      var r = s.docs.filter(function (d) { return ((d.titre || '') + ' ' + (d.txt || '') + ' ' + (d.res || '')).toLowerCase().indexOf(q) >= 0; });
      o.innerHTML = '<section class="cc-card">' + (r.map(CC.docLine).join('') || '<p class="cc-mut" style="margin:0">Aucun résultat.</p>') + '</section>'; return;
    }
    o.innerHTML = '<section class="cc-card">' + s.dos.map(function (d, i) {
      return '<div style="display:flex;align-items:center"><button class="cc-li" style="flex:1" data-a="dos:' + d.id + '"><span class="i">' + esc(d.ico || '📁') + '</span><span class="m"><b><i class="cc-dot" style="background:' + esc(d.col || '#888') + '"></i>' + esc(d.nom) + '</b><small>' + cnt(d.id) + ' document(s)</small></span></button>' +
        (i > 0 ? '<button class="cc-ib" style="width:34px;height:34px;font-size:14px" data-a="up:' + d.id + '">▲</button>' : '') + (i < s.dos.length - 1 ? '<button class="cc-ib" style="width:34px;height:34px;font-size:14px;margin-left:4px" data-a="dn:' + d.id + '">▼</button>' : '') + '</div>';
    }).join('') + '</section>';
  };
  CC.inp('sq', function () { CC.listDos(); });
  var COLS = ['#c9a24b', '#3f8f6b', '#4a7fc1', '#b5533c', '#8a5fb5', '#6b7a8f'];
  CC.act('newdos', function () {
    CC.sheet({ t: 'Nouveau dossier', f: [{ k: 'nom', l: 'Nom du dossier', ph: 'Ex. Réunions du conseil' }, { k: 'ico', l: 'Icône (un emoji)', v: '📁' }], ok: 'Créer' }, function (v) {
      if (!v.nom.trim()) return; var s = st(); s.dos.push({ id: uid(), nom: v.nom.trim().slice(0, 60), ico: (v.ico || '📁').trim().slice(0, 4), col: COLS[s.dos.length % COLS.length] }); CC.save(); CC.refresh();
    });
  });
  var mv = function (id, d) { var a = st().dos, i = a.findIndex(function (x) { return x.id === id; }), j = i + d; if (i < 0 || j < 0 || j >= a.length) return; var t = a[i]; a[i] = a[j]; a[j] = t; CC.save(); CC.listDos(); };
  CC.act('up', function (id) { mv(id, -1); }); CC.act('dn', function (id) { mv(id, 1); });
  VIEWS.dos = function (el, id) {
    var s = st(), d = s.dos.filter(function (x) { return x.id === id; })[0]; if (!d) return CC.go('dossiers', '', true);
    var l = s.docs.filter(function (x) { return x.dos === id; }).sort(function (a, b) { return (b.epi || 0) - (a.epi || 0) || (b.maj || 0) - (a.maj || 0); });
    el.innerHTML = '<div class="cc-bar"><button class="cc-ib" data-a="back">‹</button><h2>' + esc(d.ico) + ' ' + esc(d.nom) + '</h2>' + (id !== 'inbox' ? '<button class="cc-ib" data-a="editdos:' + id + '">✏️</button>' : '') + '</div>' +
      '<div class="cc-row" style="margin-bottom:10px"><button class="cc-b1" data-a="newnote:' + id + '">📝 Note</button><button class="cc-b2" data-a="go:audio:' + id + '">🎙️ Audio</button></div><section class="cc-card">' + (l.map(CC.docLine).join('') || '<p class="cc-mut" style="margin:0">Dossier vide.</p>') + '</section>';
  };
  CC.act('dos', function (id) { CC.go('dos', id); });
  CC.act('editdos', function (id) {
    var s = st(), d = s.dos.filter(function (x) { return x.id === id; })[0]; if (!d) return;
    CC.sheet({ t: 'Modifier le dossier', p: 'Pour supprimer, videz le nom. Les documents seront déplacés dans la boîte de réception.', f: [{ k: 'nom', l: 'Nom', v: d.nom }, { k: 'ico', l: 'Icône', v: d.ico }], ok: 'Enregistrer' }, function (v) {
      if (!v.nom.trim()) { if (!confirm('Supprimer ce dossier ?')) return; s.docs.forEach(function (x) { if (x.dos === id) x.dos = 'inbox'; }); s.dos = s.dos.filter(function (x) { return x.id !== id; }); CC.save(); return CC.go('dossiers', '', true); }
      d.nom = v.nom.trim().slice(0, 60); d.ico = (v.ico || '📁').trim().slice(0, 4); CC.save(); CC.refresh();
    });
  });
  CC.newDoc = function (t, dos, extra) { var s = st(), n = Date.now(), d = Object.assign({ id: uid(), dos: dos || 'inbox', t: t, titre: '', txt: '', cre: n, maj: n, epi: 0 }, extra || {}); s.docs.unshift(d); CC.save(); return d; };
  CC.act('newnote', function (dos) { var d = CC.newDoc('note', dos); CC.go('doc', d.id); });
  CC.act('doc', function (id) { CC.go('doc', id); });
  CC.docExtras = CC.docExtras || {};
  /* Nettoyage d'un HTML reçu d'un tiers : liste blanche de balises, aucun attribut, aucun script. */
  CC.clean = function (html) {
    var OK = { H1: 1, H2: 1, H3: 1, P: 1, UL: 1, OL: 1, LI: 1, TABLE: 1, TBODY: 1, TR: 1, TD: 1, TH: 1, B: 1, STRONG: 1, I: 1, EM: 1, BR: 1, SMALL: 1, DIV: 1, SPAN: 1 };
    var doc = new DOMParser().parseFromString('<body>' + String(html || '') + '</body>', 'text/html');
    (function walk(n) {
      Array.prototype.slice.call(n.childNodes).forEach(function (c) {
        if (c.nodeType === 3) return; if (c.nodeType !== 1) { n.removeChild(c); return; }
        if (!OK[c.tagName]) { n.removeChild(c); return; }
        Array.prototype.slice.call(c.attributes).forEach(function (a) { c.removeAttribute(a.name); }); walk(c);
      });
    })(doc.body);
    return doc.body.innerHTML.slice(0, 150000);
  };
  CC.plain = function (html) { var d = new DOMParser().parseFromString('<body>' + String(html || '') + '</body>', 'text/html'); return (d.body.textContent || '').replace(/\s+\n/g, '\n').trim(); };
  CC.docExtras.recu = function (d, el) { if (el) el.innerHTML = '<section class="cc-card cc-pv">' + (d.h || '') + '</section>'; };
  VIEWS.doc = function (el, id) {
    var s = st(), d = s.docs.filter(function (x) { return x.id === id; })[0]; if (!d) return CC.go('dossiers', '', true);
    el.innerHTML = '<div class="cc-bar"><button class="cc-ib" data-a="back">‹</button><h2>' + (DI[d.t] || '') + ' ' + (d.t === 'pv' ? 'Procès-verbal' : d.t === 'audio' ? 'Enregistrement' : 'Note') + '</h2><button class="cc-ib" data-a="pin:' + id + '">' + (d.epi ? '⭐' : '☆') + '</button><button class="cc-ib" data-a="deldoc:' + id + '">🗑️</button></div>' +
      '<input data-i="docf:' + id + ':titre" value="' + esc(d.titre) + '" placeholder="Titre" style="font-weight:600;font-size:18px">' +
      '<label class="cc-mut" style="display:block;margin:8px 0">Dossier <select data-i="docdos:' + id + '">' + s.dos.map(function (x) { return '<option value="' + x.id + '"' + (x.id === d.dos ? ' selected' : '') + '>' + esc(x.ico + ' ' + x.nom) + '</option>'; }).join('') + '</select></label>' +
      '<div id="cc-ex"></div>' + (d.t === 'note' ? '<textarea data-i="docf:' + id + ':txt" rows="14" placeholder="Écrivez ici…">' + esc(d.txt) + '</textarea>' : '') +
      '<div class="cc-row"><button class="cc-b2" data-a="send:' + id + '">📤 Envoyer</button><button class="cc-b2" data-a="print:' + id + '">🖨️ Imprimer / PDF</button><button class="cc-b2" data-a="word:' + id + '">📄 Word</button></div>';
    if (CC.docExtras[d.t]) CC.docExtras[d.t](d, $('#cc-ex'));
  };
  CC.inp('docf', function (a, el) { var p = a.split(':'), d = st().docs.filter(function (x) { return x.id === p[0]; })[0]; if (!d) return; d[p[1]] = el.value; d.maj = Date.now(); CC.save(); });
  CC.inp('docdos', function (id, el) { var d = st().docs.filter(function (x) { return x.id === id; })[0]; if (d) { d.dos = el.value; CC.save(); } });
  CC.act('pin', function (id) { var d = st().docs.filter(function (x) { return x.id === id; })[0]; if (d) { d.epi = d.epi ? 0 : 1; CC.save(); CC.refresh(); } });
  CC.act('deldoc', function (id) { if (!confirm('Supprimer ce document ?')) return; var s = st(); s.docs = s.docs.filter(function (x) { return x.id !== id; }); CC.save(); if (CC.delAudio) CC.delAudio(id); CC.back(); });
  /* Mise en forme d'un document pour l'envoi, l'impression et Word */
  CC.docHtml = function (d) {
    var p = st().prefs; if (d.t === 'pv' && d.pv && CC.pvHtml) return CC.pvHtml(d.pv, p); if (d.h) return d.h;
    var h = '<h1>' + esc(d.titre || 'Document') + '</h1><small>' + (p.org ? esc(p.org) + ' · ' : '') + CC.fdate(d.maj || d.cre) + '</small>';
    if (d.res) h += '<h2>Résumé</h2><p>' + esc(d.res).replace(/\n/g, '<br>') + '</p>';
    return h + '<h2>' + (d.t === 'audio' ? 'Transcription' : 'Contenu') + '</h2><p>' + esc(d.txt || '').replace(/\n/g, '<br>') + '</p>';
  };
  CC.act('print', function (id) { var d = st().docs.filter(function (x) { return x.id === id; })[0]; if (d) CC.print(CC.docHtml(d), d.titre || 'Document'); });
  CC.act('word', function (id) { var d = st().docs.filter(function (x) { return x.id === id; })[0]; if (d) CC.download((d.titre || 'document').replace(/[^\w\-]+/g, '_') + '.doc', 'application/msword', '<html><head><meta charset="utf-8"></head><body>' + CC.docHtml(d) + '</body></html>'); });
  /* Envoi à un responsable : arrive dans « Reçues » de son Cahier ou de son Carnet (table cn_partages existante) */
  CC.act('send', function (id) {
    var d = st().docs.filter(function (x) { return x.id === id; })[0]; if (!d) return;
    CC.sheet({ t: 'Envoyer à un responsable', p: 'Il le recevra dans « Reçues » de son Cahier ou de son Carnet. Il doit avoir un compte avec cette adresse e-mail.', f: [{ k: 'to', l: 'Adresse e-mail du responsable', type: 'email', v: st().prefs.resp }], ok: 'Envoyer' }, async function (v) {
      var to = v.to.trim().toLowerCase(); if (!/^\S+@\S+\.\S+$/.test(to)) return T('E-mail invalide'); if (to === email()) return T('C’est votre propre adresse');
      try {
        await tok(); await api('/rest/v1/cn_partages', { m: 'POST', h: { Prefer: 'return=minimal' }, b: { vers_email: to, titre: (d.t === 'pv' ? 'PV · ' : '') + (d.titre || 'Document'), chap: d.t === 'pv' ? 'Procès-verbal' : '', sujet: 'Carnet intelligent', html: CC.docHtml(d).slice(0, 150000) } });
        st().prefs.resp = to; CC.save(); T('Envoyé à ' + to);
      } catch (e) { T(e && e.message === 'limite_envois' ? 'Limite d’envois atteinte pour aujourd’hui' : 'Envoi impossible (hors ligne, adresse inconnue ou compte non validé)'); }
    });
  });

  /* ---------- Réglages et personnalisation ---------- */
  VIEWS.reglages = function (el) {
    var s = st(), p = s.prefs, a = CC.access || {};
    var order = p.tiles.concat(Object.keys(TILES).filter(function (k) { return p.tiles.indexOf(k) < 0; }));
    el.innerHTML = '<div class="cc-bar"><button class="cc-ib" data-a="back">‹</button><h2>Réglages</h2></div>' +
      '<section class="cc-card"><h3>Profil (utilisé dans les PV)</h3><label class="cc-mut">Votre nom<input data-i="pf:nom" value="' + esc(p.nom) + '"></label><label class="cc-mut">Organisation (église, service…)<input data-i="pf:org" value="' + esc(p.org) + '"></label><label class="cc-mut">Responsable par défaut (e-mail)<input data-i="pf:resp" type="email" value="' + esc(p.resp) + '"></label></section>' +
      '<section class="cc-card"><h3>Apparence</h3><div class="cc-row">' + ['nuit', 'jour', 'papier'].map(function (t) { return '<button class="' + (p.theme === t ? 'cc-b1' : 'cc-b2') + '" data-a="theme:' + t + '">' + t[0].toUpperCase() + t.slice(1) + '</button>'; }).join('') + '</div><p style="margin:10px 0 0">' +
      ['#c9a24b', '#3f8f6b', '#4a7fc1', '#c4553f', '#8a5fb5', '#d98a2b'].map(function (c) { return '<button class="cc-ac' + (p.accent === c ? ' on' : '') + '" style="background:' + c + '" data-a="accent:' + c + '" aria-label="Couleur"></button>'; }).join('') + '</p></section>' +
      '<section class="cc-card"><h3>Accueil : tuiles</h3>' + order.map(function (k, i) {
        var on = p.tiles.indexOf(k) >= 0, t = TILES[k];
        return '<div style="display:flex;align-items:center;gap:6px;padding:4px 0"><label style="flex:1;display:flex;gap:8px;align-items:center;margin:0;color:var(--tx)"><input type="checkbox" style="width:auto" data-i="tile:' + k + '"' + (on ? ' checked' : '') + '>' + t[0] + ' ' + t[1] + '</label>' + (on ? '<button class="cc-ib" style="width:34px;height:34px;font-size:13px" data-a="tup:' + k + '">▲</button>' : '') + '</div>';
      }).join('') + '</section>' +
      '<section class="cc-card"><h3>Sauvegarde</h3><p class="cc-mut" style="margin:0 0 8px">Textes, transcriptions et agenda sont sauvegardés en ligne. Les fichiers audio restent sur cet appareil.</p><div class="cc-row"><button class="cc-b2" data-a="savecloud">☁️ Sauvegarder</button><button class="cc-b2" data-a="restore">⬇️ Restaurer</button></div><div class="cc-row"><button class="cc-b2" data-a="export">Exporter (fichier)</button></div></section>' +
      '<section class="cc-card"><h3>Abonnement Carnet</h3><p style="margin:0 0 8px">' + (a.admin ? 'Accès administrateur.' : a.acces_jusqu ? 'Actif jusqu’au ' + CC.fdate(a.acces_jusqu) + '.' : 'Actif.') + '</p><button class="cc-b2" data-a="subscribe">Renouveler / prolonger</button></section>';
  };
  CC.inp('pf', function (k, el) { st().prefs[k] = el.value.trim(); CC.save(); });
  CC.inp('tile', function (k, el) { var t = st().prefs.tiles, i = t.indexOf(k); if (el.checked && i < 0) t.push(k); if (!el.checked && i >= 0) t.splice(i, 1); CC.save(); CC.refresh(); });
  CC.act('tup', function (k) { var t = st().prefs.tiles, i = t.indexOf(k); if (i > 0) { t.splice(i, 1); t.splice(i - 1, 0, k); CC.save(); CC.refresh(); } });
  CC.act('theme', function (t) { st().prefs.theme = t; CC.save(); theme(); CC.refresh(); });
  CC.act('accent', function (c) { st().prefs.accent = c; CC.save(); theme(); CC.refresh(); });
  CC.act('savecloud', async function () { T((await CC.push()) ? 'Carnet sauvegardé en ligne' : 'Sauvegarde impossible (hors ligne ?)'); });
  CC.act('restore', async function () { if (!confirm('Remplacer le carnet de cet appareil par la sauvegarde en ligne ?')) return; T((await CC.pull(true)) ? 'Carnet restauré' : 'Aucune sauvegarde trouvée'); CC.refresh(); });
  CC.act('export', function () { CC.download('carnet-' + new Date().toISOString().slice(0, 10) + '.json', 'application/json', JSON.stringify(st())); });
  window.addEventListener('online', function () { if ($('#cc') && !$('#cc').hidden) CC.push(); });
})();
