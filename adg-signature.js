/* Signature discrète « by Answer Digital » (logo en 14 carrés, identique à adg.js) en bas du Cahier et du Carnet. */
(function () {
  'use strict';
  if (window.__adgSig) return; window.__adgSig = 1;
  var CELLS = [[2,0,'#a3e635'],[3,0,'#bef264'],[4,0,'#bef264'],[1,1,'#4ade80'],[2,1,'#a3e635'],[3,1,'#a3e635'],[4,1,'#bef264'],[1,2,'#4ade80'],[2,2,'#4ade80'],[3,2,'#a3e635'],[0,3,'#2dd4bf'],[1,3,'#2dd4bf'],[2,3,'#4ade80'],[0,4,'#22d3ee']];
  var LOGO = function (s) {
    return '<svg width="' + s + '" height="' + s + '" viewBox="0 0 325 325" aria-hidden="true">' + CELLS.map(function (a) {
      return '<rect x="' + a[0] * 67 + '" y="' + a[1] * 67 + '" width="58" height="58" rx="13" fill="' + a[2] + '"/>';
    }).join('') + '</svg>';
  };
  var HTML = '<div class="adg-sig" role="contentinfo">' + LOGO(16) + '<span>by <b>Answer Digital</b></span></div>';
  try {
    var st = document.createElement('style');
    st.textContent = '.adg-sig{display:flex;align-items:center;justify-content:center;gap:7px;margin:22px 0 10px;font:12px/1.2 system-ui,-apple-system,"Segoe UI",sans-serif;color:inherit;opacity:.5;letter-spacing:.02em;-webkit-user-select:none;user-select:none}.adg-sig b{font-weight:700}';
    document.head.appendChild(st);
  } catch (e) {}
  var put = function (el) { if (el && !el.querySelector(':scope > .adg-sig')) el.insertAdjacentHTML('beforeend', HTML); };
  /* Cahier : accueil */
  try {
    var h0 = window.home;
    if (typeof h0 === 'function') window.home = function () { var r = h0.apply(this, arguments); put(document.getElementById('app')); return r; };
  } catch (e) {}
  /* Carnet : chaque écran */
  var tryCarnet = function () {
    var CC = window.CC; if (!CC || CC.__sig || typeof CC.go !== 'function') return false; CC.__sig = 1;
    var go0 = CC.go;
    CC.go = function () { var r = go0.apply(this, arguments); setTimeout(function () { put(document.getElementById('cc-main')); }, 60); setTimeout(function () { put(document.getElementById('cc-main')); }, 600); return r; };
    return true;
  };
  if (!tryCarnet()) window.addEventListener('load', tryCarnet);
  try { if (typeof home === 'function' && document.getElementById('app') && document.getElementById('app').querySelector('.top')) put(document.getElementById('app')); } catch (e) {}
})();
/* Chargement de v47.js (Compléter en place / Leçon complète), après tous les autres scripts. */
(function () {
  if (window.__cn47load) return; window.__cn47load = 1;
  var go = function () { var s = document.createElement('script'); s.src = 'v47.js?v=2'; s.onload = function () { var e = document.createElement('script'); e.src = 'v48e.js?v=1'; e.onload = function () { var g = document.createElement('script'); g.src = 'v48.js?v=2'; g.onload = function () { var h = document.createElement('script'); h.src = 'v49.js?v=1'; h.onload = function () { var j = document.createElement('script'); j.src = 'v50.js?v=1'; j.onload = function () { var k = document.createElement('script'); k.src = 'v51.js?v=2'; k.onload = function () { var l = document.createElement('script'); l.src = 'v52.js?v=1'; l.onload = function () { var m = document.createElement('script'); m.src = 'v53.js?v=1'; document.body.appendChild(m); }; document.body.appendChild(l); }; document.body.appendChild(k); }; document.body.appendChild(j); }; document.body.appendChild(h); }; document.body.appendChild(g); }; document.body.appendChild(e); }; document.body.appendChild(s); };
  if (document.readyState === 'complete') go(); else window.addEventListener('load', go);
})();
