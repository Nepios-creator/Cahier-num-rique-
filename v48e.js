/* v48e : messages d'erreur propres pour les étudiants. Le détail technique (fournisseur d'IA, codes) n'est visible que par l'administrateur.
   Rappel de limite : 10 utilisations IA par jour pour tous, renouvelées chaque matin à 5h30 (heure de Kinshasa). À charger après v47.js. */
(function () {
  'use strict';
  if (window.__cn48e) return; window.__cn48e = 1;
  var CALM = 'Le service est très sollicité en ce moment. Patientez quelques minutes puis réessayez : vos notes sont intactes.';
  var LIMIT = 'Vous avez utilisé vos 10 utilisations de l’IA pour aujourd’hui. Elles reviennent demain matin à 5h30.';
  var TECH = /mistral|google#|groq|cloudflare|http[_ ]?\d{3}|json_invalide|ia_indisponible|reponse_vide|non_json|failed to fetch|networkerror|saturé|Code ?:|Échec ?:|erreur \d{3}|^erreur$/i;
  var LIM = /limite (du jour|atteinte)|demandes IA du jour|réponses du jour|utilisé vos \d+|Elles? revien(nent|t) demain/i;
  function adm() { try { return !!(typeof D !== 'undefined' && D && D.adm); } catch (e) { return false; } }

  /* Garde le détail technique de la dernière erreur serveur : affiché uniquement à l'administrateur. */
  try {
    var f0 = window.fetch;
    window.fetch = function (u) {
      var p = f0.apply(this, arguments);
      try { if (String(u && u.url || u).indexOf('/functions/v1/') >= 0) p.then(function (r) { if (!r.ok) r.clone().json().then(function (j) { window.__cn48d = (j && (j.detail || j.error)) || ''; }).catch(function () {}); }).catch(function () {}); } catch (e) {}
      return p;
    };
  } catch (e) {}

  window.cn48Friendly = function (m) {
    if (typeof m !== 'string') return m;
    if (adm()) return m;
    if (LIM.test(m)) return LIMIT;
    if (TECH.test(m)) return CALM;
    return m;
  };

  /* Toutes les bulles d'information passent par ici. */
  try {
    var t0 = window.toast;
    if (typeof t0 === 'function') window.toast = function (m) { var a = Array.prototype.slice.call(arguments); a[0] = window.cn48Friendly(m); return t0.apply(this, a); };
  } catch (e) {}

  /* Messages des fonctions « Demande », « Langues », « TFC », « Cartes » (cnxErr). */
  try {
    var e0 = window.cnxErr;
    window.cnxErr = function (e) {
      var k = String(e == null ? '' : e);
      if (k === 'limite' || k === 'limite_atteinte') return LIMIT;
      if (k === 'hors_rdc' && window.cn48Block) { try { window.cn48Block('hard'); } catch (x) {} return 'Cette application fonctionne uniquement en République démocratique du Congo.'; }
      if (k === 'profil_requis' && window.cn48Profil) { try { window.cn48Profil(true); } catch (x) {} return 'Indiquez d’abord votre faculté et votre niveau.'; }
      if (k === 'ia_indisponible' || k === 'erreur' || /^(mistral|groq|google|cloudflare)_/.test(k)) return adm() ? ('Échec : ' + k + (window.__cn48d ? ' — ' + window.__cn48d : '')) : CALM;
      var r = typeof e0 === 'function' ? e0(e) : k;
      return window.cn48Friendly(r);
    };
  } catch (e) {}
})();
