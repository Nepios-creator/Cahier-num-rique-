/* v50 : 1) apparence (Clair / Sombre / Sépia)  2) le clavier ne cache plus la zone d'écriture  3) « Reprendre la lecture » seulement au moment de lancer une lecture. */
(function () {
  'use strict';
  if (window.__cn50) return; window.__cn50 = 1;
  var $ = function (s) { return document.querySelector(s); };
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  /* ---------- 1) Apparence ---------- */
  var SK = {
    light: { n: 'Clair', i: '☀️', d: 'Fond blanc, comme aujourd’hui', bg: '#f3f4fb', fg: '#12142b', bar: true },
    dark: { n: 'Sombre', i: '🌙', d: 'Fond gris foncé, doux la nuit', bg: '#262624', fg: '#faf9f5', bar: false },
    sepia: { n: 'Sépia', i: '📖', d: 'Fond crème, repose les yeux', bg: '#f4ecd8', fg: '#3b2f1e', bar: true }
  };
  try {
    var st = document.createElement('style');
    st.textContent =
      ':root[data-skin="dark"]{--bg:#262624;--ink:#faf9f5;--mut:#faf9f5a6;--card:#30302e;--line:#ffffff1f;--acc:#d97757;color-scheme:dark}' +
      ':root[data-skin="sepia"]{--bg:#f4ecd8;--ink:#3b2f1e;--mut:#3b2f1e99;--card:#fbf5e6;--line:#3b2f1e24;--acc:#a0612b;color-scheme:light}' +
      ':root[data-skin="dark"] body,:root[data-skin="sepia"] body{background:var(--bg)!important;color:var(--ink)}' +
      '#v28c,#v28m{display:none!important}' +
      '#cn50a{position:fixed;inset:0;z-index:200;background:#0008;display:flex;align-items:flex-end;justify-content:center}' +
      '#cn50a .bx{width:100%;max-width:520px;background:var(--card,#fff);color:var(--ink,#12142b);border-radius:22px 22px 0 0;padding:18px 16px calc(18px + env(safe-area-inset-bottom,0px));box-shadow:0 -10px 40px #0006}' +
      '#cn50a h3{margin:0 0 12px;font:800 18px/1.2 system-ui}' +
      '#cn50a button{display:flex;align-items:center;gap:12px;width:100%;text-align:left;border:2px solid var(--line,#0002);background:transparent;color:inherit;border-radius:16px;padding:12px 14px;margin:0 0 10px;font:700 16px/1.25 system-ui;cursor:pointer}' +
      '#cn50a button.on{border-color:var(--acc,#4f46e5)}' +
      '#cn50a .sw{width:38px;height:38px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:20px;border:1px solid #0003;flex:none}' +
      '#cn50a small{display:block;font:500 13px/1.2 system-ui;opacity:.7;margin-top:2px}' +
      '#cn50a .x{justify-content:center;margin:2px 0 0}';
    document.head.appendChild(st);
  } catch (e) {}

  function bars(k) {
    try {
      var C = window.Capacitor, P = C && C.Plugins && C.Plugins.Theme;
      if (P && P.set) P.set({ bg: SK[k].bg, light: SK[k].bar });
    } catch (e) {}
  }
  function apply(k) {
    if (!SK[k]) k = 'light';
    var r = document.documentElement;
    r.dataset.theme = k === 'dark' ? 'dark' : 'light';
    if (k === 'light') delete r.dataset.skin; else r.dataset.skin = k;
    try { var m = $('meta[name="theme-color"]'); if (m) m.setAttribute('content', SK[k].bg); } catch (e) {}
    bars(k);
  }
  function cur() { var k = lsGet('cn50_skin'); return SK[k] ? k : 'light'; }
  var saved = lsGet('cn50_skin');
  if (saved && SK[saved]) apply(saved);
  else if (window.matchMedia && matchMedia('(prefers-color-scheme:dark)').matches) { /* l'ancien mode automatique : on garde le sombre */ apply('dark'); lsSet('cn50_skin', 'dark'); }
  else bars('light');

  function chooser() {
    var o = document.getElementById('cn50a'); if (o) o.remove();
    o = document.createElement('div'); o.id = 'cn50a';
    var h = '<div class="bx" role="dialog" aria-label="Apparence"><h3>🎨 Apparence</h3>';
    Object.keys(SK).forEach(function (k) {
      h += '<button type="button" data-k="' + k + '"' + (cur() === k ? ' class="on"' : '') + '><span class="sw" style="background:' + SK[k].bg + ';color:' + SK[k].fg + '">' + SK[k].i + '</span><span>' + SK[k].n + (cur() === k ? ' ✓' : '') + '<small>' + SK[k].d + '</small></span></button>';
    });
    h += '<button type="button" class="x">Fermer</button></div>';
    o.innerHTML = h;
    o.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button') : null;
      if (b && b.dataset.k) { lsSet('cn50_skin', b.dataset.k); apply(b.dataset.k); o.remove(); return; }
      if (b || e.target === o) o.remove();
    });
    document.body.appendChild(o);
  }
  window.th = chooser; window.cn50Apparence = chooser;
  var menu0 = window.menu;
  if (typeof menu0 === 'function') window.menu = function () {
    var r = menu0.apply(this, arguments);
    try { document.querySelectorAll('button[onclick="th()"]').forEach(function (b) { b.textContent = '🎨 Apparence'; }); } catch (e) {}
    return r;
  };

  /* ---------- 2) Clavier : le curseur reste visible ---------- */
  function vh() { return (window.visualViewport && visualViewport.height) || window.innerHeight; }
  function scroller(e) {
    while (e && e !== document.body && e !== document.documentElement) {
      var cs = getComputedStyle(e);
      if (/(auto|scroll)/.test(cs.overflowY) && e.scrollHeight > e.clientHeight + 2) return e;
      e = e.parentElement;
    }
    return document.scrollingElement || document.documentElement;
  }
  function follow() {
    try {
      var a = document.activeElement; if (!a || a === document.body) return;
      var rect = null;
      if (a.isContentEditable) {
        var s = getSelection(); if (!s || !s.rangeCount) return;
        var rc = s.getRangeAt(0).getClientRects(); rect = rc.length ? rc[rc.length - 1] : null;
        if (!rect || (!rect.height && !rect.width)) return;
      } else if (/^(TEXTAREA|INPUT)$/.test(a.tagName)) {
        rect = a.getBoundingClientRect();
      } else return;
      var bottom = vh() - 28, top = 130, d = 0;
      if (rect.bottom > bottom) d = rect.bottom - bottom + 24;
      else if (rect.top < top && a.isContentEditable) d = rect.top - top - 12;
      if (d) { var sc = scroller(a); sc.scrollTop += d; }
    } catch (e) {}
  }
  var tmr = 0;
  function soon(ms) { clearTimeout(tmr); tmr = setTimeout(follow, ms || 60); }
  ['input', 'keyup', 'click'].forEach(function (ev) { document.addEventListener(ev, function () { soon(40); }, true); });
  document.addEventListener('focusin', function () { setTimeout(follow, 120); setTimeout(follow, 400); setTimeout(follow, 800); }, true);
  document.addEventListener('selectionchange', function () { soon(80); });
  window.addEventListener('resize', function () { soon(60); setTimeout(follow, 350); });
  if (window.visualViewport) visualViewport.addEventListener('resize', function () { soon(60); setTimeout(follow, 350); });

  /* ---------- 3) « Reprendre la lecture » : seulement quand on lance une lecture ---------- */
  function savedRead() {
    try {
      var s = JSON.parse(lsGet('cn_lecture') || 'null'), q = lsGet('cn_lecture_q');
      if (!s || !q || !(s.i > 0) || Date.now() - s.t > 3 * 864e5) return null;
      return s;
    } catch (e) { return null; }
  }
  var lire0 = window.lire;
  if (typeof lire0 === 'function') window.lire = function () {
    try {
      var busy = typeof V9 !== 'undefined' && V9 && V9.st, s = savedRead();
      var same = s && s.src && typeof pg !== 'undefined' && pg && s.src.pid && s.src.pid === pg.id;
      if (!busy && same && typeof window.cnReprendre === 'function') {
        var o = document.getElementById('cn50a'); if (o) o.remove();
        o = document.createElement('div'); o.id = 'cn50a';
        var pc = s.n ? Math.min(100, Math.round(Math.min(s.i, s.n) * 100 / s.n)) : 0, args = arguments, self = this;
        o.innerHTML = '<div class="bx" role="dialog" aria-label="Lecture"><h3>🔊 Lecture à voix haute</h3>' +
          '<button type="button" data-a="r"><span class="sw">▶</span><span>Reprendre la lecture<small>Là où vous étiez (' + pc + ' %)</small></span></button>' +
          '<button type="button" data-a="n"><span class="sw">↺</span><span>Nouvelle lecture<small>Depuis le début de cette page</small></span></button>' +
          '<button type="button" class="x">Annuler</button></div>';
        o.addEventListener('click', function (e) {
          var b = e.target.closest ? e.target.closest('button') : null, a = b && b.dataset.a;
          if (a || b || e.target === o) o.remove();
          if (a === 'r') window.cnReprendre();
          else if (a === 'n') lire0.apply(self, args);
        });
        document.body.appendChild(o);
        return;
      }
    } catch (e) {}
    return lire0.apply(this, arguments);
  };
})();
