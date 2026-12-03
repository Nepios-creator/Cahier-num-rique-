/* Carnet intelligent : choix de l'espace au paiement (CAHIER ou CARNET), bouton d'entrée, ouverture après paiement.
   À charger en DERNIER (après v32.js, v45/v46 et tous les carnet-*.js). N'altère pas le parcours du Cahier :
   tant que l'espace « carnet » n'est pas choisi, window.cnEspace32 vaut « cahier » et rien ne change. */
(function () {
  'use strict';
  var CC = window.CC; if (!CC || CC.pay) return; CC.pay = 1;
  var esc = CC.esc, saved = false, prevEarly;
  window.cnEspace32 = 'cahier';
  function setEsp(e) {
    window.cnEspace32 = e;
    if (e === 'carnet') { if (!saved) { prevEarly = window.cnEarly32; saved = true; } window.cnEarly32 = true; }   /* l'accès « Cahier » déjà valide ne doit pas confirmer un paiement Carnet */
    else if (saved) { window.cnEarly32 = prevEarly; saved = false; }
  }
  var root = function () { return (typeof app !== 'undefined' && app) || document.getElementById('app'); };
  var head = function (t) { return '<div class=top><img class=lg src=icon-192.png alt=""><h1>' + t + '</h1></div>'; };
  var BOX = 'display:block;width:100%;text-align:left;border-radius:16px;padding:16px;margin:12px 0;color:#fff;border:0;font:inherit;cursor:pointer';

  /* Écran 1 : choix de l'espace (deux univers visuellement et verbalement distincts) */
  function hideCC() { var c = document.getElementById('cc'); if (c) c.hidden = true; document.body.style.overflow = ''; }
  function chooser() {
    var a = root(); if (!a) return; hideCC();
    a.innerHTML = head('Que voulez-vous activer ?') + '<div style="padding:0 4px"><p class=hint>Deux espaces différents, deux abonnements. Choisissez celui qui correspond à votre usage.</p><div id="ch-ca"></div>' +
      '<button id="ch-c" style="' + BOX + ';background:#2f5fb3"><div style="font-size:34px">🎓📓</div><div style="font-size:12px;letter-spacing:.12em;opacity:.8">POUR LES ÉTUDIANTS</div><b style="font-size:21px">CAHIER numérique</b><div style="opacity:.9;margin-top:4px">Notes de cours, audios de cours, révisions, TFC et mémoire.</div></button>' +
      '<button id="ch-n" style="' + BOX + ';background:#1b2a41;border:2px solid #c9a24b"><div style="font-size:34px">💼🗂️</div><div style="font-size:12px;letter-spacing:.12em;color:#c9a24b">POUR LE BUREAU ET LES RESPONSABLES</div><b style="font-size:21px;color:#c9a24b">CARNET intelligent</b><div style="opacity:.9;margin-top:4px">Dossiers, réunions enregistrées, procès-verbaux, agenda avec rappels, calculatrice, devises.</div></button>' +
      '<p class=hint>Même tarif pour les deux : mensuel, trimestriel ou annuel.</p><button id="ch-o">Se déconnecter</button></div>';
    var on = function (s, f) { var e = document.querySelector(s); if (e) e.onclick = f; };
    on('#ch-c', function () { confirmer('cahier'); }); on('#ch-n', function () { confirmer('carnet'); });
    on('#ch-o', function () { if (typeof window.v6out === 'function') window.v6out(); });
    CC.acces().then(function (r) {
      var z = document.getElementById('ch-ca'); if (!z || !r || !r.actif) return;
      z.innerHTML = '<button id="ch-open" style="' + BOX + ';background:#c9a24b;color:#111"><b>💼 Votre Carnet est actif — Ouvrir</b></button>';
      document.getElementById('ch-open').onclick = function () { setEsp('cahier'); CC.open(); };
    }).catch(function () {});
  }

  /* Écran 2 : confirmation explicite de l'espace choisi, avant toute formule ou tout numéro */
  function confirmer(esp) {
    var a = root(); if (!a) return; hideCC(); var car = esp === 'carnet';
    a.innerHTML = head('Vérifiez votre choix') + '<div style="padding:0 4px"><div style="border-radius:16px;padding:18px;text-align:center;color:' + (car ? '#c9a24b' : '#fff') + ';background:' + (car ? '#1b2a41;border:2px solid #c9a24b' : '#2f5fb3') + '"><div style="font-size:44px">' + (car ? '💼' : '🎓') + '</div><div style="font-size:12px;letter-spacing:.12em">VOUS ALLEZ PAYER L’ESPACE</div><b style="font-size:24px">' + (car ? 'CARNET intelligent' : 'CAHIER numérique') + '</b><div style="opacity:.9;margin-top:6px">' + (car ? 'Bureau · réunions · PV · agenda' : 'Étudiants · cours · révisions · TFC') + '</div></div>' +
      '<p class=hint>' + (car ? 'Cet abonnement n’ouvre pas le Cahier des étudiants.' : 'Cet abonnement n’ouvre pas le Carnet de bureau.') + '</p><button class="p" id="cf-go">✅ Oui, continuer vers le paiement</button><button id="cf-ch">↩ Changer d’espace</button></div>';
    document.getElementById('cf-ch').onclick = function () { setEsp('cahier'); chooser(); };
    document.getElementById('cf-go').onclick = function () {
      setEsp(esp);
      if (typeof window.adgOpt === 'function') window.adgOpt();   /* écran des formules du Cahier (v32), l'espace est transmis au serveur */
      else if (window.cnPay32 && window.cnPay32.open) window.cnPay32.open();
    };
  }
  CC.choisirEspace = function (esp) { if (esp) confirmer(esp); else chooser(); };

  /* Comptes sans accès Cahier : l'écran d'attente devient le choix d'espace */
  var ow = window.v6wait;
  window.v6wait = function () {
    try { if (CC.ADMIN_ONLY || window.cnEspace32 === 'carnet' || (typeof D !== 'undefined' && D && D.stt === 'suspendu')) return ow ? ow.apply(this, arguments) : undefined; } catch (e) {}
    return chooser();
  };

  /* Après un paiement Carnet confirmé : ouvrir le Carnet (jamais le Cahier) */
  var og = window.v6gate;
  window.v6gate = async function () {
    if (window.cnEspace32 === 'carnet') {
      var r = await CC.acces();
      if (r && r.actif) { setEsp('cahier'); return CC.open(); }
      if (typeof window.toast === 'function') window.toast('Paiement pas encore confirmé. Patientez un instant.');
      return;
    }
    return og ? og.apply(this, arguments) : undefined;
  };

  /* Accueil du Cahier : bouton 💼 ; sortie du parcours Carnet = retour à l'espace « cahier » */
  var oh = window.home;
  window.home = function () {
    var r = oh ? oh.apply(this, arguments) : undefined;
    try {
      if (window.cnEspace32 === 'carnet') setEsp('cahier');
      var ag = document.querySelector('#app button[onclick="agenda()"]');
      var ib = document.getElementById('v6ib'), ref = ib || ag;   /* même rangée et même style que 📥 (notes reçues) et 📅 (horaires) */
      if (ref && ref.parentNode && !document.getElementById('cc-btn') && (!CC.ADMIN_ONLY || (typeof D !== 'undefined' && D && D.adm))) { var b = document.createElement('button'); b.id = 'cc-btn'; b.title = 'Carnet intelligent (espace bureau)'; b.textContent = '💼'; b.setAttribute('onclick', 'carnetOpen()'); if (ref.className) b.className = ref.className; var st = ref.getAttribute('style'); if (st) b.setAttribute('style', st); ref.parentNode.insertBefore(b, ib ? ib.nextSibling : ag); }
    } catch (e) {}
    return r;
  };

  /* Rappels : rearmés au chargement si le Carnet est actif (copie locale de l'accès) */
  setTimeout(function () {
    try { if (CC.logged()) { var c = JSON.parse(localStorage.getItem('carnet-acces:' + D.s.email.toLowerCase()) || 'null'); if (c && c.a && c.a.actif) CC.armReminders(); } } catch (e) {}
  }, 2500);
})();
