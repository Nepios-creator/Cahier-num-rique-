/* Carnet intelligent : extensions — suivi des actions (tâches), verrouillage par code, modèles de documents, partage WhatsApp.
   À charger APRÈS carnet-audio/agenda/outils/demande et AVANT carnet-pay.js. N'altère pas le Cahier. */
(function () {
  'use strict';
  var CC = window.CC; if (!CC || CC.plus) return; CC.plus = 1;
  var esc = CC.esc, $ = CC.$, T = CC.toast, DAY = 864e5;
  var S = function () { var s = CC.S(); s.tasks = s.tasks || []; return s; };
  var sod = function (t) { var d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  var nz = function (s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); };
  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  var ymd = function (t) { var d = new Date(t); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  var fd = function (t) { return new Date(t).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }); };
  var JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  var MOIS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
  var RE_MOIS = new RegExp('\\b(\\d{1,2}|1er) (' + MOIS.join('|') + ')(?: (\\d{4}))?');

  /* ---------- Échéance en français (« vendredi », « 15 décembre », « dans 3 jours », « 20/12 »…) ---------- */
  function parseDue(txt, base) {
    var s = nz(txt), b = sod(base || Date.now()), m; if (!s.trim()) return null;
    if (/apres[- ]demain/.test(s)) return b + 2 * DAY; if (/demain/.test(s)) return b + DAY; if (/aujourd/.test(s)) return b;
    if ((m = s.match(/dans (\d{1,3}) (jour|semaine|mois)/))) { var n = +m[1]; if (m[2] === 'jour') return b + n * DAY; if (m[2] === 'semaine') return b + 7 * n * DAY; var dm = new Date(b); dm.setMonth(dm.getMonth() + n); return dm.getTime(); }
    if ((m = s.match(/\b(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2,4}))?\b/)) && +m[2] >= 1 && +m[2] <= 12 && +m[1] >= 1 && +m[1] <= 31) {
      var y = m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : new Date(b).getFullYear(), d = new Date(y, +m[2] - 1, +m[1]);
      if (!m[3] && d.getTime() < b) d.setFullYear(y + 1); return d.getTime();
    }
    if ((m = s.match(RE_MOIS))) {
      var y2 = m[3] ? +m[3] : new Date(b).getFullYear(), d2 = new Date(y2, MOIS.indexOf(m[2]), m[1] === '1er' ? 1 : +m[1]);
      if (!m[3] && d2.getTime() < b) d2.setFullYear(y2 + 1); return d2.getTime();
    }
    if (/fin (du|de) mois/.test(s)) { var e = new Date(b); return new Date(e.getFullYear(), e.getMonth() + 1, 0).getTime(); }
    for (var i = 0; i < 7; i++) if (s.indexOf(JOURS[i]) >= 0) { var diff = (i - new Date(b).getDay() + 7) % 7; return b + (diff || 7) * DAY; }
    return null;
  }
  CC.parseDue = parseDue;

  /* ---------- Tâches ---------- */
  function syncEv(t) {   /* une tâche avec échéance future crée un rendez-vous (rappel vocal à 9 h le jour J) */
    var s = CC.S(), e = t.ev ? s.ev.filter(function (x) { return x.id === t.ev; })[0] : null, at = t.due ? t.due + 9 * 3600000 : 0;
    if (t.done || !at || at < Date.now()) { if (e) { s.ev = s.ev.filter(function (x) { return x !== e; }); t.ev = ''; } return; }
    if (!e) { e = { id: CC.uid(), cre: Date.now(), lieu: '', rem: 0, vox: true, done: 0, snooze: 0, fired: 0, note: 'Tâche du carnet' }; s.ev.push(e); t.ev = e.id; }
    e.t = ('✅ ' + t.txt).slice(0, 120); e.at = at;
  }
  function addTask(o) {
    var t = Object.assign({ id: CC.uid(), txt: '', qui: '', due: null, done: 0, src: '', cre: Date.now(), ev: '' }, o);
    S().tasks.push(t); syncEv(t); return t;
  }
  var byId = function (id) { return S().tasks.filter(function (t) { return t.id === id; })[0]; };
  var late = function (t) { return !t.done && t.due && t.due < sod(Date.now()); };
  function row(t) {
    var now = sod(Date.now()), sub = [t.qui, t.due ? (late(t) ? '⚠️ en retard de ' + Math.round((now - t.due) / DAY) + ' j · ' : '') + fd(t.due) : 'sans échéance'].filter(Boolean).join(' · ');
    return '<div style="display:flex;align-items:center;gap:6px;border-bottom:1px solid var(--bd)"><button class="cc-ib" style="width:36px;height:36px;font-size:18px;flex:none" data-a="tkdone:' + t.id + '" aria-label="Terminé">' + (t.done ? '☑️' : '⬜') + '</button>' +
      '<button class="cc-li" style="flex:1;border:0' + (t.done ? ';opacity:.55;text-decoration:line-through' : '') + '" data-a="tkedit:' + t.id + '"><span class="m"><b>' + esc(t.txt) + '</b><small>' + esc(sub) + '</small></span></button></div>';
  }
  var order = function (a, b) { return (a.due || 9e15) - (b.due || 9e15) || a.cre - b.cre; };
  CC.reg('taches', function (el) {
    var s = S(), open = s.tasks.filter(function (t) { return !t.done; }).sort(order), l = open.filter(late), todo = open.filter(function (t) { return !late(t); }),
      done = s.tasks.filter(function (t) { return t.done; }).sort(function (a, b) { return b.done - a.done; }).slice(0, 15);
    el.innerHTML = '<div class="cc-bar"><h2>Tâches à suivre</h2><button class="cc-b1" data-a="tknew">＋ Tâche</button></div>' +
      (l.length ? '<section class="cc-card"><h3>⚠️ En retard (' + l.length + ')</h3>' + l.map(row).join('') + '</section>' : '') +
      '<section class="cc-card"><h3>À faire (' + todo.length + ')</h3>' + (todo.map(row).join('') || '<p class="cc-mut" style="margin:0">Rien en attente. Ouvrez un PV et touchez « Suivre les actions ».</p>') + '</section>' +
      (done.length ? '<section class="cc-card"><h3>Terminées</h3>' + done.map(row).join('') + '</section>' : '') +
      '<p class="cc-mut" style="font-size:12px">Une tâche avec échéance déclenche un rappel à 9 h le jour J (application ouverte ou en arrière-plan).</p>';
  });
  function taskForm(t) {
    CC.sheet({ t: t ? 'Modifier la tâche' : 'Nouvelle tâche', p: t ? '<a href="#" data-a="tkdel:' + t.id + '" style="color:#e07a6e">Supprimer cette tâche</a>' : '', f: [
      { k: 'txt', l: 'Tâche', v: t ? t.txt : '', ph: 'Ex. Envoyer le budget' }, { k: 'qui', l: 'Responsable', v: t ? t.qui : '' }, { k: 'd', l: 'Échéance', type: 'date', v: t && t.due ? ymd(t.due) : '' }], ok: 'Enregistrer' }, function (v) {
      var x = v.txt.trim(); if (!x) return T('Décrivez la tâche'); var due = v.d ? new Date(v.d + 'T00:00:00').getTime() : null;
      if (t) { t.txt = x.slice(0, 200); t.qui = v.qui.trim().slice(0, 80); t.due = due; syncEv(t); } else addTask({ txt: x.slice(0, 200), qui: v.qui.trim().slice(0, 80), due: due });
      CC.save(); if (CC.armReminders) CC.armReminders(); CC.refresh();
    });
  }
  CC.act('tknew', function () { taskForm(null); });
  CC.act('tkedit', function (id) { var t = byId(id); if (t) taskForm(t); });
  CC.act('tkdone', function (id) { var t = byId(id); if (!t) return; t.done = t.done ? 0 : Date.now(); syncEv(t); CC.save(); CC.refresh(); });
  CC.act('tkdel', function (id) {
    var t = byId(id); if (!t || !confirm('Supprimer cette tâche ?')) return; t.done = 1; syncEv(t);
    var s = S(); s.tasks = s.tasks.filter(function (x) { return x.id !== id; }); var sh = $('.cc-sh'); if (sh) sh.remove(); CC.save(); CC.refresh();
  });
  CC.act('track', function (id) {   /* actions d'un PV -> tâches (sans doublon) */
    var d = S().docs.filter(function (x) { return x.id === id; })[0]; if (!d || !d.pv) return; var s = S(), n = 0;
    (d.pv.actions || []).forEach(function (a) {
      if (!a || !a.quoi) return; var key = nz(a.quoi).replace(/\W+/g, ' ').trim();
      if (s.tasks.some(function (t) { return t.src === id && nz(t.txt).replace(/\W+/g, ' ').trim() === key; })) return;
      addTask({ txt: String(a.quoi).slice(0, 200), qui: String(a.qui || '').slice(0, 80), due: parseDue(a.delai, d.cre), src: id }); n++;
    });
    CC.save(); if (CC.armReminders) CC.armReminders(); T(n ? n + ' tâche(s) ajoutée(s)' : 'Déjà suivies'); CC.go('taches');
  });
  var pv0 = CC.docExtras.pv;
  CC.docExtras.pv = function (d, el) {
    if (pv0) pv0(d, el); if (!el) return;
    var n = S().tasks.filter(function (t) { return t.src === d.id; }).length, k = ((d.pv && d.pv.actions) || []).filter(function (x) { return x && x.quoi; }).length;
    if (k) el.insertAdjacentHTML('beforeend', '<div class="cc-row" style="margin-top:10px"><button class="cc-b1" data-a="track:' + d.id + '">' + (n ? '✅ ' + n + ' action(s) suivie(s) — mettre à jour' : '✅ Suivre les ' + k + ' actions') + '</button></div>');
  };

  /* ---------- Partage WhatsApp (texte) ---------- */
  function waText(d) {
    var p = S().prefs, o = [];
    if (d.t === 'pv' && d.pv) {
      var pv = d.pv, L = function (a) { return (a || []).filter(Boolean); };
      o.push('*PROCÈS-VERBAL' + (pv.titre ? ' — ' + pv.titre : '') + '*'); o.push([p.org, pv.date, pv.lieu].filter(Boolean).join(' · '));
      if (L(pv.decisions).length) o.push('\n*Décisions*\n' + L(pv.decisions).map(function (x) { return '• ' + x; }).join('\n'));
      var ac = (pv.actions || []).filter(function (x) { return x && x.quoi; });
      if (ac.length) o.push('\n*Actions*\n' + ac.map(function (x) { return '• ' + [x.qui, x.quoi].filter(Boolean).join(' : ') + (x.delai ? ' (' + x.delai + ')' : ''); }).join('\n'));
      if (pv.prochaine_reunion) o.push('\n*Prochaine réunion* : ' + pv.prochaine_reunion);
    } else {
      o.push('*' + (d.titre || 'Document') + '*'); o.push(String(d.res || (d.h ? CC.plain(d.h) : d.txt) || '').slice(0, 1500));
    }
    if (p.nom) o.push('\n— ' + p.nom + (p.org ? ', ' + p.org : ''));
    return o.filter(function (x) { return x !== ''; }).join('\n');
  }
  CC.act('wa', function (id) { var d = S().docs.filter(function (x) { return x.id === id; })[0]; if (d) window.open('https://wa.me/?text=' + encodeURIComponent(waText(d)), '_blank'); });

  /* ---------- Modèles de documents (rédigés par l'IA à partir de vos indications) ---------- */
  var MOD = [['convocation', '📣', 'Convocation à une réunion'], ['odj', '📋', 'Ordre du jour'], ['cr_culte', '⛪', 'Compte rendu de culte ou d’activité'], ['cr_visite', '🤝', 'Compte rendu de visite'],
    ['lettre', '✉️', 'Lettre officielle'], ['communique', '📢', 'Communiqué'], ['invitation', '🎟️', 'Invitation']];
  CC.reg('modeles', function (el) {
    el.innerHTML = '<div class="cc-bar"><button class="cc-ib" data-a="back">‹</button><h2>Modèles de documents</h2></div><p class="cc-mut">Indiquez l’essentiel : le carnet rédige un document propre. Ce qui manque est laissé entre [crochets] à compléter.</p><section class="cc-card">' +
      MOD.map(function (m) { return '<button class="cc-li" data-a="mod:' + m[0] + '"><span class="i">' + m[1] + '</span><span class="m"><b>' + esc(m[2]) + '</b></span></button>'; }).join('') + '</section>';
  });
  CC.act('mod', function (k) {
    var m = MOD.filter(function (x) { return x[0] === k; })[0]; if (!m) return;
    CC.sheet({ t: m[2], p: 'Écrivez à votre façon, même en vrac.', f: [{ k: 'dest', l: 'Destinataire(s)' }, { k: 'objet', l: 'Objet' }, { k: 'quand', l: 'Date, heure et lieu' }, { k: 'pts', l: 'Points à mentionner', rows: 5 }], ok: 'Rédiger' }, async function (v) {
      var p = S().prefs; T('Rédaction en cours…');
      try {
        var j = await CC.call('modele', { type: k, dest: v.dest, objet: v.objet, quand: v.quand, points: v.pts, org: p.org, nom: p.nom });
        var d = CC.newDoc('note', 'inbox', { titre: String(j.titre || m[2]).slice(0, 150), txt: String(j.texte || ''), modele: k }); CC.go('doc', d.id);
      } catch (e) { T(CC.errTxt ? CC.errTxt(e) : 'Rédaction impossible pour le moment'); }
    });
  });

  /* ---------- Verrouillage par code (local à l'appareil) ---------- */
  var pkey = function () { return 'carnet-pin:' + (CC.logged() ? D.s.email.toLowerCase() : 'local'); };
  var getPin = function () { try { return JSON.parse(localStorage.getItem(pkey()) || 'null'); } catch (e) { return null; } };
  async function hash(salt, pin) {
    var b = new TextEncoder().encode(salt + ':' + pin);
    if (window.crypto && crypto.subtle) { var h = await crypto.subtle.digest('SHA-256', b); return Array.prototype.map.call(new Uint8Array(h), function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
    var x = 0; for (var i = 0; i < b.length; i++) x = (x * 31 + b[i]) >>> 0; return 'w' + x;
  }
  var unlocked = 0, hiddenAt = 0;
  function lockScreen() {
    return new Promise(function (res) {
      var old = document.getElementById('cc-lock'); if (old) old.remove(); var p = getPin(); if (!p) return res(true);
      var o = document.createElement('div'); o.id = 'cc-lock'; o.style.cssText = 'position:fixed;inset:0;z-index:9500;background:#0f1b2d;color:#e8eef7;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;font:16px system-ui,sans-serif;padding:20px;text-align:center';
      o.innerHTML = '<div style="font-size:46px">🔒</div><b style="font-size:20px">Carnet verrouillé</b><span style="color:#8fa3bf">Entrez votre code</span>' +
        '<input id="cc-lk" type="password" inputmode="numeric" autocomplete="off" maxlength="6" style="width:170px;text-align:center;font-size:28px;letter-spacing:.4em;padding:10px;border-radius:12px;border:1px solid #243a59;background:#16263d;color:#fff">' +
        '<div id="cc-lm" style="min-height:20px;color:#e07a6e"></div><button id="cc-lo" style="background:none;border:0;color:#8fa3bf;text-decoration:underline;font:inherit;cursor:pointer">Code oublié ? Se reconnecter</button><button id="cc-lc" style="background:none;border:1px solid #243a59;color:#e8eef7;border-radius:12px;padding:10px 18px;font:inherit;cursor:pointer">‹ Retour au Cahier</button>';
      document.body.appendChild(o); var i = o.querySelector('#cc-lk'), m = o.querySelector('#cc-lm'), fails = 0, wait = 0; setTimeout(function () { i.focus(); }, 50);
      i.oninput = async function () {
        i.value = i.value.replace(/\D/g, ''); if (i.value.length < 4) return; if (Date.now() < wait) { i.value = ''; return; }
        if (await hash(p.s, i.value) === p.h) { unlocked = Date.now(); o.remove(); return res(true); }
        if (i.value.length === 6 || i.value.length >= (p.n || 4)) { fails++; i.value = ''; m.textContent = 'Code incorrect'; if (fails >= 5) { wait = Date.now() + 30000; fails = 0; m.textContent = 'Trop d’essais : patientez 30 s'; } }
      };
      o.querySelector('#cc-lc').onclick = function () { o.remove(); var c = $('#cc'); if (c) c.hidden = true; document.body.style.overflow = ''; res(false); };
      o.querySelector('#cc-lo').onclick = function () {
        if (!confirm('Pour retirer le code, vous devez vous reconnecter avec votre mot de passe. Continuer ?')) return;
        try { localStorage.removeItem(pkey()); } catch (e) {} o.remove(); var c = $('#cc'); if (c) c.hidden = true; document.body.style.overflow = ''; res(false);
        if (typeof window.v6out === 'function') window.v6out();
      };
    });
  }
  var open0 = CC.open;
  CC.open = async function () {
    if (CC.logged() && getPin() && (!unlocked || Date.now() - unlocked > 120000)) { if (!(await lockScreen())) return; }
    return open0.apply(this, arguments);
  };
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    var c = $('#cc'); if (hiddenAt && Date.now() - hiddenAt > 120000 && c && !c.hidden && getPin()) { unlocked = 0; lockScreen(); } hiddenAt = 0;
  });
  CC.act('setpin', function () {
    CC.sheet({ t: getPin() ? 'Changer le code' : 'Définir un code', p: '4 à 6 chiffres. Il protège le Carnet sur cet appareil (demandé à l’ouverture et après 2 min d’absence).', f: [{ k: 'a', l: 'Code', type: 'password' }, { k: 'b', l: 'Confirmer le code', type: 'password' }], ok: 'Enregistrer' }, async function (v) {
      if (!/^\d{4,6}$/.test(v.a)) return T('Le code doit avoir 4 à 6 chiffres'); if (v.a !== v.b) return T('Les deux codes sont différents');
      var salt = CC.uid(); try { localStorage.setItem(pkey(), JSON.stringify({ s: salt, h: await hash(salt, v.a), n: v.a.length })); } catch (e) { return T('Stockage plein'); }
      unlocked = Date.now(); T('Code enregistré'); CC.refresh();
    });
  });
  CC.act('nopin', function () {
    var p = getPin(); if (!p) return;
    CC.sheet({ t: 'Retirer le code', f: [{ k: 'a', l: 'Code actuel', type: 'password' }], ok: 'Retirer' }, async function (v) {
      if (await hash(p.s, v.a) !== p.h) return T('Code incorrect'); try { localStorage.removeItem(pkey()); } catch (e) {} T('Code retiré'); CC.refresh();
    });
  });

  /* ---------- Accroches dans les écrans existants ---------- */
  CC.TILES.taches = ['✅', 'Tâches', 'go:taches']; CC.TILES.modeles = ['📑', 'Modèles', 'go:modeles'];
  function after(v, a) {
    var el = $('#cc-main'); if (!el) return;
    if (v === 'accueil') {
      var p = S().prefs; if (!p.plus) { p.plus = 1; ['taches', 'modeles'].forEach(function (k) { if (p.tiles.indexOf(k) < 0) p.tiles.push(k); }); CC.save(); CC.refresh(); return; }
      var now = sod(Date.now()), open = S().tasks.filter(function (t) { return !t.done; }).sort(order), l = open.filter(late), soon = open.filter(function (t) { return !late(t) && t.due && t.due < now + 8 * DAY; });
      var show = l.concat(soon).slice(0, 3), g = el.querySelector('.cc-grid');
      if (show.length && g) g.insertAdjacentHTML('beforebegin', '<section class="cc-card"><h3>À suivre' + (l.length ? ' · <span style="color:#e07a6e">' + l.length + ' en retard</span>' : '') + '</h3>' + show.map(row).join('') + '<button class="cc-b2" style="width:100%;margin-top:8px" data-a="go:taches">Toutes les tâches</button></section>');
    } else if (v === 'doc') {
      var rows = el.querySelectorAll('.cc-row'), r = rows[rows.length - 1]; if (r && a && !r.querySelector('[data-a^="wa:"]')) r.insertAdjacentHTML('beforeend', '<button class="cc-b2" data-a="wa:' + a + '">💬 WhatsApp</button>');
    } else if (v === 'reglages') {
      var has = !!getPin(); el.insertAdjacentHTML('beforeend', '<section class="cc-card"><h3>🔒 Verrouillage</h3><p class="cc-mut" style="margin:0 0 8px">' + (has ? 'Un code protège le Carnet sur cet appareil.' : 'Protégez le Carnet par un code à 4–6 chiffres.') + '</p><div class="cc-row"><button class="cc-b2" data-a="setpin">' + (has ? 'Changer le code' : 'Définir un code') + '</button>' + (has ? '<button class="cc-b2" data-a="nopin">Retirer</button>' : '') + '</div></section>');
    }
  }
  var go0 = CC.go;
  CC.go = function (v, a) { var r = go0.apply(this, arguments); try { after(v, a); } catch (e) {} return r; };
})();
