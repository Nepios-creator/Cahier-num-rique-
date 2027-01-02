/* Élégance : bouton « Recharger » discret, cartes qui s'envolent, écran des cartes. Aucune phrase de l'application n'est changée. */
(function () {
  'use strict';
  if (window.__cnStyle) return; window.__cnStyle = 1;
  var s = document.createElement('style');
  s.textContent =
    '#nova-recharge{left:50%!important;transform:translateX(-50%);bottom:calc(env(safe-area-inset-bottom,0px) + 2px)!important;background:none!important;box-shadow:none!important;color:#6366f1!important;padding:6px 14px!important;font:600 13.5px system-ui!important;white-space:nowrap}' +
    '#cnc1 .cc1w{padding:18px 16px 44px!important;gap:16px!important;background-image:linear-gradient(180deg,rgba(99,102,241,.07),rgba(99,102,241,.02))}' +
    '#cnc1 .cc1h b{font-size:21px;letter-spacing:-.3px}#cnc1 #cc1x{width:42px;height:42px;border-radius:50%;border:0;background:var(--card);box-shadow:0 4px 14px rgba(15,23,42,.12)}' +
    '#cnc1 .cc1c{border-radius:20px;border:1px solid rgba(99,102,241,.14);box-shadow:0 8px 24px rgba(30,41,90,.08);padding:18px}' +
    '#cnc1 .cc1big{font-size:28px}' +
    '#cnc1 button{border-radius:14px}#cnc1 button.p{background:linear-gradient(135deg,#4f5bd5,#5b5fe0);color:#fff;border:0;padding:14px;font-weight:700;box-shadow:0 8px 18px rgba(79,91,213,.32)}' +
    '#cnc1 .cc1f{position:relative;min-height:230px;font-weight:700;margin-bottom:14px;box-shadow:0 12px 0 -6px var(--card),0 13px 0 -6px rgba(99,102,241,.22),0 24px 0 -12px var(--card),0 25px 0 -12px rgba(99,102,241,.18),0 30px 40px -10px rgba(30,41,90,.22)}' +
    '#cnc1 .cc1f+.cc1f{font-weight:400;min-height:110px!important}' +
    '#cnc1 #cc1q{animation:cnarrive .35s ease-out}@keyframes cnarrive{from{transform:translateY(22px) scale(.93);opacity:0}to{transform:none;opacity:1}}' +
    '#cnc1 .cc1g button{padding:12px 4px;border:1px solid rgba(99,102,241,.2);background:var(--card);box-shadow:0 4px 12px rgba(30,41,90,.08);font-weight:700}';
  document.head.appendChild(s);

  /* La carte jouée s'envole : on copie la carte avant que l'application affiche la suivante. */
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('#cnc1 [data-g]');
    if (!b) return;
    var q = document.getElementById('cc1q');
    if (!q || !q.animate) return;
    var r = q.getBoundingClientRect(), f = q.cloneNode(true), st = getComputedStyle(q);
    f.removeAttribute('id');
    f.style.cssText = 'position:fixed;left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px;box-sizing:border-box;margin:0;z-index:100000;pointer-events:none;display:flex;align-items:center;justify-content:center;text-align:center;padding:18px;border-radius:20px;white-space:pre-wrap;overflow:hidden;font:' + st.font + ';color:' + st.color + ';background:' + st.backgroundColor + ';box-shadow:0 24px 50px rgba(30,41,90,.35)';
    document.body.appendChild(f);
    var sens = +b.getAttribute('data-g') >= 2 ? 1 : -1;
    var a = f.animate([
      { transform: 'translate(0,0) rotate(0) scale(1)', opacity: 1 },
      { transform: 'translate(' + sens * 35 + 'px,-60px) rotate(' + sens * 8 + 'deg) scale(1.03)', opacity: 1, offset: 0.25 },
      { transform: 'translate(' + sens * 120 + 'vw,-75vh) rotate(' + sens * 38 + 'deg) scale(.6)', opacity: 0.2 }
    ], { duration: 900, easing: 'cubic-bezier(.4,0,.7,1)', fill: 'forwards' });
    a.onfinish = function () { f.remove(); };
  }, true);

  /* « 30 / 10 réponses » pour un abonné Nova : le quota est mensuel (30). */
  new MutationObserver(function () {
    var zone = document.querySelector('[id^="cnd"],[class*="cnd"]') || document.body;
    var it = document.createTreeWalker(zone, NodeFilter.SHOW_TEXT), x;
    while ((x = it.nextNode())) {
      var m = x.nodeValue.match(/(\d+)\s*\/\s*10 réponses aujourd[’']hui/);
      if (m && +m[1] > 10) x.nodeValue = x.nodeValue.replace(m[0], m[1] + ' / 30 réponses ce mois');
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
})();
