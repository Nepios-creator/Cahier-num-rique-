/* Forfaits mensuels Nova et Premium, en cartes. Habille l'étape 1 de v32.js sans la modifier (la carte « t » est Premium). */
(function () {
  'use strict';
  if (window.__cnNova) return; window.__cnNova = 1;
  var OFFRES = {
    m: ['Nova', 'L’essentiel pour bien étudier', ['30 questions à votre cahier', '10 séries de cartes de révision', '30 minutes de transcription audio', '3 scans de pages']],
    t: ['Premium', 'Tout pour réussir vos examens', ['100 questions à votre cahier', '20 séries de cartes de révision', '30 « compléter les notes » et 20 leçons complètes', '15 h de transcription et dictée audio, 20 résumés', '50 scans de pages', '20 révisions générales ou approfondies', '20 examens simulés avec correction', '5 révisions de la semaine', '20 structurations de notes et 20 exercices de langue']]
  };
  var s = document.createElement('style');
  s.textContent = '.w32 .pl32[data-k="a"]{display:none}' +
    '.w32 .pl32.nova{display:block;padding:24px 20px;margin-bottom:16px;border-radius:24px;border:1px solid var(--line);background:var(--card);box-shadow:0 10px 30px rgba(15,23,42,.08);text-align:left}' +
    '.w32 .pl32.nova[data-k="t"]{border:2px solid #6366f1}' +
    '.nova h2{margin:0;font:600 30px Georgia,serif}.nova .sl{color:var(--mut);margin:4px 0 18px}' +
    '.nova .px{font:800 34px system-ui}.nova .px span{font:500 14px system-ui;color:var(--mut)}.nova .alt{color:var(--mut);font-size:13px}' +
    '.nova .go{display:block;width:100%;margin:18px 0;background:#111827;color:#fff;border:0;border-radius:12px;padding:14px;font:700 16px system-ui}' +
    '.nova[data-k="t"] .go{background:linear-gradient(135deg,#6366f1,#8b5cf6)}' +
    '.nova hr{border:0;border-top:1px solid var(--line);margin:0 0 14px}.nova ul{list-style:none;margin:10px 0 0;padding:0;display:grid;gap:10px}' +
    '.nova li{display:flex;gap:10px;font-size:14.5px}.nova li:before{content:"✓";font-weight:800;color:#6366f1}';
  document.head.appendChild(s);

  function habiller() {
    var h = document.getElementById('h32');
    var info = h && h.nextElementSibling;
    if (info && /trimestriel/i.test(info.textContent)) info.textContent = 'Abonnement mensuel · paiement par mobile money (Airtel, M-Pesa, Orange)';
    var w = document.querySelector('.w32');
    if (!w) return;
    var it = document.createTreeWalker(w, NodeFilter.SHOW_TEXT), x;
    while ((x = it.nextNode())) {
      if (/Trimestriel|3 mois/.test(x.nodeValue)) x.nodeValue = x.nodeValue.replace(/Trimestriel/g, 'Premium').replace(/3 mois/g, '1 mois');
    }
    Object.keys(OFFRES).forEach(function (k) {
      var c = w.querySelector('.pl32[data-k="' + k + '"]');
      if (!c || c.classList.contains('nova')) return;
      var o = OFFRES[k], p = c.querySelector('.pr32 b'), a = c.querySelector('.pr32 small');
      var prix = p ? p.textContent : '…', alt = a ? a.textContent : '';
      c.classList.add('nova');
      c.innerHTML = '<h2>' + o[0] + '</h2><div class="sl">' + o[1] + '</div><div class="px">' + prix + ' <span>/ mois</span></div><div class="alt">' + alt + '</div>' +
        '<button type="button" class="go">Choisir ' + o[0] + '</button><hr><b>Chaque mois :</b><ul>' + o[2].map(function (t) { return '<li>' + t + '</li>'; }).join('') + '</ul>';
      /* Le clic remonte à la carte (qui sélectionne la formule), puis on passe à l'étape suivante. */
      c.querySelector('.go').onclick = function () { setTimeout(function () { var n = document.getElementById('n32'); if (n) n.click(); }, 60); };
      var n = document.getElementById('n32'); if (n) n.style.display = 'none';
    });
  }
  new MutationObserver(habiller).observe(document.documentElement, { childList: true, subtree: true });
  habiller();
})();
