/* Carnet intelligent : service client relié à ADG (équipe clientèle d'Answer Digital).
   Même circuit que le Cahier (adg-aide.js) avec le produit « Carnet intelligent ». Silencieux en cas d'erreur réseau. */
(function () {
  'use strict';
  var CC = window.CC; if (!CC || CC.aideOn) return; CC.aideOn = 1;
  var U = 'https://kearpnvypzztnnltmrpp.supabase.co', K = 'sb_publishable_whfpzyuXH1Qup_q2h5wPdg_QY9uKqpA', P = 'Carnet intelligent';
  var ls = function (k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {} return ''; };
  var E = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var email = function () { try { return String(D.s.email || '').toLowerCase(); } catch (e) { return ''; } };
  function rpc(fn, b) {
    return fetch(U + '/rest/v1/rpc/' + fn, { method: 'POST', headers: { apikey: K, 'Content-Type': 'application/json' }, body: JSON.stringify(b || {}) })
      .then(function (r) { return r.text().then(function (t) { var j; try { j = JSON.parse(t); } catch (e) { j = t; } if (!r.ok) throw new Error((j && j.message) || 'adg'); return j; }); });
  }
  var unread = 0;

  /* Utilisation (abonné vu par ADG) : une fois par jour, seulement quand le Carnet est ouvert */
  function touch() {
    var em = email(); if (!em || !document.getElementById('cc')) return;
    var k = 'adg-cn-use-' + em + new Date().toDateString(); if (ls(k)) return;
    rpc('bureau_touch_email', { p_product: P, p_email: em }).then(function () { ls(k, '1'); }).catch(function () {});
  }
  function poll() {
    var em = email(); if (!em) return;
    rpc('bureau_client_inbox', { p_product: P, p_email: em }).then(function (rows) {
      unread = (rows || []).filter(function (r) { return !r.read_at; }).length;
      var b = document.getElementById('cc-aide-b'); if (b) b.textContent = unread ? '💬 Contacter le service client ●' : '💬 Contacter le service client';
      if (unread) try { CC.toast('📩 L’équipe ADG vous a écrit (Réglages › Service client)'); } catch (e) {}
    }).catch(function () {});
  }
  setInterval(function () { touch(); }, 60000); setTimeout(function () { touch(); poll(); }, 5000); setInterval(poll, 90000);

  var PROBLEMS = [
    ['Je n’arrive pas à me connecter', 'Je n’arrive pas à me connecter à mon compte.'],
    ['Abonnement ou paiement', 'J’ai une question sur mon abonnement ou mon paiement.'],
    ['Enregistrement ou résumé', 'Un enregistrement, un résumé ou un procès-verbal ne fonctionne pas.'],
    ['Rappels / notifications', 'Mes rappels ne sonnent pas.'],
    ['Aide pour l’utiliser', 'J’aimerais de l’aide pour bien utiliser le Carnet intelligent.'],
    ['Autre préoccupation', '']
  ];
  var IN = 'width:100%;padding:10px;margin-bottom:6px;border:1px solid #cbd5e1;border-radius:10px;font:inherit;box-sizing:border-box;background:#fff;color:#0b1f3c';
  function open() {
    var m = document.createElement('div'); m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:2147483200;display:flex;align-items:center;justify-content:center;padding:14px;font-family:system-ui,sans-serif';
    var last = ls('adg-tk-carnet'), cat = '';
    m.innerHTML = '<div style="background:#fff;color:#0b1f3c;border-radius:16px;padding:18px;max-width:440px;width:100%;max-height:92vh;overflow:auto"><h3 style="margin:0 0 6px">💬 Service client</h3><p style="margin:0 0 10px;font-size:14px;color:#475569">Choisissez votre situation ou écrivez votre préoccupation : l’équipe clientèle d’Answer Digital vous répond.</p><div id="cnAns"></div>' +
      '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px">' + PROBLEMS.map(function (p, i) { return '<button type="button" data-i="' + i + '" style="border:1px solid #cbd5e1;background:#f8fafc;color:#0b1f3c;border-radius:20px;padding:6px 10px;font-size:13px;cursor:pointer">' + E(p[0]) + '</button>'; }).join('') + '</div>' +
      '<form id="cnF"><input id="cnN" placeholder="Votre nom" style="' + IN + '"><input id="cnE" type="email" required placeholder="Votre email" value="' + E(email()) + '" style="' + IN + '"><input id="cnP" type="tel" placeholder="Votre numéro de téléphone" style="' + IN + '">' +
      '<textarea id="cnM" rows="4" required placeholder="Décrivez votre préoccupation…" style="' + IN + '"></textarea><p id="cnR" style="margin:0 0 6px;font-size:14px"></p>' +
      '<button id="cnB" style="width:100%;padding:12px;border:0;border-radius:10px;background:#a3e635;color:#0b1f3c;font-weight:700;font-size:15px;cursor:pointer">Envoyer</button><button type="button" id="cnX" style="width:100%;padding:10px;margin-top:6px;border:1px solid #cbd5e1;background:#fff;color:#0b1f3c;border-radius:10px;cursor:pointer">Fermer</button></form></div>';
    document.body.appendChild(m);
    var q = function (s) { return m.querySelector(s); };
    var box = function (bg, h) { return '<div style="background:' + bg + ';border-radius:10px;padding:10px;margin-bottom:10px;font-size:14px">' + h + '</div>'; };
    if (email()) rpc('bureau_client_inbox', { p_product: P, p_email: email() }).then(function (rows) {
      if (!rows || !rows.length) return;
      q('#cnAns').insertAdjacentHTML('beforebegin', box('#ecfccb', '<b>📩 Messages de l’équipe ADG</b>' + rows.map(function (r) { return '<div style="margin-top:8px;border-top:1px solid #bef264;padding-top:6px"><small style="color:#475569">' + new Date(r.created_at).toLocaleString('fr-FR') + '</small><br>' + E(r.body) + '</div>'; }).join('')));
      if (rows.some(function (r) { return !r.read_at; })) rpc('bureau_client_ack', { p_product: P, p_email: email() }).then(function () { unread = 0; var b = document.getElementById('cc-aide-b'); if (b) b.textContent = '💬 Contacter le service client'; }).catch(function () {});
    }).catch(function () {});
    m.querySelectorAll('[data-i]').forEach(function (b) { b.onclick = function () { var p = PROBLEMS[+b.dataset.i]; cat = p[0]; q('#cnM').value = p[1]; q('#cnM').focus(); }; });
    q('#cnX').onclick = function () { m.remove(); };
    if (last) rpc('bureau_ticket_status', { p_id: last }).then(function (d) {
      if (d && d.answer) q('#cnAns').innerHTML = box('#ecfccb', '<b>Réponse de notre équipe :</b><br>' + E(d.answer));
      else if (d && d.status === 'open') q('#cnAns').innerHTML = box('#fef9c3', 'Votre dernière préoccupation est en cours de traitement. Merci de votre patience.');
    }).catch(function () {});
    q('#cnF').onsubmit = function (e) {
      e.preventDefault(); var b = q('#cnB'); b.disabled = true; b.textContent = 'Envoi…';
      rpc('bureau_submit_ticket', { p_product: P, p_sub: null, p_name: q('#cnN').value, p_email: q('#cnE').value, p_phone: q('#cnP').value, p_category: cat, p_message: q('#cnM').value }).then(function (d) {
        ls('adg-tk-carnet', d.id);
        q('#cnF').innerHTML = '<p style="font-size:15px;line-height:1.5">💚 ' + E(d.message) + '</p><button type="button" id="cnX2" style="width:100%;padding:12px;border:0;border-radius:10px;background:#a3e635;color:#0b1f3c;font-weight:700;cursor:pointer">Fermer</button>';
        q('#cnX2').onclick = function () { m.remove(); };
      }).catch(function (x) { q('#cnR').style.color = '#dc2626'; q('#cnR').textContent = (x && x.message) || 'Envoi impossible. Vérifiez votre connexion.'; b.disabled = false; b.textContent = 'Envoyer'; });
    };
  }
  CC.act('aide', open);

  /* Carte « Service client » dans Réglages */
  CC.go = (function (go0) {
    return function (v) {
      var r = go0.apply(this, arguments);
      if (v === 'reglages') setTimeout(function () {
        var el = document.getElementById('cc-main'); if (!el || el.querySelector('#cc-aide')) return;
        el.insertAdjacentHTML('beforeend', '<section class="cc-card" id="cc-aide"><h3>💬 Service client</h3><p class="cc-mut" style="margin:0 0 8px">Une question, un souci ? Écrivez à l’équipe clientèle d’Answer Digital (ADG) : vous recevez sa réponse ici même.</p><div class="cc-row"><button class="cc-b1" id="cc-aide-b" data-a="aide">' + (unread ? '💬 Contacter le service client ●' : '💬 Contacter le service client') + '</button></div></section>');
      }, 120);
      return r;
    };
  })(CC.go);
})();
