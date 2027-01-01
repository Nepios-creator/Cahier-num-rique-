/* Boutique des packs Nova (Examen, Audio & scan), en francs ou en dollars. */
(function () {
  'use strict';
  if (window.cnPacks) return;
  var PACKS = {
    examen: [['x1', 1800, ['3 révisions', '3 examens simulés']], ['x2', 4400, ['12 révisions', '6 examens simulés'], 'Populaire'], ['x3', 8600, ['23 révisions', '12 examens simulés']]],
    audio: [['y1', 2100, ['4 h de transcription audio', '15 scans de pages']], ['y2', 4900, ['10 h de transcription audio', '25 scans de pages'], 'Populaire'], ['y3', 10200, ['21 h de transcription audio', '50 scans de pages']]]
  };
  var MOYENS = { CDF: ['AIRTEL_MONEY_DRC_CDF', 'MPESA_DRC_CDF', 'ORANGE_MONEY_DRC_CDF'], USD: ['AIRTEL_MONEY_DRC', 'MPESA_DRC', 'ORANGE_MONEY_DRC'] };
  var ERR = { nova_requis: 'Les packs sont réservés aux abonnés Nova actifs.', telephone_invalide: 'Numéro invalide (exemple : +243812345678).', trop_de_demandes: 'Patientez une minute puis réessayez.' };
  function prix(c, dv) { return dv === 'USD' ? (Math.ceil(c / 2250 * 100) / 100).toFixed(2).replace('.', ',') + ' $' : String(c).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' FC'; }
  var css = document.createElement('style');
  css.textContent = '#nova-packs{position:fixed;inset:0;z-index:99998;background:linear-gradient(180deg,#e0e0fb,#e6f4f4);color:#111827;overflow:auto;padding:20px;font:15px system-ui}' +
    '#nova-packs .w{max-width:420px;margin:0 auto 40px}#nova-packs h2{font:700 30px Georgia,serif;margin:8px 0}' +
    '#nova-packs .seg{display:flex;gap:5px;background:#fff;border-radius:999px;padding:5px;margin:0 0 10px}#nova-packs .seg button{flex:1;border:0;border-radius:999px;padding:11px;background:none;color:#111827;font:700 14px system-ui}' +
    '#nova-packs .seg button.on{background:linear-gradient(135deg,#6366f1,#8b5cf6);color:#fff}#nova-packs input,#nova-packs select{width:100%;box-sizing:border-box;border:1px solid #d1d5db;border-radius:14px;padding:13px;margin:0 0 10px;background:#fff;color:#111827;font:15px system-ui}' +
    '#nova-packs .c{background:#fff;border-radius:24px;padding:20px;margin:0 0 14px;box-shadow:0 10px 30px rgba(15,23,42,.09)}#nova-packs .c b{font:800 28px system-ui}#nova-packs .tag{float:right;background:#ede9fe;color:#6d28d9;border-radius:999px;padding:5px 11px;font:700 12px system-ui}' +
    '#nova-packs .buy{width:100%;border:0;border-radius:14px;padding:14px;background:#111827;color:#fff;font:700 15px system-ui}#nova-packs .fin{position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:28px;color:#fff;background:linear-gradient(160deg,#059669,#0f766e)}';
  document.head.appendChild(css);

  window.cnPacks = function () {
    if (document.getElementById('nova-packs')) return;
    var dv = 'CDF', type = 'examen', d = document.createElement('div'); d.id = 'nova-packs';
    d.innerHTML = '<div class="w"><button type="button" data-x style="border:0;background:none;color:#4f46e5;font:600 15px system-ui;padding:8px 0">← Retour</button><h2>Recharger mon cahier</h2>' +
      '<p style="color:#6b7280">Crédits en plus de votre abonnement Nova, valables 90 jours.</p>' +
      '<div class="seg"><button type="button" data-t="examen">Examen</button><button type="button" data-t="audio">Audio &amp; scan</button></div>' +
      '<div class="seg"><button type="button" data-d="CDF">Francs (FC)</button><button type="button" data-d="USD">Dollars ($)</button></div>' +
      '<input data-tel type="tel" placeholder="Numéro mobile money : +243…"><select data-m><option value="0">Airtel Money</option><option value="1">M-Pesa</option><option value="2">Orange Money</option></select>' +
      '<p data-info style="font-weight:600;min-height:20px"></p><div data-l></div><p style="color:#6b7280">Taux : 1 $ = 2 250 FC.</p></div>';
    document.body.appendChild(d);
    var q = function (s) { return d.querySelector(s); }, info = q('[data-info]'), suivi = 0;
    function dessiner() {
      Array.prototype.forEach.call(d.querySelectorAll('[data-t],[data-d]'), function (e) { e.className = (e.getAttribute('data-t') === type || e.getAttribute('data-d') === dv) ? 'on' : ''; });
      q('[data-l]').innerHTML = PACKS[type].map(function (p, i) {
        return '<div class="c">' + (p[3] ? '<span class="tag">' + p[3] + '</span>' : '') + '<b>' + prix(p[1], dv) + '</b><p>' + p[2].map(function (x) { return '✓ ' + x; }).join('<br>') + '</p><button type="button" class="buy" data-i="' + i + '">Acheter</button></div>';
      }).join('');
    }
    function reussi(ok, p) {
      var f = document.createElement('div'); f.className = 'fin';
      if (!ok) f.style.background = '#b91c1c';
      f.innerHTML = '<div style="width:130px;height:130px;border-radius:50%;background:#fff;color:' + (ok ? '#059669' : '#b91c1c') + ';font:800 74px/130px system-ui">' + (ok ? '✓' : '✕') + '</div><h2>' + (ok ? 'Très bien !' : 'Paiement non abouti') + '</h2><p>' + (ok ? p[2].join(' et ') + ' ajoutés à votre cahier.' : 'Aucun crédit n’a été ajouté.') + '</p><button type="button" class="buy" style="max-width:240px;background:#fff;color:#111827">Continuer</button>';
      f.querySelector('button').onclick = function () { d.remove(); };
      d.appendChild(f);
    }
    d.onclick = function (ev) {
      var b = ev.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-x')) { clearInterval(suivi); d.remove(); return; }
      if (b.hasAttribute('data-t')) { type = b.getAttribute('data-t'); dessiner(); return; }
      if (b.hasAttribute('data-d')) { dv = b.getAttribute('data-d'); dessiner(); return; }
      if (!b.hasAttribute('data-i')) return;
      var p = PACKS[type][+b.getAttribute('data-i')], base, h;
      try { base = SB; h = { apikey: KEY, Authorization: 'Bearer ' + D.s.access_token, 'Content-Type': 'application/json' }; } catch (e) { info.textContent = 'Connectez-vous d’abord à votre cahier.'; return; }
      var tel = q('[data-tel]').value.replace(/[^\d+]/g, '');
      if (!/^\+[1-9]\d{7,14}$/.test(tel)) { info.textContent = ERR.telephone_invalide; return; }
      b.disabled = true; info.textContent = 'Envoi de la demande…';
      fetch(base + '/functions/v1/cn-fondeka-checkout', { method: 'POST', headers: h, body: JSON.stringify({ plan: p[0], phone: tel, method: MOYENS[dv][+q('[data-m]').value] }) })
        .then(function (r) { return r.json(); }).then(function (j) {
          if (!j.order_reference) { info.textContent = ERR[j.error] || 'Paiement impossible pour le moment.'; b.disabled = false; return; }
          info.textContent = 'Validez sur votre téléphone, puis patientez ici…';
          var n = 0; clearInterval(suivi);
          suivi = setInterval(function () {
            if (++n > 60) { clearInterval(suivi); info.textContent = 'Confirmation en attente. Les crédits arriveront après validation.'; return; }
            fetch(base + '/rest/v1/rpc/cn_mon_paiement', { method: 'POST', headers: h, body: JSON.stringify({ p_order: j.order_reference }) })
              .then(function (r) { return r.json(); }).then(function (s) {
                if (suivi && (s === 'completed' || s === 'failed')) { clearInterval(suivi); suivi = 0; info.textContent = ''; reussi(s === 'completed', p); }
              }).catch(function () {});
          }, 3000);
        }).catch(function () { info.textContent = 'Pas de connexion. Réessayez.'; b.disabled = false; });
    };
    dessiner();
  };

  /* Fenêtre « Limite Nova atteinte » : ajoute le bouton vers les packs. */
  new MutationObserver(function () {
    var l = document.getElementById('nova-lim');
    if (!l || l.querySelector('[data-voir]')) return;
    var p = l.querySelectorAll('p')[1]; if (p) p.textContent = 'Vous pouvez recharger avec un pack de crédits.';
    var b = document.createElement('button'); b.type = 'button'; b.setAttribute('data-voir', ''); b.textContent = 'Voir les packs';
    b.style.cssText = 'width:100%;border:0;border-radius:12px;padding:13px;margin:0 0 8px;background:#6366f1;color:#fff;font:700 15px system-ui';
    b.onclick = function () { l.remove(); window.cnPacks(); };
    var ok = l.querySelector('button'); ok.parentNode.insertBefore(b, ok);
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
