/* Abonnés Nova : compteurs mensuels justes et message clair quand une limite est atteinte. Sans effet sur les autres comptes. */
(function () {
  'use strict';
  if (window.__cnLimites) return; window.__cnLimites = 1;
  var orig = window.fetch.bind(window);
  var QUOTAS = { 'cn-demande': ['questions', 30], 'cn-cartes': ['cartes', 10], 'cn-scan': ['scans', 3] };

  function message() {
    if (document.getElementById('nova-lim')) return;
    var d = document.createElement('div'); d.id = 'nova-lim';
    d.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(15,23,42,.55);display:flex;align-items:center;justify-content:center;padding:20px';
    d.innerHTML = '<div style="background:#fff;color:#111827;border-radius:22px;padding:22px;max-width:360px;font:15px system-ui">' +
      '<h3 style="margin:0 0 8px;font:700 20px Georgia,serif">Limite Nova atteinte</h3>' +
      '<p style="margin:0 0 8px">Cette fonction n’est pas disponible ou son quota du mois est utilisé.</p>' +
      '<p style="margin:0 0 16px;color:#6b7280">Les packs de crédits arrivent bientôt. Vos quotas repartent à votre prochain abonnement Nova.</p>' +
      '<button type="button" style="width:100%;border:0;border-radius:12px;padding:13px;background:#111827;color:#fff;font:700 15px system-ui">Compris</button></div>';
    d.querySelector('button').onclick = function () { d.remove(); };
    document.body.appendChild(d);
  }

  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    var m = url.match(/^(.*)\/functions\/v1\/(cn-[a-z]+)/);
    var req = orig(input, init);
    if (!m || m[2] === 'cn-fondeka' || !init || !init.headers || !init.headers.Authorization) return req;
    return req.then(function (r) {
      return orig(m[1] + '/rest/v1/rpc/cn_mon_nova', {
        method: 'POST',
        headers: { apikey: init.headers.apikey, Authorization: init.headers.Authorization, 'Content-Type': 'application/json' },
        body: '{}'
      }).then(function (x) { return x.ok ? x.json() : null; }).then(function (nova) {
        if (!nova) return r;
        return r.clone().json().then(function (j) {
          if (!j || j.index) return r;
          var q = QUOTAS[m[2]];
          if (r.status === 429) { message(); j.message = 'Limite Nova atteinte.'; }
          if (q && ('restant' in j || 'max' in j)) { j.restant = Math.max(0, nova[q[0]]); j.max = q[1]; }
          return new Response(JSON.stringify(j), { status: r.status, headers: { 'Content-Type': 'application/json' } });
        });
      }).catch(function () { return r; });
    });
  };
})();
