/* Carnet intelligent : agenda, calendrier du mois et rappels automatiques (notification, voix ou texte).
   Limite assumée : sans serveur de notifications push, un rappel sonne tant que l'application est ouverte ou en arrière-plan
   sur le téléphone ; les rappels dépassés sont rattrapés à la réouverture. Dépend de carnet-core.js. */
(function () {
  'use strict';
  var CC = window.CC; if (!CC || CC.agenda) return; CC.agenda = 1;
  var esc = CC.esc, $ = CC.$, T = CC.toast, mon = null, selDay = null, tmr = 0;
  var REM = [['-1', 'Aucun rappel'], ['0', 'À l’heure'], ['10', '10 min avant'], ['30', '30 min avant'], ['60', '1 h avant'], ['1440', '1 jour avant']];
  var VOX = [['1', 'Notification + voix'], ['0', 'Notification seulement']];
  var pad = function (n) { return String(n).padStart(2, '0'); };
  var ymd = function (d) { d = new Date(d); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  var hm = function (d) { d = new Date(d); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  var evs = function () { return CC.S().ev; };
  var byId = function (id) { return evs().filter(function (e) { return e.id === id; })[0]; };
  var trig = function (e) { return e.snooze || (e.at - Math.max(0, e.rem) * 60000); };

  CC.evLine = function (e) {
    var d = new Date(e.at), today = ymd(Date.now()) === ymd(d);
    return '<button class="cc-li" data-a="ev:' + e.id + '"><span class="i">' + (e.rem >= 0 ? '⏰' : '📌') + '</span><span class="m"><b>' + esc(e.t) + '</b><small>' + (today ? 'Aujourd’hui' : CC.fdate(e.at)) + ' · ' + CC.fhm(e.at) + (e.lieu ? ' · ' + esc(e.lieu) : '') + '</small></span></button>';
  };
  CC.nextEvents = function (n) {
    var now = Date.now() - 3600000; return evs().filter(function (e) { return !e.done && e.at >= now; }).sort(function (a, b) { return a.at - b.at; }).slice(0, n);
  };

  /* ---------- Vues ---------- */
  CC.reg('agenda', function (el, mode) {
    if (mode === 'mois') return month(el);
    var now = Date.now(), all = evs().slice().sort(function (a, b) { return a.at - b.at; });
    var up = all.filter(function (e) { return !e.done && e.at >= now - 3600000; }), past = all.filter(function (e) { return e.done || e.at < now - 3600000; }).reverse().slice(0, 15);
    var perm = 'Notification' in window ? Notification.permission : 'unsupported';
    el.innerHTML = '<div class="cc-bar"><h2>Agenda</h2><button class="cc-b2" data-a="go:agenda:mois">🗓️ Mois</button><button class="cc-b1" data-a="newev">＋ Ajouter</button></div>' +
      (perm === 'default' ? '<section class="cc-card"><p class="cc-mut" style="margin:0 0 8px">Activez les notifications pour recevoir vos rappels.</p><button class="cc-b1" data-a="notif">Activer les rappels</button></section>' : '') +
      (perm === 'denied' ? '<p class="cc-mut">Notifications bloquées : les rappels s’afficheront dans l’application (texte et voix).</p>' : '') +
      '<section class="cc-card"><h3>À venir</h3>' + (up.map(CC.evLine).join('') || '<p class="cc-mut" style="margin:0">Aucun rendez-vous.</p>') + '</section>' +
      (past.length ? '<section class="cc-card"><h3>Passés</h3>' + past.map(CC.evLine).join('') + '</section>' : '') +
      '<p class="cc-mut" style="font-size:12px">Les rappels sonnent lorsque l’application est ouverte ou en arrière-plan. Les rappels manqués s’affichent à la réouverture.</p>';
  });
  function month(el) {
    var n = new Date(); if (!mon) mon = new Date(n.getFullYear(), n.getMonth(), 1); if (!selDay) selDay = ymd(n);
    var y = mon.getFullYear(), m = mon.getMonth(), first = new Date(y, m, 1), lead = (first.getDay() + 6) % 7, days = new Date(y, m + 1, 0).getDate(), cells = '';
    var has = {}; evs().forEach(function (e) { has[ymd(e.at)] = (has[ymd(e.at)] || 0) + 1; });
    for (var i = 0; i < lead; i++) cells += '<span></span>';
    for (var d = 1; d <= days; d++) {
      var k = y + '-' + pad(m + 1) + '-' + pad(d), on = k === selDay, td = k === ymd(n);
      cells += '<button data-a="day:' + k + '" style="border:1px solid ' + (on ? 'var(--ac)' : 'var(--bd)') + ';background:' + (on ? 'var(--ac)' : 'var(--cd)') + ';color:' + (on ? '#111' : 'var(--tx)') + ';border-radius:10px;height:44px;font-weight:' + (td ? 700 : 400) + ';position:relative">' + d + (has[k] ? '<i style="position:absolute;bottom:4px;left:50%;margin-left:-3px;width:6px;height:6px;border-radius:50%;background:' + (on ? '#111' : 'var(--ac)') + '"></i>' : '') + '</button>';
    }
    var list = evs().filter(function (e) { return ymd(e.at) === selDay; }).sort(function (a, b) { return a.at - b.at; }), sd = new Date(selDay + 'T12:00:00');
    el.innerHTML = '<div class="cc-bar"><button class="cc-ib" data-a="go:agenda">‹</button><h2>Calendrier</h2><button class="cc-b1" data-a="newev:' + selDay + '">＋</button></div>' +
      '<div class="cc-bar"><button class="cc-ib" data-a="mm:-1">◀</button><h2 style="text-align:center;font-size:17px">' + CC.MOIS[m] + ' ' + y + '</h2><button class="cc-ib" data-a="mm:1">▶</button></div>' +
      '<div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px;text-align:center;font-size:12px;color:var(--mu);margin-bottom:4px">' + ['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(function (x) { return '<span>' + x + '</span>'; }).join('') + '</div>' +
      '<div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px">' + cells + '</div>' +
      '<section class="cc-card"><h3>' + sd.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) + '</h3>' + (list.map(CC.evLine).join('') || '<p class="cc-mut" style="margin:0">Rien ce jour-là.</p>') + '</section>';
  }
  CC.act('mm', function (d) { mon = new Date(mon.getFullYear(), mon.getMonth() + Number(d), 1); CC.refresh(); });
  CC.act('day', function (k) { selDay = k; CC.refresh(); });

  /* ---------- Création / modification ---------- */
  function form(e, day) {
    var base = e ? new Date(e.at) : (function () { var d = day ? new Date(day + 'T09:00:00') : new Date(Date.now() + 3600000); if (!day) d.setMinutes(0, 0, 0); return d; })();
    CC.sheet({ t: e ? 'Modifier le rendez-vous' : 'Nouveau rendez-vous', p: e ? '<a href="#" data-a="evdel:' + e.id + '" style="color:#e07a6e">Supprimer ce rendez-vous</a>' : '', f: [
      { k: 't', l: 'Titre', v: e ? e.t : '', ph: 'Ex. Réunion du comité' }, { k: 'd', l: 'Date', type: 'date', v: ymd(base) }, { k: 'h', l: 'Heure', type: 'time', v: hm(base) },
      { k: 'lieu', l: 'Lieu', v: e ? e.lieu : '' }, { k: 'rem', l: 'Rappel', opts: REM, v: e ? String(e.rem) : '30' }, { k: 'vox', l: 'Type de rappel', opts: VOX, v: e ? (e.vox ? '1' : '0') : '1' },
      { k: 'note', l: 'Note', rows: 3, v: e ? e.note : '' }], ok: 'Enregistrer' }, function (v) {
      var t = v.t.trim(); if (!t) return T('Donnez un titre'); var at = new Date(v.d + 'T' + (v.h || '09:00')).getTime(); if (!isFinite(at)) return T('Date invalide');
      var o = e || { id: CC.uid(), cre: Date.now() }; o.t = t.slice(0, 120); o.at = at; o.lieu = v.lieu.trim().slice(0, 80); o.rem = Number(v.rem); o.vox = v.vox === '1'; o.note = v.note.trim().slice(0, 1000); o.done = 0; o.snooze = 0; o.fired = 0;
      if (!e) CC.S().ev.push(o); CC.save(); if (o.rem >= 0) askNotif(); CC.armReminders(); CC.refresh();
    });
  }
  CC.act('newev', function (day) { form(null, day); });
  CC.act('ev', function (id) { var e = byId(id); if (e) form(e); });
  CC.act('evdel', function (id, b, ev) { if (ev) ev.preventDefault(); if (!confirm('Supprimer ce rendez-vous ?')) return; CC.S().ev = evs().filter(function (e) { return e.id !== id; }); CC.save(); var s = $('.cc-sh'); if (s) s.remove(); CC.refresh(); });
  function askNotif() { try { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); } catch (e) {} }
  CC.act('notif', function () { try { Notification.requestPermission().then(function () { CC.refresh(); }); } catch (e) { T('Non pris en charge'); } });

  /* ---------- Rappels ---------- */
  var beep = function () { try { var A = window.AudioContext || window.webkitAudioContext, c = new A(), o = c.createOscillator(), g = c.createGain(); o.connect(g); g.connect(c.destination); o.frequency.value = 880; g.gain.value = .15; o.start(); setTimeout(function () { o.stop(); c.close(); }, 450); } catch (e) {} };
  var speak = function (txt) { try { if (!window.speechSynthesis) return; var u = new SpeechSynthesisUtterance(txt); u.lang = 'fr-FR'; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e) {} };
  function banner(e, late) {
    var b = $('#cc-rem'); if (!b) { b = document.createElement('div'); b.id = 'cc-rem'; b.style.cssText = 'position:fixed;left:10px;right:10px;top:10px;z-index:9999;display:grid;gap:8px'; document.body.appendChild(b); }
    var c = document.createElement('div'); c.style.cssText = 'background:#16263d;color:#e8eef7;border:2px solid #c9a24b;border-radius:14px;padding:12px 14px;font:15px system-ui;box-shadow:0 6px 24px #0008';
    c.innerHTML = '<b>⏰ ' + esc(e.t) + '</b><br><small>' + (late ? 'Manqué · ' : '') + CC.fhm(e.at) + (e.lieu ? ' · ' + esc(e.lieu) : '') + '</small><div style="display:flex;gap:8px;margin-top:8px"><button data-r="ok" style="flex:1;padding:9px;border-radius:10px;border:0;background:#c9a24b;font-weight:600">OK</button><button data-r="sn" style="flex:1;padding:9px;border-radius:10px;border:1px solid #243a59;background:none;color:#e8eef7">Dans 10 min</button></div>';
    c.onclick = function (ev) { var r = ev.target.dataset && ev.target.dataset.r; if (!r) return; if (r === 'sn') { e.snooze = Date.now() + 600000; e.fired = 0; } else { e.done = e.done || 0; } CC.save(); try { speechSynthesis.cancel(); } catch (x) {} c.remove(); };
    b.appendChild(c);
  }
  function fire(e, late) {
    e.fired = Date.now(); CC.save(); banner(e, late); beep(); if (e.vox) speak((late ? 'Rappel manqué. ' : 'Rappel. ') + e.t + (late ? '' : ', à ' + CC.fhm(e.at).replace(':', ' heures ')));
    try {
      if ('Notification' in window && Notification.permission === 'granted') {
        var o = { body: CC.fhm(e.at) + (e.lieu ? ' · ' + e.lieu : ''), tag: 'carnet-' + e.id, requireInteraction: true };
        if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) navigator.serviceWorker.getRegistration().then(function (r) { if (r && r.showNotification) r.showNotification('⏰ ' + e.t, o); else new Notification('⏰ ' + e.t, o); }).catch(function () { new Notification('⏰ ' + e.t, o); });
        else new Notification('⏰ ' + e.t, o);
      }
    } catch (x) {}
  }
  function check() {
    if (!CC.logged()) return; var now = Date.now();
    CC.S().ev.forEach(function (e) {
      if (e.done || e.rem < 0 || e.fired) return; var t = trig(e); if (now < t) return;
      if (now - t > 24 * 3600000 && !e.snooze) { e.fired = now; CC.save(); return; }
      fire(e, now - t > 120000);
    });
  }
  CC.armReminders = function () { clearInterval(tmr); CC.load(); check(); tmr = setInterval(check, 20000); };
  document.addEventListener('visibilitychange', function () { if (!document.hidden && tmr) check(); });
  CC.checkReminders = check;
})();
