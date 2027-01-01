/* Bouton d'essai « Packs examen », visible uniquement par le compte administrateur. */
(function () {
  'use strict';
  if (window.__cnBouton) return; window.__cnBouton = 1;
  var vu = '';
  function verifier() {
    var base, cle, jeton;
    try { base = SB; cle = KEY; jeton = D.s.access_token; } catch (e) { jeton = ''; }
    var b = document.getElementById('nova-essai');
    if (!jeton) { vu = ''; if (b) b.remove(); return; }
    if (jeton === vu) return;
    vu = jeton;
    var h = { apikey: cle, Authorization: 'Bearer ' + jeton };
    fetch(base + '/auth/v1/user', { headers: h }).then(function (r) { return r.json(); }).then(function (u) {
      return fetch(base + '/rest/v1/cn_profils?select=est_admin&user_id=eq.' + u.id, { headers: h }).then(function (r) { return r.json(); });
    }).then(function (l) {
      var ancien = document.getElementById('nova-essai');
      if (!l || !l[0] || l[0].est_admin !== true) { if (ancien) ancien.remove(); return; }
      if (ancien) return;
      var n = document.createElement('button'); n.id = 'nova-essai'; n.type = 'button'; n.textContent = 'Packs examen (essai)';
      n.style.cssText = 'position:fixed;left:12px;bottom:90px;z-index:99990;border:0;border-radius:999px;padding:12px 16px;background:#111827;color:#fff;font:700 14px system-ui;box-shadow:0 6px 18px rgba(0,0,0,.3)';
      n.onclick = function () { if (window.cnPacks) window.cnPacks(); };
      document.body.appendChild(n);
    }).catch(function () { vu = ''; });
  }
  setInterval(verifier, 3000);
})();
