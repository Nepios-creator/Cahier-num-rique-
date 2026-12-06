/* cahier-demo.js — Comptes DÉMO (futurs ambassadeurs / managers). À charger EN DERNIER dans index.html.
   Principe de sécurité : ce module n'agit QUE si le serveur confirme (rpc cn_demo_statut) que le compte connecté est un compte démo actif.
   Pour tout autre compte (abonnés, ambassadeurs actuels, admin) il ne change rien : il passe la main aux fonctions d'origine.
   Un compte démo reste « en attente » côté serveur : il ne peut donc PAS utiliser les clés IA des abonnés. Son IA passe par la fonction cn-demo (clés DEMO_*). */
(function () {
  'use strict';
  var FN_DEMO = function () { return SB + '/functions/v1/cn-demo'; };
  var rpc = function (name, b) { return api('/rest/v1/rpc/' + name, { m: 'POST', b: b || {} }); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var fmt = function (t) { try { return new Date(t).toLocaleDateString('fr-FR'); } catch (e) { return ''; } };

  /* ---------- 1) Cahier d'exemple (local uniquement) ---------- */
  function exemple() {
    var n = Date.now(), H = 3600000, d = 86400000;
    function pg(i, chap, sujet, html, fav) { return { id: 'demo-p' + i, chap: chap, sujet: sujet, start: n - (6 - i) * d, end: n - (6 - i) * d + H, html: html, fav: !!fav, tags: ['démo'], u: n, d: 0, att: [], cpl: [] }; }
    return [
      { id: 'demo-c1', cours: 'Droit civil (exemple)', prof: 'Prof. Démo', color: '#6366f1', del: false, u: n, d: 0, pages: [
        pg(1, 'Chapitre 1', 'La personnalité juridique', '<p>La personnalité juridique est l’aptitude à être titulaire de droits et d’obligations. Elle commence à la naissance et prend fin au décès.</p>', true),
        pg(2, 'Chapitre 2', 'La capacité', '<p>La capacité de jouissance est l’aptitude à avoir des droits. La capacité d’exercice est l’aptitude à les exercer soi-même. Le mineur et l’incapable majeur ont une capacité d’exercice limitée.</p>'),
        pg(3, 'Chapitre 3', 'Le domicile', '<p>Le domicile d’une personne est le lieu de son principal établissement. Il détermine notamment la juridiction compétente.</p>')] },
      { id: 'demo-c2', cours: 'Économie générale (exemple)', prof: 'Prof. Démo', color: '#16a34a', del: false, u: n, d: 0, pages: [
        pg(4, 'Chapitre 1', 'Offre et demande', '<p>Le prix d’équilibre se fixe à l’intersection de l’offre et de la demande. Quand la demande augmente, le prix tend à monter.</p>', true),
        pg(5, 'Chapitre 2', 'L’inflation', '<p>L’inflation est la hausse générale et durable des prix. Elle réduit le pouvoir d’achat de la monnaie.</p>')] }
    ];
  }
  function seed(force) {
    var vide = !(D.c || []).filter(function (c) { return !c.del; }).length;
    if (force || vide) { D.c = exemple(); D.bk = 0; try { raw(); } catch (e) { } }
  }

  /* ---------- 2) Bandeau « Mode démo » ---------- */
  function bandeau() {
    if (document.getElementById('cndemo-bar')) return;
    var b = document.createElement('button');
    b.id = 'cndemo-bar'; b.type = 'button'; b.textContent = 'DÉMO';
    b.setAttribute('aria-label', 'Compte démo : détails dans le menu');
    b.style.cssText = 'position:fixed;top:env(safe-area-inset-top,0px);left:50%;transform:translateX(-50%);z-index:99999;width:auto;height:auto;min-height:0;margin:0;background:#1e1b4b;color:#a3e635;border:0;border-radius:0 0 8px 8px;padding:1px 8px;font:700 9px/12px system-ui,sans-serif;letter-spacing:.08em;opacity:.9';
    b.onclick = function () { try { window.menu(); } catch (e) { } };
    document.body.appendChild(b);
  }
  /* Détails du compte démo : dans le menu (⋯), pas dans un bandeau */
  var M0 = window.menu;
  if (typeof M0 === 'function') {
    window.menu = function () {
      var r = M0.apply(this, arguments);
      try {
        if (typeof D !== 'undefined' && D.demo) {
          var f = document.querySelector('.f');
          if (f && !f.querySelector('[data-cndemo]')) {
            var s = D.demo, d = document.createElement('div');
            d.setAttribute('data-cndemo', '1');
            d.style.cssText = 'border:1px solid var(--line);border-radius:14px;padding:12px;background:var(--card)';
            d.innerHTML = '<p style="margin:0 0 6px"><b>\ud83e\uddea Compte démo' + (s.role ? ' · ' + esc(s.role) : '') + '</b></p>'
              + '<p class="hint" style="margin:0 0 8px">Il vous reste ' + esc(s.jours_restants) + ' jour(s). Les notes de démonstration ne sont pas enregistrées en ligne et restent séparées de celles des clients. Limite : 25 demandes IA par jour.</p>'
              + '<button type="button" id="cndemo-reset">Réinitialiser la démo</button>';
            f.insertBefore(d, f.firstChild);
            document.getElementById('cndemo-reset').onclick = function () {
              if (!confirm('Remettre la démo à zéro (cahier d’exemple) ?')) return;
              seed(true); try { home(); } catch (e) { }
            };
          }
        }
      } catch (e) { }
      return r;
    };
  }
  function bandeauOld() {
    if (document.getElementById('cndemo-bar')) return;
    var s = D.demo || {}, b = document.createElement('div');
    b.id = 'cndemo-bar';
    b.style.cssText = 'position:fixed;left:0;right:0;top:0;z-index:99999;background:#1e1b4b;color:#a3e635;font:600 12px/1.3 system-ui,sans-serif;padding:calc(6px + env(safe-area-inset-top,0px)) 10px 6px;display:flex;gap:8px;align-items:center;justify-content:center;flex-wrap:wrap';
    b.innerHTML = '<span>MODE DÉMO · données non enregistrées · ' + esc(s.jours_restants) + ' j restants</span><button id="cndemo-reset" style="background:#a3e635;color:#1e1b4b;border:0;border-radius:8px;padding:3px 9px;font-weight:700">Réinitialiser la démo</button>';
    document.body.appendChild(b);
    var cs = document.createElement('style'); cs.id = 'cndemo-css';
    cs.textContent = 'header{top:calc(var(--cndh,0px) + env(safe-area-inset-top,0px))!important}.ed,#sc,#ak{top:var(--cndh,0px)!important}';
    document.head.appendChild(cs);
    var ajuste = function () { var h = b.offsetHeight || 34; document.documentElement.style.setProperty('--cndh', h + 'px'); document.body.style.paddingTop = h + 'px'; };
    ajuste(); setTimeout(ajuste, 300); setTimeout(ajuste, 1500);
    window.addEventListener('resize', ajuste);
    if (window.ResizeObserver) { try { new ResizeObserver(ajuste).observe(b); } catch (e) { } }
    document.getElementById('cndemo-reset').onclick = function () {
      if (!confirm('Remettre la démo à zéro (cahier d’exemple) ?')) return;
      seed(true); try { home(); } catch (e) { }
    };
  }

  /* ---------- 3) Entrée : débloquer UNIQUEMENT si le serveur confirme un compte démo actif ---------- */
  /* 2b) Statut demo mis en cache : evite que l'ecran d'abonnement s'affiche apres l'ouverture du cahier demo */
  function retirerBandeau() {
    var bb = document.getElementById('cndemo-bar'); if (bb) bb.remove();
    var cs = document.getElementById('cndemo-css'); if (cs) cs.remove();
    document.documentElement.style.removeProperty('--cndh'); document.body.style.paddingTop = '';
  }
  var ST0 = null;
  function statutDemo() {
    var k = (typeof D !== 'undefined' && D.s && D.s.email) || '';
    if (ST0 && ST0.k === k && Date.now() - ST0.t < 4000) return ST0.p;
    var p = tok().then(function () { return rpc('cn_demo_statut'); });
    ST0 = { k: k, t: Date.now(), p: p };
    p.catch(function () { if (ST0 && ST0.p === p) ST0 = null; });
    return p;
  }
  /* L'ecran « Activez votre Cahier » (v6wait) est dessine de facon asynchrone par d'autres modules (v45, v32) : pour un compte demo confirme par le serveur il n'est JAMAIS affiche. Tout autre compte : comportement d'origine. */
  var W0 = window.v6wait;
  if (typeof W0 === 'function') {
    window.v6wait = function () {
      var self = this, args = arguments;
      try { if (typeof D === 'undefined' || !D.s || D.stt === 'suspendu') return W0.apply(self, args); } catch (e) { return W0.apply(self, args); }
      return statutDemo().then(function (st) {
        if (st && (st.demo === true || st.desactive === true)) return;
        return W0.apply(self, args);
      }, function () { return W0.apply(self, args); });
    };
  }
  var G0 = window.v6gate;
  if (typeof G0 === 'function') {
    window.v6gate = async function () {
      var r = await G0.apply(this, arguments);
      try {
        if (typeof D === 'undefined' || !D.s) return r;
        if (D.ok) { if (D.demo) { D.demo = null; retirerBandeau(); } return r; }   // validé par le serveur : on ne touche à rien
        await tok();
        var st = await statutDemo();
        if (st && st.demo === true) {
          D.demo = st; D.stt = 'valide'; D.ok = 1; D.adm = false;         // déblocage LOCAL seulement (cn_profils reste en_attente)
          seed(false); raw(); bandeau(); home();
        } else if (st && st.desactive === true) {
          D.demo = null;
          app.innerHTML = '<p class=hint style="padding:60px 20px;text-align:center">Votre accès démo a été désactivé par l’administration.</p>';
        }
      } catch (e) { /* en cas de doute : comportement d'origine */ }
      return r;
    };
  }

  /* ---------- 4) Aucune sauvegarde en ligne pour un compte démo ---------- */
  var S0 = window.sync;
  if (typeof S0 === 'function') {
    window.sync = function () { if (typeof D !== 'undefined' && D.demo) return Promise.resolve(); return S0.apply(this, arguments); };
  }

  /* ---------- 5) IA : « Demande à ton cahier » via cn-demo (clés séparées) ; autres fonctions pas encore branchées ---------- */
  var C0 = window.cnxCall;
  if (typeof C0 === 'function') {
    window.cnxCall = async function (fn, body) {
      if (typeof D === 'undefined' || !D.demo) return C0.apply(this, arguments);
      var ACT = { 'cn-demande': 'demande', 'cn-cartes': 'cartes', 'cn-tfc': 'tfc', 'cn-langue': 'langue' };
      if (!ACT[fn]) return { error: 'demo_bientot' };
      if (!navigator.onLine) throw new Error('hors_ligne');
      await tok();
      var payload = body && body.peek ? { action: 'statut' } : Object.assign({}, body, { action: ACT[fn] });
      var r = await fetch(FN_DEMO(), { method: 'POST', headers: Object.assign({}, stH(), { 'Content-Type': 'application/json' }), body: JSON.stringify(payload) });
      var j = {}; try { j = await r.json(); } catch (e) { }
      if (!r.ok && !j.error) j.error = 'erreur_' + r.status;
      return j;
    };
  }
  var E0 = window.cnxErr;
  if (typeof E0 === 'function') {
    window.cnxErr = function (c) {
      var code = typeof c === 'string' ? c : (c && (c.code || c.message)) || '';
      if (code === 'ia_saturee' || code === 'no_key') return 'Le service IA est momentanément saturé. Réessayez dans une minute.';
      if (code === 'demo_bientot') return 'Cette fonction n’est pas encore disponible dans la démo.';
      if (code === 'demo_inactif') return 'Votre accès démo a expiré ou a été désactivé.';
      if (code === 'limite_atteinte' && typeof D !== 'undefined' && D.demo) return 'Limite de la démo atteinte pour aujourd’hui (25 demandes IA).';
      return E0.apply(this, arguments);
    };
  }

  /* ---------- 6) Écran administrateur : section « Comptes démo » (admin seulement) ---------- */
  var A0 = window.v6admin;
  if (typeof A0 === 'function') {
    window.v6admin = async function () {
      var r = await A0.apply(this, arguments);
      try { await rendreAdmin(); } catch (e) { }
      return r;
    };
  }
  async function rendreAdmin() {
    if (typeof D === 'undefined' || !D.adm) return;                       // rien pour les non-admin (et le serveur refuse de toute façon)
    var base = document.getElementById('v6a'); if (!base || !base.parentNode) return;
    var box = document.getElementById('cndemo'); if (!box) { box = document.createElement('div'); box.id = 'cndemo'; box.className = 'rs'; base.parentNode.insertBefore(box, base); }
    var comptes = await rpc('cn_admin_demo_liste'), attente = await rpc('cn_admin_demo_attente');
    var dt = box.querySelector('details'), ouvert = !!(dt && dt.open);
    var h = '<details id="cndemo-d"' + (ouvert ? ' open' : '') + '><summary style="cursor:pointer;font-weight:700;font-size:16px;margin:8px 0;padding:6px 0">🎬 Comptes démo (30 jours) <span class=hint style="font-weight:400">· ' + (comptes || []).length + ' actif(s) · ' + (attente || []).length + ' en attente</span></summary>';
    h += '<p class=hint>Ajouter un futur ambassadeur / manager (activé à sa première connexion) :</p>';
    h += '<div style="display:flex;gap:6px;flex-wrap:wrap"><input id="cndemo-mail" type="email" placeholder="e-mail" style="flex:1;min-width:160px"><select id="cndemo-role"><option value="ambassadeur">Ambassadeur</option><option value="manager">Manager</option></select><button class=ch id="cndemo-add">Ajouter</button></div>';
    h += '<div style="margin:8px 0;display:flex;gap:6px;flex-wrap:wrap"><button class=ch id="cndemo-renew-all">Renouveler 30 j (tous les actifs)</button><button class=ch id="cndemo-renew-sel">Renouveler 30 j (sélection)</button></div>';
    h += '<div id="cndemo-l">';
    (comptes || []).forEach(function (c) {
      var exp = new Date(c.expire_le) < new Date();
      h += '<div class=rs style="display:flex;gap:6px;align-items:center;flex-wrap:wrap"><input type=checkbox class="cndemo-sel" value="' + esc(c.user_id) + '"><b>' + esc(c.email) + '</b> <span class=hint>' + esc(c.role) + ' · ' + (c.desactive_par_admin ? 'DÉSACTIVÉ' : (exp ? 'expiré le ' : 'jusqu’au ') + fmt(c.expire_le)) + '</span><button class=ch data-off="' + (c.desactive_par_admin ? 0 : 1) + '" data-id="' + esc(c.user_id) + '">' + (c.desactive_par_admin ? 'Réactiver' : 'Désactiver') + '</button></div>';
    });
    (attente || []).forEach(function (a) { h += '<div class=rs><b>' + esc(a.email) + '</b> <span class=hint>' + esc(a.role) + ' · en attente de première connexion</span></div>'; });
    if (!(comptes || []).length && !(attente || []).length) h += '<p class=hint>Aucun compte démo pour l’instant.</p>';
    h += '</div></details>';
    box.innerHTML = h;
    var recharger = function () { rendreAdmin().catch(function () { }); };
    document.getElementById('cndemo-add').onclick = async function () {
      var m = document.getElementById('cndemo-mail').value.trim(); if (!m) return;
      try { await rpc('cn_admin_demo_ajouter', { p_email: m, p_role: document.getElementById('cndemo-role').value }); } catch (e) { alert('Échec de l’ajout.'); }
      recharger();
    };
    document.getElementById('cndemo-renew-all').onclick = async function () {
      if (!confirm('Renouveler de 30 jours TOUS les comptes démo actifs ?')) return;
      try { var n = await rpc('cn_admin_demo_renouveler', { p_ids: null }); alert(n + ' compte(s) renouvelé(s).'); } catch (e) { alert('Échec.'); }
      recharger();
    };
    document.getElementById('cndemo-renew-sel').onclick = async function () {
      var ids = [].map.call(box.querySelectorAll('.cndemo-sel:checked'), function (x) { return x.value; });
      if (!ids.length) { alert('Sélectionnez au moins un compte.'); return; }
      try { var n = await rpc('cn_admin_demo_renouveler', { p_ids: ids }); alert(n + ' compte(s) renouvelé(s).'); } catch (e) { alert('Échec.'); }
      recharger();
    };
    [].forEach.call(box.querySelectorAll('button[data-id]'), function (b) {
      b.onclick = async function () {
        try { await rpc('cn_admin_demo_desactiver', { p_id: b.getAttribute('data-id'), p_off: b.getAttribute('data-off') === '1' }); } catch (e) { alert('Échec.'); }
        recharger();
      };
    });
  }
})();
