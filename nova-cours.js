/* Avant une action IA, indique au serveur de quel quota ou crédit il s'agit (abonnés Nova et Premium). */
(function () {
  'use strict';
  if (window.__cnCours) return; window.__cnCours = 1;
  var orig = window.fetch.bind(window);
  function type(fn, b) {
    if (fn === 'cn-ia' || fn === 'cn-enrichir') return b.mode === 'structure' ? 'structure' : b.mode === 'lecon' ? 'lecon' : 'completer';
    if (fn === 'cn-etude') return b.action === 'revision' || b.action === 'exam' || b.action === 'grade' ? b.action : null;
    if (fn === 'cn-revision') return 'semaine';
    if (fn === 'cn-langue') return 'langue';
    return b.mode === 'resume' ? 'resume' : null;
  }
  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    var m = url.match(/^(.*)\/functions\/v1\/(cn-ia|cn-enrichir|cn-etude|cn-revision|cn-langue|cn-transcrire)(\?|$)/);
    if (!m || !init || !init.headers || typeof init.body !== 'string') return orig(input, init);
    var t;
    try { t = type(m[2], JSON.parse(init.body)); } catch (e) { t = null; }
    if (!t) return orig(input, init);
    return orig(m[1] + '/rest/v1/rpc/cn_nova_annoncer', {
      method: 'POST',
      headers: { apikey: init.headers.apikey, Authorization: init.headers.Authorization, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_type: t })
    }).catch(function () {}).then(function () { return orig(input, init); });
  };
})();
