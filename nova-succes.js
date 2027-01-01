/* Après l'achat d'un pack : attend la confirmation du paiement et affiche un écran de réussite en plein écran. */
(function () {
  'use strict';
  if (window.__cnSucces) return; window.__cnSucces = 1;
  var orig = window.fetch.bind(window);
  var LOTS = { x1: [3, 3], x2: [12, 6], x3: [23, 12] };

  function ecran(ok, lot) {
    var d = document.createElement('div');
    d.style.cssText = 'position:fixed;inset:0;z-index:100000;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:28px;color:#fff;font:17px system-ui;background:' +
      (ok ? 'linear-gradient(160deg,#059669,#0f766e)' : 'linear-gradient(160deg,#dc2626,#7f1d1d)');
    d.innerHTML = '<style>@keyframes cnpop{0%{transform:scale(0)}70%{transform:scale(1.15)}100%{transform:scale(1)}}</style>' +
      '<div style="width:132px;height:132px;border-radius:50%;background:#fff;color:' + (ok ? '#059669' : '#dc2626') + ';display:flex;align-items:center;justify-content:center;font:800 76px system-ui;animation:cnpop .5s ease-out">' + (ok ? '✓' : '✕') + '</div>' +
      '<h2 style="font:700 34px Georgia,serif;margin:26px 0 10px">' + (ok ? 'Très bien !' : 'Paiement non abouti') + '</h2>' +
      '<p style="margin:0 0 30px;line-height:1.5">' + (ok ? 'Paiement confirmé.<br><b>' + lot[0] + ' révisions</b> et <b>' + lot[1] + ' examens simulés</b> sont ajoutés à votre cahier.' : 'Aucun crédit n’a été ajouté. Vous pouvez réessayer.') + '</p>' +
      '<button type="button" style="border:0;border-radius:999px;padding:15px 40px;background:#fff;color:#111827;font:700 17px system-ui">Continuer</button>';
    d.querySelector('button').onclick = function () { d.remove(); var p = document.getElementById('nova-packs'); if (p && ok) p.remove(); };
    document.body.appendChild(d);
  }

  function suivre(base, h, ordre, lot) {
    var essais = 0;
    var t = setInterval(function () {
      if (++essais > 60) { clearInterval(t); return; }
      orig(base + '/rest/v1/rpc/cn_mon_paiement', { method: 'POST', headers: h, body: JSON.stringify({ p_order: ordre }) })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (s) {
          if (s !== 'completed' && s !== 'failed') return;
          if (!t) return;
          clearInterval(t); t = 0;
          ecran(s === 'completed', lot);
        }).catch(function () {});
    }, 3000);
  }

  window.fetch = function (input, init) {
    var req = orig(input, init);
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    var m = url.match(/^(.*)\/functions\/v1\/cn-fondeka-checkout/);
    if (!m || !init || !init.body) return req;
    var lot;
    try { lot = LOTS[JSON.parse(init.body).plan]; } catch (e) { lot = null; }
    if (!lot) return req;
    return req.then(function (r) {
      if (r.ok) r.clone().json().then(function (j) { if (j.order_reference) suivre(m[1], init.headers, j.order_reference, lot); }).catch(function () {});
      return r;
    });
  };
})();
