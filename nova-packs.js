/* Écran d'achat des packs de crédits Examen. Ouverture pour l'essai : ajouter #packs à l'adresse du cahier, ou appeler window.cnPacks(). */
(function () {
  'use strict';
  if (window.cnPacks) return;
  var PACKS = [['x1', '1 800 FC', 3, 3], ['x2', '4 400 FC', 12, 6], ['x3', '8 600 FC', 23, 12]];
  var ERREURS = { formule_invalide: 'Les packs ne sont pas encore ouverts.', telephone_invalide: 'Numéro invalide (exemple : +243812345678).', trop_de_demandes: 'Patientez une minute puis réessayez.', non_connecte: 'Connectez-vous d’abord à votre cahier.' };

  window.cnPacks = function () {
    if (document.getElementById('nova-packs')) return;
    var d = document.createElement('div'); d.id = 'nova-packs';
    d.style.cssText = 'position:fixed;inset:0;z-index:99998;background:#eef0fb;color:#111827;overflow:auto;padding:20px;font:15px system-ui';
    var champ = 'width:100%;box-sizing:border-box;border:1px solid #d1d5db;border-radius:12px;padding:13px;margin:0 0 10px;font:15px system-ui;background:#fff;color:#111827';
    d.innerHTML = '<div style="max-width:420px;margin:0 auto"><button type="button" data-x style="border:0;background:none;font:600 15px system-ui;color:#4f46e5;padding:8px 0">← Retour</button>' +
      '<h2 style="font:700 28px Georgia,serif;margin:8px 0">Préparer mon examen</h2><p style="color:#6b7280">Un seul paiement ouvre les révisions et les examens simulés (correction comprise). Valable 90 jours.</p>' +
      '<input data-tel type="tel" placeholder="Numéro mobile money : +243…" style="' + champ + '">' +
      '<select data-moyen style="' + champ + '"><option value="AIRTEL_MONEY_DRC_CDF">Airtel Money</option><option value="MPESA_DRC_CDF">M-Pesa</option><option value="ORANGE_MONEY_DRC_CDF">Orange Money</option></select>' +
      '<p data-info style="font-weight:600;min-height:20px"></p>' +
      PACKS.map(function (p) {
        return '<div style="background:#fff;border-radius:20px;padding:18px;margin:0 0 12px;box-shadow:0 8px 24px rgba(15,23,42,.08)"><b style="font-size:24px">' + p[1] + '</b>' +
          '<div style="margin:8px 0 14px">✓ ' + p[2] + ' révisions (générale ou approfondie)<br>✓ ' + p[3] + ' examens simulés</div>' +
          '<button type="button" data-p="' + p[0] + '" style="width:100%;border:0;border-radius:12px;padding:13px;background:#111827;color:#fff;font:700 15px system-ui">Acheter</button></div>';
      }).join('') + '</div>';
    document.body.appendChild(d);
    var info = d.querySelector('[data-info]');
    d.querySelector('[data-x]').onclick = function () { d.remove(); };
    Array.prototype.forEach.call(d.querySelectorAll('[data-p]'), function (b) {
      b.onclick = function () {
        var base, cle, jeton;
        try { base = SB; cle = KEY; jeton = D.s.access_token; } catch (e) { info.textContent = ERREURS.non_connecte; return; }
        var tel = d.querySelector('[data-tel]').value.replace(/[\s-]/g, '');
        if (!/^\+[1-9]\d{7,14}$/.test(tel)) { info.textContent = ERREURS.telephone_invalide; return; }
        b.disabled = true; info.textContent = 'Envoi de la demande…';
        fetch(base + '/functions/v1/cn-fondeka-checkout', {
          method: 'POST',
          headers: { apikey: cle, Authorization: 'Bearer ' + jeton, 'Content-Type': 'application/json' },
          body: JSON.stringify({ plan: b.getAttribute('data-p'), phone: tel, method: d.querySelector('[data-moyen]').value })
        }).then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); }).then(function (x) {
          info.textContent = x.ok ? 'Validez le paiement sur votre téléphone. Les crédits sont ajoutés après confirmation.' : (ERREURS[x.j.error] || 'Paiement impossible pour le moment.');
          if (!x.ok) b.disabled = false;
        }).catch(function () { info.textContent = 'Pas de connexion. Réessayez.'; b.disabled = false; });
      };
    });
  };

  function voir() { if (location.hash === '#packs') window.cnPacks(); }
  window.addEventListener('hashchange', voir);
  setTimeout(voir, 1500);
})();
