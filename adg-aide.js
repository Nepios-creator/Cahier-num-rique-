/* ADG Bureau — Cahier numérique : abonné vu par le service client, fréquence d'utilisation et bouton « Aide ».
   À charger APRÈS adg-bridge.js. Tout est silencieux : en cas d'erreur réseau, le Cahier n'est pas affecté. */
(function () {
  'use strict';
  var U = 'https://kearpnvypzztnnltmrpp.supabase.co', K = 'sb_publishable_whfpzyuXH1Qup_q2h5wPdg_QY9uKqpA', P = 'Cahier numérique';
  var ls = function (k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {} return ''; };
  var E = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function rpc(fn, b) {
    return fetch(U + '/rest/v1/rpc/' + fn, { method: 'POST', headers: { apikey: K, 'Content-Type': 'application/json' }, body: JSON.stringify(b || {}) })
      .then(function (r) { return r.text().then(function (t) { var j; try { j = JSON.parse(t); } catch (e) { j = t; } if (!r.ok) throw new Error((j && j.message) || 'adg'); return j; }); });
  }
  var email = function () { try { return String(D.s.email || '').toLowerCase(); } catch (e) { return ''; } };
  var link = function () { try { var l = JSON.parse(ls('adg-link-v2')); return l && l.email === email() ? l : null; } catch (e) { return null; } };

  /* ---- Abonné + utilisation ---- */
  function sync() {
    var em = email(); if (!em) return; var l = link();
    (l && l.id ? rpc('bureau_link_subscriber', { p_sale: l.id, p_email: em }).catch(function () {}) : Promise.resolve()).then(function () {
      var k = 'adg-use-' + em + new Date().toDateString(); if (ls(k)) return;
      return rpc('bureau_touch_email', { p_product: P, p_email: em }).then(function () { ls(k, '1'); }).catch(function () {});
    });
  }
  setTimeout(sync, 4000); setInterval(sync, 20000);

  /* ---- Messages du service client : notification dans le Cahier ---- */
  var unread = 0, bannerOff = false;
  function dot() { var b = document.getElementById('adgHelp'); if (b) b.textContent = unread ? '💬 Aide ●' : '💬 Aide'; }
  function banner() {
    if (bannerOff || !unread || document.getElementById('adgBn')) return;
    var d = document.createElement('div'); d.id = 'adgBn';
    d.style.cssText = 'position:fixed;left:10px;right:10px;top:10px;z-index:99998;background:#0b1f3c;color:#fff;border-left:5px solid #a3e635;border-radius:12px;padding:10px 12px;font:14px system-ui,sans-serif;display:flex;gap:10px;align-items:center;box-shadow:0 6px 20px rgba(0,0,0,.3)';
    d.innerHTML = '<span style="flex:1;cursor:pointer">📩 L\u2019équipe ADG vous a écrit. <u>Lire le message</u></span><button type="button" aria-label="Fermer" style="background:none;border:0;color:#fff;font-size:20px;width:auto;margin:0;padding:0 6px;box-shadow:none">×</button>';
    d.firstChild.onclick = function () { d.remove(); open(); };
    d.lastChild.onclick = function () { bannerOff = true; d.remove(); };
    document.body.appendChild(d);
  }
  function poll() { var em = email(); if (!em) return; rpc('bureau_client_inbox', { p_product: P, p_email: em }).then(function (rows) { unread = (rows || []).filter(function (r) { return !r.read_at; }).length; dot(); banner(); }).catch(function () {}); }
  setTimeout(poll, 6000); setInterval(poll, 45000);

  /* ---- Bouton et fenêtre d'aide ---- */
  var PROBLEMS = [
    ['Je n\u2019arrive pas à me connecter', 'Je n\u2019arrive pas à me connecter à mon compte.'],
    ['Mon abonnement ou mon paiement', 'J\u2019ai une question sur mon abonnement ou mon paiement.'],
    ['Mes notes ont disparu', 'Certaines de mes notes ou de mes pages ont disparu.'],
    ['L\u2019application est lente ou plante', 'L\u2019application est lente ou se ferme toute seule.'],
    ['Je veux de l\u2019aide pour l\u2019utiliser', 'J\u2019aimerais de l\u2019aide pour bien utiliser le Cahier numérique.'],
    ['Autre préoccupation', '']
  ];
  var IN = 'width:100%;padding:10px;margin-bottom:6px;border:1px solid #cbd5e1;border-radius:10px;font:inherit;box-sizing:border-box';
  function open() {
    var m = document.createElement('div'); m.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:99999;display:flex;align-items:center;justify-content:center;padding:14px;font-family:system-ui,sans-serif';
    var last = ls('adg-tk-cahier'), cat = '';
    m.innerHTML = '<div style="background:#fff;color:#0b1f3c;border-radius:16px;padding:18px;max-width:440px;width:100%;max-height:92vh;overflow:auto"><h3 style="margin:0 0 6px">💬 Besoin d\u2019aide ?</h3><p style="margin:0 0 10px;font-size:14px;color:#475569">Choisissez votre situation ou écrivez votre préoccupation : notre équipe clientèle vous répond.</p><div id="adgAns"></div>' +
      '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px">' + PROBLEMS.map(function (p, i) { return '<button type="button" data-i="' + i + '" style="border:1px solid #cbd5e1;background:#f8fafc;border-radius:20px;padding:6px 10px;font-size:13px;cursor:pointer;width:auto;margin:0">' + E(p[0]) + '</button>'; }).join('') + '</div>' +
      '<form id="adgF"><input id="adgN" placeholder="Votre nom" style="' + IN + '"><input id="adgE" type="email" required placeholder="Votre email" value="' + E(email()) + '" style="' + IN + '"><input id="adgP" type="tel" placeholder="Votre numéro de téléphone" style="' + IN + '">' +
      '<textarea id="adgM" rows="4" required placeholder="Décrivez votre préoccupation…" style="' + IN + '"></textarea><p id="adgR" style="margin:0 0 6px;font-size:14px"></p>' +
      '<button id="adgB" style="width:100%;padding:12px;border:0;border-radius:10px;background:#a3e635;color:#0b1f3c;font-weight:700;font-size:15px;cursor:pointer">Envoyer</button><button type="button" id="adgX" style="width:100%;padding:10px;margin-top:6px;border:1px solid #cbd5e1;background:#fff;color:#0b1f3c;border-radius:10px;cursor:pointer">Fermer</button></form></div>';
    document.body.appendChild(m);
    var q = function (s) { return m.querySelector(s); };
    rpc('bureau_client_inbox', { p_product: P, p_email: email() }).then(function (rows) {
      if (!rows || !rows.length) return;
      var d = document.createElement('div');
      d.innerHTML = '<div style="background:#ecfccb;border-radius:10px;padding:10px;margin-bottom:10px;font-size:14px"><b>📩 Messages de l\u2019équipe ADG</b>' + rows.map(function (r) { return '<div style="margin-top:8px;border-top:1px solid #bef264;padding-top:6px"><small style="color:#475569">' + new Date(r.created_at).toLocaleString('fr-FR') + '</small><br>' + E(r.body) + '</div>'; }).join('') + '</div>';
      q('#adgAns').parentNode.insertBefore(d, q('#adgAns'));
      if (rows.some(function (r) { return !r.read_at; })) rpc('bureau_client_ack', { p_product: P, p_email: email() }).then(function () { unread = 0; dot(); var bn = document.getElementById('adgBn'); if (bn) bn.remove(); }).catch(function () {});
    }).catch(function () {});
    m.querySelectorAll('[data-i]').forEach(function (b) { b.onclick = function () { var p = PROBLEMS[+b.dataset.i]; cat = p[0]; q('#adgM').value = p[1]; q('#adgM').focus(); }; });
    q('#adgX').onclick = function () { m.remove(); };
    if (last) rpc('bureau_ticket_status', { p_id: last }).then(function (d) {
      if (d && d.answer) q('#adgAns').innerHTML = '<div style="background:#ecfccb;border-radius:10px;padding:10px;margin-bottom:10px;font-size:14px"><b>Réponse de notre équipe :</b><br>' + E(d.answer) + '</div>';
      else if (d && d.status === 'open') q('#adgAns').innerHTML = '<div style="background:#fef9c3;border-radius:10px;padding:10px;margin-bottom:10px;font-size:14px">Votre dernière préoccupation est en cours de traitement. Merci de votre patience.</div>';
    }).catch(function () {});
    q('#adgF').onsubmit = function (e) {
      e.preventDefault(); var b = q('#adgB'); b.disabled = true; b.textContent = 'Envoi…';
      rpc('bureau_submit_ticket', { p_product: P, p_sub: null, p_name: q('#adgN').value, p_email: q('#adgE').value, p_phone: q('#adgP').value, p_category: cat, p_message: q('#adgM').value }).then(function (d) {
        ls('adg-tk-cahier', d.id);
        q('#adgF').innerHTML = '<p style="font-size:15px;line-height:1.5">💚 ' + E(d.message) + '</p><button type="button" id="adgX2" style="width:100%;padding:12px;border:0;border-radius:10px;background:#a3e635;color:#0b1f3c;font-weight:700;cursor:pointer">Fermer</button>';
        q('#adgX2').onclick = function () { m.remove(); };
      }).catch(function (x) { q('#adgR').style.color = '#dc2626'; q('#adgR').textContent = (x && x.message) || 'Envoi impossible. Vérifiez votre connexion.'; b.disabled = false; b.textContent = 'Envoyer'; });
    };
  }
  window.adgAide = open;
  function mount() {
    if (document.getElementById('adgHelp')) return; var b = document.createElement('button'); b.id = 'adgHelp'; b.textContent = '?'; b.title = 'Aide'; b.setAttribute('aria-label', 'Besoin d\u2019aide ?');
    b.style.cssText = 'position:fixed;left:0;top:62%;z-index:9999;width:22px;height:46px;min-width:0;margin:0;padding:0;border:0;border-radius:0 12px 12px 0;background:#0b1f3c;color:#a3e635;font-weight:700;font-size:14px;opacity:.28;cursor:pointer;box-shadow:none';
    b.onclick = open; document.body.appendChild(b);
    document.addEventListener('focusin', function (e) { var t = e.target; if (t && /INPUT|TEXTAREA|SELECT/.test(t.tagName) && !(t.closest && t.closest('#adgF'))) b.style.display = 'none'; });
    document.addEventListener('focusout', function () { setTimeout(function () { b.style.display = ''; }, 250); });
  }
  /* Le bouton Aide est placé dans le menu, juste au-dessus de « Revoir le guide » (plus de bouton flottant). */
  function place() {
    var list = document.querySelectorAll('button');
    for (var i = 0; i < list.length; i++) {
      var t = list[i];
      if (!/Revoir le guide/.test(t.textContent) || (t.previousElementSibling && t.previousElementSibling.id === 'adgHelp')) continue;
      var b = document.createElement('button'); b.id = 'adgHelp'; b.type = 'button'; b.textContent = '💬 Aide'; b.setAttribute('aria-label', 'Besoin d\u2019aide ?');
      b.style.cssText = 'display:block;width:auto;min-width:0;margin:10px auto;padding:7px 18px;font-size:13px;border-radius:999px;box-shadow:none';
      b.onclick = open; t.parentNode.insertBefore(b, t); dot();
    }
  }
  try { new MutationObserver(place).observe(document.body || document.documentElement, { childList: true, subtree: true }); place(); } catch (e) { /* ignoré */ }
})();
