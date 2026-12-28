/* Mot de passe temporaire : si le compte porte cn_mdp_temp=true, un nouveau mot de passe est exigé avant d'ouvrir le Cahier.
   Ne lit et ne modifie aucune donnée du Cahier. */
(function () {
  'use strict';
  if (window.CN_MDP) return; window.CN_MDP = 1;
  var fait = '';
  function temporaire() {
    try {
      if (typeof D === 'undefined' || !D || !D.s || D.s.email === fait) return false;
      var p = JSON.parse(atob(D.s.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      return !!(p.user_metadata && p.user_metadata.cn_mdp_temp === true);
    } catch (e) { return false; }
  }
  function ecran() {
    var o = document.createElement('div'); o.id = 'cn-mdp';
    o.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#0b1020;color:#fff;display:flex;align-items:center;justify-content:center;padding:20px;font:16px/1.45 system-ui,sans-serif';
    var champ = 'display:block;width:100%;box-sizing:border-box;margin:8px 0;padding:12px;border-radius:10px;border:1px solid #456;background:#fff;color:#111;font:inherit';
    var bouton = 'display:block;width:100%;margin-top:10px;padding:12px;border-radius:10px;border:0;font:inherit;cursor:pointer;';
    o.innerHTML = '<form style="width:100%;max-width:360px"><h2>Choisissez un nouveau mot de passe</h2><p>Votre mot de passe était temporaire. Vos cahiers sont conservés.</p>' +
      '<input id="cn-m1" type="password" autocomplete="new-password" placeholder="Nouveau mot de passe (6 caractères min.)" style="' + champ + '">' +
      '<input id="cn-m2" type="password" autocomplete="new-password" placeholder="Répétez le mot de passe" style="' + champ + '">' +
      '<p id="cn-msg" style="color:#ffb4a9;min-height:22px"></p>' +
      '<button id="cn-ok" style="' + bouton + 'background:#c9a24b;color:#111">Enregistrer et ouvrir mon cahier</button>' +
      '<button id="cn-non" type="button" style="' + bouton + 'background:transparent;color:#fff">Se déconnecter</button></form>';
    document.body.appendChild(o);
    var msg = o.querySelector('#cn-msg'), ok = o.querySelector('#cn-ok');
    o.querySelector('#cn-non').onclick = function () { o.remove(); out(); };
    o.querySelector('form').onsubmit = async function (e) {
      e.preventDefault();
      var a = o.querySelector('#cn-m1').value, b = o.querySelector('#cn-m2').value;
      if (a.length < 6) { msg.textContent = '6 caractères minimum.'; return; }
      if (a !== b) { msg.textContent = 'Les deux mots de passe sont différents.'; return; }
      ok.disabled = true; msg.textContent = 'Enregistrement…';
      try {
        await tok();
        await api('/auth/v1/user', { m: 'PUT', b: { password: a, data: { cn_mdp_temp: false } } });
      } catch (x) {
        ok.disabled = false;
        msg.textContent = x && x.error_code === 'same_password' ? 'Choisissez un mot de passe différent du temporaire.' : 'Impossible pour le moment. Vérifiez la connexion et réessayez.';
        return;
      }
      fait = D.s.email;
      try { setS(await api('/auth/v1/token?grant_type=refresh_token', { m: 'POST', b: { refresh_token: D.s.refresh_token } }, 0)); raw(); } catch (x) {}
      o.remove();
      try { await sync(); } catch (x) {}
      if (typeof window.home === 'function') window.home();
    };
  }
  setInterval(function () { if (!document.getElementById('cn-mdp') && temporaire()) ecran(); }, 500);
})();
