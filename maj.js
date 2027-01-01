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

/* Charge la présentation de l'offre Nova. */
document.head.appendChild(Object.assign(document.createElement('script'), { src: 'nova-offres.js?v=1' }));

/* Charge les compteurs et messages de limite Nova. */
document.head.appendChild(Object.assign(document.createElement('script'), { src: 'nova-limites.js?v=1' }));

/* Charge l'écran d'achat des packs Examen. */
document.head.appendChild(Object.assign(document.createElement('script'), { src: 'nova-packs.js?v=2' }));

/* Bouton d'essai des packs, visible par l'administrateur seul. */
document.head.appendChild(Object.assign(document.createElement('script'), { src: 'nova-bouton.js?v=1' }));

/* Confirmation plein écran après achat d'un pack. */
document.head.appendChild(Object.assign(document.createElement('script'), { src: 'nova-succes.js?v=1' }));
