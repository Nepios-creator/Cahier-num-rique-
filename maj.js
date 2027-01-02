/* Notes de mise a jour : a chaque nouvelle version, changer "v" et les "notes".
   Tous les utilisateurs voient alors automatiquement une carte Nouveautes a leur prochaine ouverture. */
window.CN_MAJ = {
  v: '2026.11.28a',
  titre: 'Important : enregistrement audio',
  notes: [
    'IMPORTANT : pendant un enregistrement audio, n\u2019\u00e9teignez pas l\u2019\u00e9cran. Le t\u00e9l\u00e9phone coupe alors le micro et l\u2019enregistrement est perdu.',
    'Apr\u00e8s avoir lanc\u00e9 l\u2019enregistrement, touchez \u00ab \u2699 Outils \u00bb puis \u00ab Mode sombre \u00bb : l\u2019\u00e9cran devient noir sans s\u2019\u00e9teindre et l\u2019enregistrement continue sans rien perdre.'
  ]
};

/* Charge l'écran « nouveau mot de passe » des comptes à mot de passe temporaire. */
document.head.appendChild(Object.assign(document.createElement('script'), { src: 'mdp-temp.js?v=2' }));

/* Offre Nova : carte, limites, boutique des packs, crédits Cours, bouton d'essai admin, style. */
['nova-offres.js?v=1', 'nova-limites.js?v=1', 'nova-packs.js?v=4', 'nova-cours.js?v=1', 'nova-bouton.js?v=1', 'nova-style.js?v=1'].forEach(function (src) {
  document.head.appendChild(Object.assign(document.createElement('script'), { src: src }));
});

/* Bouton « Recharger » pour les abonnés Nova. */
(function () {
  var vu = '';
  setInterval(function () {
    var jeton = '', base, cle;
    try { base = SB; cle = KEY; jeton = D.s.access_token; } catch (e) {}
    if (jeton === vu) return;
    vu = jeton;
    var ancien = document.getElementById('nova-recharge');
    if (!jeton) { if (ancien) ancien.remove(); return; }
    fetch(base + '/rest/v1/rpc/cn_mon_nova', { method: 'POST', headers: { apikey: cle, Authorization: 'Bearer ' + jeton, 'Content-Type': 'application/json' }, body: '{}' })
      .then(function (r) { return r.ok ? r.json() : null; }).then(function (n) {
        var b = document.getElementById('nova-recharge');
        if (!n) { if (b) b.remove(); return; }
        if (b) return;
        b = document.createElement('button'); b.id = 'nova-recharge'; b.type = 'button'; b.textContent = '⚡ Recharger';
        b.style.cssText = 'position:fixed;left:12px;bottom:90px;z-index:9990;border:0;border-radius:999px;padding:11px 16px;background:linear-gradient(135deg,#6366f1,#8b5cf6);color:#fff;font:700 14px system-ui;box-shadow:0 6px 18px rgba(79,70,229,.4)';
        b.onclick = function () { if (window.cnPacks) window.cnPacks(); };
        document.body.appendChild(b);
      }).catch(function () { vu = ''; });
  }, 3000);
})();
