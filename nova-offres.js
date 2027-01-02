/* Page des forfaits : sélecteur Nova | Premium, une carte élégante à la fois. Habille l'étape 1 de v32.js sans la modifier (la carte « t » est Premium). */
(function () {
  'use strict';
  if (window.__cnNova) return; window.__cnNova = 1;
  var choisi = 'm';
  var OFFRES = {
    m: ['Nova', '✦', 'L’essentiel pour bien étudier', 'Chaque mois, vous avez :', ['30 questions à votre cahier', '10 séries de cartes de révision', '30 minutes de transcription audio', '3 scans de pages']],
    t: ['Premium', '❖', 'Tout pour réussir vos examens', 'Beaucoup plus que Nova, chaque mois :', ['100 questions à votre cahier', '20 séries de cartes de révision', '20 leçons complètes', '30 « compléter les notes »', '20 révisions générales ou approfondies', '20 examens simulés, correction comprise', '5 révisions de la semaine', '15 h d’audio (transcription et dictée) et 20 résumés', '50 scans de pages', '20 structurations de notes', '20 exercices de langue']]
  };
  var s = document.createElement('style');
  s.textContent = '.w32 .pl32[data-k="a"]{display:none}html[data-forfait="m"] .w32 .pl32[data-k="t"],html[data-forfait="t"] .w32 .pl32[data-k="m"]{display:none}' +
    '#nova-tabs{display:flex;width:max-content;margin:6px auto 18px;padding:4px;gap:4px;border-radius:999px;background:rgba(17,24,39,.07)}' +
    '#nova-tabs button{border:0;border-radius:999px;padding:10px 26px;background:none;color:inherit;font:600 14px system-ui}#nova-tabs button.on{background:#fff;color:#111827;box-shadow:0 2px 8px rgba(15,23,42,.14)}' +
    '.w32 .pl32.nova{display:block;width:100%;box-sizing:border-box;padding:28px 22px;border-radius:20px;border:1px solid rgba(17,24,39,.12);background:#fdfcf9;color:#1f1e1b;box-shadow:0 12px 32px rgba(15,23,42,.08);text-align:left}' +
    '.nova .ic{font-size:30px;line-height:1;color:#6366f1}.nova h2{margin:14px 0 4px;font:500 32px Georgia,serif;letter-spacing:-.4px}.nova .sl{color:#6b6862;font-size:15px}' +
    '.nova .px{margin-top:22px;font:500 36px Georgia,serif}.nova .px span{font:400 14px system-ui;color:#6b6862}.nova .alt{color:#6b6862;font-size:13px;margin-top:2px}' +
    '.nova .go{display:block;width:100%;margin:20px 0 22px;border:0;border-radius:10px;padding:14px;background:#1f1e1b;color:#fff;font:600 15px system-ui}' +
    '.nova hr{border:0;border-top:1px solid rgba(17,24,39,.1);margin:0 0 18px}.nova .lt{font:600 14px system-ui}' +
    '.nova ul{list-style:none;margin:14px 0 0;padding:0;display:grid;gap:12px}.nova li{display:flex;gap:12px;font-size:14.5px;line-height:1.4}.nova li:before{content:"✓";color:#1f1e1b;font-weight:700}';
  document.head.appendChild(s);
  document.documentElement.setAttribute('data-forfait', choisi);

  function onglets(w) {
    var premier = w.querySelector('.pl32');
    if (!premier || document.getElementById('nova-tabs')) return;
    var d = document.createElement('div'); d.id = 'nova-tabs';
    ['m', 't'].forEach(function (k) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = OFFRES[k][0]; b.setAttribute('data-f', k);
      if (k === choisi) b.className = 'on';
      b.onclick = function () {
        choisi = k; document.documentElement.setAttribute('data-forfait', k);
        Array.prototype.forEach.call(d.children, function (x) { x.className = x === b ? 'on' : ''; });
        var c = document.querySelector('.w32 .pl32[data-k="' + k + '"]'); if (c) c.click();
      };
      d.appendChild(b);
    });
    premier.parentNode.insertBefore(d, premier);
  }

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
    onglets(w);
    Object.keys(OFFRES).forEach(function (k) {
      var c = w.querySelector('.pl32[data-k="' + k + '"]');
      if (!c || c.classList.contains('nova')) return;
      var o = OFFRES[k], p = c.querySelector('.pr32 b'), a = c.querySelector('.pr32 small');
      var prix = p ? p.textContent : '…', alt = a ? a.textContent : '';
      c.classList.add('nova');
      c.innerHTML = '<div class="ic">' + o[1] + '</div><h2>' + o[0] + '</h2><div class="sl">' + o[2] + '</div><div class="px">' + prix + ' <span>/ mois</span></div><div class="alt">' + alt + '</div>' +
        '<button type="button" class="go">Choisir ' + o[0] + '</button><hr><div class="lt">' + o[3] + '</div><ul>' + o[4].map(function (t) { return '<li>' + t + '</li>'; }).join('') + '</ul>';
      /* Le clic remonte à la carte (qui sélectionne la formule), puis on passe à l'étape suivante. */
      c.querySelector('.go').onclick = function () { setTimeout(function () { var n = document.getElementById('n32'); if (n) n.click(); }, 60); };
      var n = document.getElementById('n32'); if (n) n.style.display = 'none';
    });
  }
  new MutationObserver(habiller).observe(document.documentElement, { childList: true, subtree: true });
  habiller();
})();
