/* v49 : panneau d'enregistrement unique, simple et complet (chrono, Pause/Reprendre, Terminer). Remplace les pastilles flottantes. */
(function () {
  'use strict';
  if (window.__cn49) return; window.__cn49 = 1;
  try {
    var st = document.createElement('style');
    st.textContent = '#v11t0,#cn29p{display:none!important}' +
      '#cn49{position:fixed;left:12px;right:12px;bottom:calc(14px + env(safe-area-inset-bottom,0px));z-index:130;background:#111827;color:#fff;border-radius:22px;padding:14px 16px 16px;box-shadow:0 10px 34px #000a;font-family:system-ui,sans-serif;border:1px solid #ffffff1f}' +
      '#cn49 .h{display:flex;align-items:center;justify-content:center;gap:10px}' +
      '#cn49 .d{width:12px;height:12px;border-radius:50%;background:#ef4444;animation:cn49b 1s infinite}' +
      '#cn49.p .d{background:#94a3b8;animation:none}' +
      '#cn49 .t{font:800 40px/1 system-ui;font-variant-numeric:tabular-nums;letter-spacing:.02em}' +
      '#cn49 .s{text-align:center;font:600 13px/1.2 system-ui;opacity:.7;margin:6px 0 12px}' +
      '#cn49 .b{display:flex;gap:10px}' +
      '#cn49 button{flex:1;border:0;border-radius:16px;padding:15px 8px;font:800 16px/1 system-ui;color:#fff;cursor:pointer}' +
      '#cn49 .bp{background:#334155}#cn49 .bs{background:#dc2626}' +
      '@keyframes cn49b{0%,100%{opacity:1}50%{opacity:.25}}';
    document.head.appendChild(st);
  } catch (e) {}
  var box = null, tt = null, ss = null, bp = null;
  function active() {
    try { return typeof mr !== 'undefined' && mr && (mr.state === 'recording' || mr.state === 'paused'); } catch (e) { return false; }
  }
  function build() {
    box = document.createElement('div'); box.id = 'cn49'; box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Enregistrement audio');
    box.innerHTML = '<div class="h"><span class="d"></span><span class="t">00:00</span></div><div class="s">Enregistrement en cours</div>' +
      '<div class="b"><button type="button" class="bp">⏸ Pause</button><button type="button" class="bs">⏹ Terminer</button></div>';
    tt = box.querySelector('.t'); ss = box.querySelector('.s'); bp = box.querySelector('.bp');
    bp.onclick = function () { var b = document.getElementById('cn29p'); if (b && b.click) b.click(); else { try { if (mr.state === 'recording') mr.pause(); else mr.resume(); } catch (e) {} } };
    box.querySelector('.bs').onclick = function () { try { if (typeof rec === 'function') rec(); else mr.stop(); } catch (e) {} };
    document.body.appendChild(box);
  }
  function drop() { if (box) { try { box.remove(); } catch (e) {} } box = tt = ss = bp = null; }
  var t0 = 0, acc = 0, last = 0, wasPaused = false;
  function tick() {
    try {
      if (!active()) { drop(); t0 = 0; return; }
      if (!box) { build(); acc = 0; last = Date.now(); wasPaused = false; }
      var src = document.getElementById('v11t0'), m = src && /(\d+:)?\d\d:\d\d/.exec(src.textContent || '');
      var paused = mr.state === 'paused';
      if (m) tt.textContent = m[0];
      else { var now = Date.now(); if (!wasPaused) acc += now - last; last = now; var s = Math.floor(acc / 1000), p = function (n) { return (n < 10 ? '0' : '') + n; }; tt.textContent = s >= 3600 ? Math.floor(s / 3600) + ':' + p(Math.floor(s % 3600 / 60)) + ':' + p(s % 60) : p(Math.floor(s / 60)) + ':' + p(s % 60); }
      last = Date.now(); wasPaused = paused;
      box.classList.toggle('p', paused);
      ss.textContent = paused ? 'En pause' : 'Enregistrement en cours';
      bp.textContent = paused ? '▶ Reprendre' : '⏸ Pause';
    } catch (e) {}
  }
  setInterval(tick, 250);
})();
