/* Écran d'achat des packs de crédits Examen, en francs ou en dollars. Essai : ajouter #packs à l'adresse du cahier, ou appeler window.cnPacks(). */
(function () {
  'use strict';
  if (window.cnPacks) return;
  var TAUX = 2250; // même taux que l'abonnement : 1 $ = 2 250 FC
  var PACKS = [['x1', 1800, 3, 3], ['x2', 4400, 12, 6], ['x3', 8600, 23, 12]];
  var MOYENS = { CDF: ['AIRTEL_MONEY_DRC_CDF', 'MPESA_DRC_CDF', 'ORANGE_MONEY_DRC_CDF'], USD: ['AIRTEL_MONEY_DRC', 'MPESA_DRC', 'ORANGE_MONEY_DRC'] };
  var ERREURS = { formule_invalide: 'Les packs ne sont pas encore ouverts.', telephone_invalide: 'Numéro invalide (exemple : +243812345678).', trop_de_demandes: 'Patientez une minute puis réessayez.', non_connecte: 'Connectez-vous d’abord à votre cahier.' };

  function montant(cdf, devise) {
    if (devise === 'USD') return (Math.ceil(cdf / TAUX * 100) / 100).toFixed(2).replace('.', ',') + ' $';
    return String(cdf).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' FC';
  }

  window.cnPacks = function () {
    if (document.getElementById('nova-packs')) return;
    var devise = 'CDF';
    var d = document.createElement('div'); d.id = 'nova-packs';
    d.style.cssText = 'position:fixed;inset:0;z-index:99998;background:#eef0fb;color:#111827;overflow:auto;padding:20px;font:15px system-ui';
    var champ = 'width:100%;box-sizing:border-box;border:1px solid #d1d5db;border-radius:12px;padding:13px;margin:0 0 10px;font:15px system-ui;background:#fff;color:#111827';
    var onglet = 'flex:1;border:0;border-radius:10px;padding:12px;font:700 15px system-ui';
    d.innerHTML = '<div style="max-width:420px;margin:0 auto"><button type="button" data-x style="border:0;background:none;font:600 15px system-ui;color:#4f46e5;padding:8px 0">← Retour</button>' +
      '<h2 style="font:700 28px Georgia,serif;margin:8px 0">Préparer mon examen</h2><p style="color:#6b7280">Un seul paiement ouvre les révisions et les examens simulés (correction comprise). Valable 90 jours.</p>' +
      '<div style="display:flex;gap:6px;background:#fff;border-radius:14px;padding:5px;margin:0 0 10px"><button type="button" data-d="CDF" style="' + onglet + '">Francs (FC)</button><button type="button" data-d="USD" style="' + onglet + '">Dollars ($)</button></div>' +
      '<input data-tel type="tel" placeholder="Numéro mobile money : +243…" style="' + champ + '">' +
      '<select data-moyen style="' + champ + '"><option value="0">Airtel Money</option><option value="1">M-Pesa</option><option value="2">Orange Money</option></select>' +
      '<p data-info style="font-weight:600;min-height:20px"></p>' +
      PACKS.map(function (p) {
        return '<div style="background:#fff;border-radius:20px;padding:18px;margin:0 0 12px;box-shadow:0 8px 24px rgba(15,23,42,.08)"><b data-prix="' + p[1] + '" style="font-size:24px"></b>' +
          '<div style="margin:8px 0 14px">✓ ' + p[2] + ' révisions (générale ou approfondie)<br>✓ ' + p[3] + ' examens simulés</div>' +
          '<button type="button" data-p="' + p[0] + '" style="width:100%;border:0;border-radius:12px;padding:13px;background:#111827;color:#fff;font:700 15px system-ui">Acheter</button></div>';
      }).join('') + '<p style="color:#6b7280">Taux : 1 $ = 2 250 FC.</p></div>';
    document.body.appendChild(d);
    var info = d.querySelector('[data-info]');
    function tous(s, f) { Array.prototype.forEach.call(d.querySelectorAll(s), f); }
    function afficher() {
      tous('[data-prix]', function (e) { e.textContent = montant(+e.getAttribute('data-prix'), devise); });
      tous('[data-d]', function (e) { var on = e.getAttribute('data-d') === devise; e.style.background = on ? '#6366f1' : '#fff'; e.style.color = on ? '#fff' : '#111827'; });
    }
    tous('[data-d]', function (e) { e.onclick = function () { devise = e.getAttribute('data-d'); afficher(); }; });
    afficher();
    d.querySelector('[data-x]').onclick = function () { d.remove(); };
    tous('[data-p]', function (b) {
      b.onclick = function () {
        var base, cle, jeton;
        try { base = SB; cle = KEY; jeton = D.s.access_token; } catch (e) { info.textContent = ERREURS.non_connecte; return; }
        var tel = d.querySelector('[data-tel]').value.replace(/[\s-]/g, '');
        if (!/^\+[1-9]\d{7,14}$/.test(tel)) { info.textContent = ERREURS.telephone_invalide; return; }
        b.disabled = true; info.textContent = 'Envoi de la demande…';
        fetch(base + '/functions/v1/cn-fondeka-checkout', {
          method: 'POST',
          headers: { apikey: cle, Authorization: 'Bearer ' + jeton, 'Content-Type': 'application/json' },
          body: JSON.stringify({ plan: b.getAttribute('data-p'), phone: tel, method: MOYENS[devise][+d.querySelector('[data-moyen]').value] })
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
