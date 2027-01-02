/* Avant « compléter les notes » ou « leçon complète », indique au serveur quel crédit du pack Cours utiliser (abonnés Nova). */
(function () {
  'use strict';
  if (window.__cnCours) return; window.__cnCours = 1;
  var orig = window.fetch.bind(window);
  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    var m = url.match(/^(.*)\/functions\/v1\/(cn-ia|cn-enrichir)(\?|$)/);
    if (!m || !init || !init.headers || typeof init.body !== 'string') return orig(input, init);
    var mode;
    try { mode = JSON.parse(init.body).mode; } catch (e) { return orig(input, init); }
    if (mode === 'structure') return orig(input, init);
    return orig(m[1] + '/rest/v1/rpc/cn_nova_annoncer', {
      method: 'POST',
      headers: { apikey: init.headers.apikey, Authorization: init.headers.Authorization, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_type: mode === 'lecon' ? 'lecon' : 'completer' })
    }).catch(function () {}).then(function () { return orig(input, init); });
  };
})();
