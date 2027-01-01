/* Offre Nova : abonnement mensuel uniquement, présenté en carte de forfait. Habille l'étape 1 de v32.js sans la modifier. */
(function () {
  'use strict';
  if (window.__cnNova) return; window.__cnNova = 1;
  var AVANTAGES = ['30 questions à votre cahier par mois', '10 séries de cartes de révision par mois', '30 minutes de transcription audio par mois', '3 scans de pages par mois'];
  var s = document.createElement('style');
  s.textContent = '.w32 .pl32[data-k="t"],.w32 .pl32[data-k="a"]{display:none}' +
    '.w32 .pl32.nova{display:block;padding:24px 20px;border-radius:24px;border:1px solid var(--line);background:var(--card);box-shadow:0 10px 30px rgba(15,23,42,.08);text-align:left}' +
    '.nova h2{margin:0;font:600 30px Georgia,serif}.nova .sl{color:var(--mut);margin:4px 0 18px}' +
    '.nova .px{font:800 34px system-ui}.nova .px span{font:500 14px system-ui;color:var(--mut)}.nova .alt{color:var(--mut);font-size:13px}' +
    '.nova .go{display:block;width:100%;margin:18px 0;background:#111827;color:#fff;border:0;border-radius:12px;padding:14px;font:700 16px system-ui}' +
    '.nova hr{border:0;border-top:1px solid var(--line);margin:0 0 14px}.nova ul{list-style:none;margin:10px 0 0;padding:0;display:grid;gap:10px}' +
    '.nova li{display:flex;gap:10px;font-size:14.5px}.nova li:before{content:"✓";font-weight:800;color:#6366f1}';
  document.head.appendChild(s);

  function habiller() {
    var h = document.getElementById('h32');
    var info = h && h.nextElementSibling;
    if (info && /trimestriel/i.test(info.textContent)) info.textContent = 'Abonnement mensuel · paiement par mobile money (Airtel, M-Pesa, Orange)';
    var c = document.querySelector('.w32 .pl32[data-k="m"]');
    if (!c || c.classList.contains('nova')) return;
    var p = c.querySelector('.pr32 b'), a = c.querySelector('.pr32 small');
    var prix = p ? p.textContent : '…', alt = a ? a.textContent : '';
    c.classList.add('nova');
    c.innerHTML = '<h2>Nova</h2><div class="sl">L’essentiel pour bien étudier</div>' +
      '<div class="px">' + prix + ' <span>/ mois</span></div><div class="alt">' + alt + '</div>' +
      '<button type="button" class="go">Choisir Nova</button><hr><b>Ce qui est inclus :</b><ul>' +
      AVANTAGES.map(function (t) { return '<li>' + t + '</li>'; }).join('') + '</ul>';
    c.querySelector('.go').onclick = function (e) {
      e.stopPropagation();
      var n = document.getElementById('n32'); if (n) n.click();
    };
    var n = document.getElementById('n32'); if (n) n.style.display = 'none';
  }
  new MutationObserver(habiller).observe(document.documentElement, { childList: true, subtree: true });
  habiller();
})();
