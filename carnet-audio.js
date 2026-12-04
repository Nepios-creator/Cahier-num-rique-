/* Carnet intelligent : audio -> transcription -> résumé -> procès-verbal (PV) -> envoi au responsable.
   Dépend de carnet-core.js. Utilise la fonction Edge « cn-transcrire » (déjà utilisée par le Cahier) et « cn-carnet » (résumé, PV, demande). */
(function () {
  'use strict';
  var CC = window.CC; if (!CC || CC.audio) return; CC.audio = 1;
  var esc = CC.esc, $ = CC.$, T = CC.toast, R = null;

  /* ---------- IndexedDB propre au Carnet (base « cn-carnet », magasin « a ») ---------- */
  function idb() {
    return new Promise(function (ok, ko) {
      var q = indexedDB.open('cn-carnet', 1);
      q.onupgradeneeded = function () { q.result.createObjectStore('a'); };
      q.onsuccess = function () { ok(q.result); }; q.onerror = function () { ko(q.error); };
    });
  }
  function tx(mode, f) { return idb().then(function (db) { return new Promise(function (ok, ko) { var t = db.transaction('a', mode), s = t.objectStore('a'), r = f(s); t.oncomplete = function () { ok(r && r.result); }; t.onerror = function () { ko(t.error); }; }); }); }
  var put = CC.idbPut = function (k, v) { return tx('readwrite', function (s) { return s.put(v, k); }); };
  var get = CC.idbGet = function (k) { return tx('readonly', function (s) { return s.get(k); }); };
  var del = function (k) { return tx('readwrite', function (s) { return s.delete(k); }); };
  var keys = function (p) { return tx('readonly', function (s) { return s.getAllKeys(IDBKeyRange.bound(p, p + '￿')); }); };
  CC.delAudio = function (id) { del('a:' + id).catch(function () {}); };

  /* ---------- Appels serveur ---------- */
  CC.call = async function (action, body) {
    if (!CC.logged()) throw new Error('connexion');
    await tok();
    var r = await fetch(SB + '/functions/v1/cn-carnet', { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + D.s.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ action: action }, body)) });
    var j = {}; try { j = await r.json(); } catch (e) {}
    if (!r.ok) { var er = new Error(j.error || ('http_' + r.status)); er.detail = j.detail; throw er; }
    return j;
  };
  var errTxt = function (e) {
    var m = String((e && e.message) || e);
    if (m === 'connexion') return 'Connectez-vous pour utiliser cette fonction.';
    if (m === 'abonnement_carnet') return 'Abonnement au Carnet requis.';
    if (m === 'quota') return 'Limite du jour atteinte. Réessayez demain.';
    if (m === 'trop_long') return 'Texte trop long pour une seule demande. Raccourcissez-le.';
    if (/Failed to fetch|NetworkError|network/i.test(m)) return 'Connexion indisponible.';
    return 'Service indisponible pour le moment. Réessayez.' + (e && e.detail && typeof D !== 'undefined' && D && D.adm ? ' [' + e.detail + ']' : '');
  };
  CC.errTxt = errTxt;

  /* ---------- Enregistrement ---------- */
  var mmss = function (s) { s = Math.floor(s); var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return (h ? h + ':' + String(m).padStart(2, '0') : String(m).padStart(2, '0')) + ':' + String(s % 60).padStart(2, '0'); };
  var elapsed = function () { return R ? (R.acc + (R.paused ? 0 : (Date.now() - R.t0) / 1000)) : 0; };
  function tick() { var e = $('#cc-rt'); if (e) e.textContent = mmss(elapsed()); }
  CC.reg('audio', async function (el, dos) {
    var s = CC.S(), act = !!R;
    el.innerHTML = '<div class="cc-bar"><h2>Enregistrer</h2></div>' +
      '<label class="cc-mut">Dossier <select id="cc-adr">' + s.dos.map(function (x) { return '<option value="' + x.id + '"' + (x.id === (dos || (R && R.dos) || 'inbox') ? ' selected' : '') + '>' + esc(x.ico + ' ' + x.nom) + '</option>'; }).join('') + '</select></label>' +
      '<input id="cc-at" placeholder="Titre (facultatif) : ex. Réunion du conseil" value="' + esc(R ? R.titre : '') + '">' +
      '<div class="cc-rec"><div class="t" id="cc-rt">' + mmss(elapsed()) + '</div><p class="cc-mut" id="cc-rs">' + (act ? (R.paused ? 'En pause' : 'Enregistrement en cours…') : 'Appuyez pour démarrer') + '</p><button class="cc-big' + (act ? ' st' : '') + '" id="cc-rb" data-a="rec" aria-label="Enregistrer">' + (act ? '■' : '●') + '</button></div>' +
      '<div class="cc-row"><button class="cc-b2" id="cc-rp" data-a="recpause"' + (act ? '' : ' hidden') + '>' + (R && R.paused ? '▶ Reprendre' : '⏸ Pause') + '</button></div>' +
      '<section class="cc-card"><h3>Importer un fichier audio</h3><input type="file" accept="audio/*" data-i="afile"></section><div id="cc-rcv"></div>';
    try {
      var ks = await keys('t:'), ids = {};
      ks.forEach(function (k) { var i = String(k).split(':')[1]; if (!R || R.id !== i) ids[i] = 1; });
      var l = Object.keys(ids); var rc = $('#cc-rcv');
      if (l.length && rc) rc.innerHTML = '<section class="cc-card"><h3>Enregistrement interrompu</h3><p class="cc-mut" style="margin:0 0 8px">Un enregistrement n’a pas été terminé (fermeture, coupure…). Vous pouvez le récupérer.</p>' + l.map(function (i) { return '<button class="cc-b1" data-a="recover:' + i + '">Récupérer</button>'; }).join(' ') + '</section>';
    } catch (e) {}
  });
  async function start() {
    if (!navigator.mediaDevices || !window.MediaRecorder) return T('Enregistrement non pris en charge sur ce navigateur');
    var st;
    try { st = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { return T('Autorisez le microphone pour enregistrer'); }
    var mr = new MediaRecorder(st), id = CC.uid();
    R = { id: id, mr: mr, st: st, parts: [], n: 0, t0: Date.now(), acc: 0, paused: false, dos: ($('#cc-adr') || {}).value || 'inbox', titre: ($('#cc-at') || {}).value || '', mime: mr.mimeType || 'audio/webm' };
    mr.ondataavailable = function (e) { if (e.data && e.data.size) { R.parts.push(e.data); put('t:' + R.id + ':' + String(R.n++).padStart(6, '0'), e.data).catch(function () {}); } };
    mr.onstop = finish; mr.start(1000);
    try { if (navigator.wakeLock) R.wl = await navigator.wakeLock.request('screen'); } catch (e) {}
    R.timer = setInterval(tick, 500); CC.refresh();
  }
  async function finish() {
    var r = R; if (!r) return; clearInterval(r.timer); try { r.st.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {} try { if (r.wl) r.wl.release(); } catch (e) {}
    var dur = elapsed(); R = null;
    var blob = new Blob(r.parts, { type: r.mime });
    var d = CC.newDoc('audio', r.dos, { titre: (r.titre || '').trim() || 'Enregistrement du ' + CC.fdate(Date.now()) + ' à ' + CC.fhm(Date.now()), dur: Math.round(dur), mime: r.mime });
    try { await put('a:' + d.id, blob); var ks = await keys('t:' + r.id + ':'); for (var i = 0; i < ks.length; i++) await del(ks[i]); } catch (e) { T('Espace insuffisant pour garder l’audio'); }
    T('Enregistrement sauvegardé'); CC.go('doc', d.id);
  }
  CC.act('rec', function () { if (R) { try { R.mr.stop(); } catch (e) { finish(); } } else start(); });
  CC.act('recpause', function () {
    if (!R) return; if (R.paused) { R.mr.resume(); R.t0 = Date.now(); R.paused = false; } else { R.mr.pause(); R.acc += (Date.now() - R.t0) / 1000; R.paused = true; } CC.refresh();
  });
  CC.act('recover', async function (id) {
    try {
      var ks = (await keys('t:' + id + ':')).sort(), parts = []; for (var i = 0; i < ks.length; i++) parts.push(await get(ks[i]));
      var mime = (parts[0] && parts[0].type) || 'audio/webm', d = CC.newDoc('audio', 'inbox', { titre: 'Enregistrement récupéré du ' + CC.fdate(Date.now()), mime: mime });
      await put('a:' + d.id, new Blob(parts, { type: mime })); for (var j = 0; j < ks.length; j++) await del(ks[j]); CC.go('doc', d.id);
    } catch (e) { T('Récupération impossible'); }
  });
  CC.inp('afile', async function (a, el) {
    var f = el.files && el.files[0]; if (!f) return;
    var d = CC.newDoc('audio', ($('#cc-adr') || {}).value || 'inbox', { titre: f.name.replace(/\.[^.]+$/, '').slice(0, 80), mime: f.type || 'audio/mpeg' });
    try { await put('a:' + d.id, f); CC.go('doc', d.id); } catch (e) { T('Fichier trop volumineux pour cet appareil'); }
  });

  /* ---------- Transcription (WAV 16 kHz mono, tranches de 8 min, comme le Cahier) ---------- */
  function wav(f32, rate) {
    var n = f32.length, b = new ArrayBuffer(44 + n * 2), v = new DataView(b), w = function (o, s) { for (var i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
    for (var i = 0; i < n; i++) { var x = Math.max(-1, Math.min(1, f32[i])); v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true); }
    return new Blob([b], { type: 'audio/wav' });
  }
  CC.splitWav = async function (blob, secs) {
    var AC = window.AudioContext || window.webkitAudioContext, ctx = new AC({ sampleRate: 16000 }), buf;
    try { buf = await ctx.decodeAudioData(await blob.arrayBuffer()); } finally { try { ctx.close(); } catch (e) {} }
    var ch = buf.numberOfChannels, len = buf.length, rate = buf.sampleRate, mono = new Float32Array(len);
    for (var c = 0; c < ch; c++) { var d = buf.getChannelData(c); for (var i = 0; i < len; i++) mono[i] += d[i] / ch; }
    var step = Math.floor(secs * rate), out = []; for (var p = 0; p < len; p += step) out.push(wav(mono.subarray(p, Math.min(len, p + step)), rate)); return out;
  };
  async function transcribe(d, lang, say) {
    var blob = await get('a:' + d.id); if (!blob) throw new Error('audio_absent');
    say('Préparation de l’audio…'); var parts = await CC.splitWav(blob, 480), txt = [];
    for (var i = 0; i < parts.length; i++) {
      say('Transcription ' + (i + 1) + '/' + parts.length + '…'); await tok();
      var fd = new FormData(); fd.append('file', parts[i], 'a' + i + '.wav'); fd.append('lang', lang);
      var r = await fetch(SB + '/functions/v1/cn-transcrire', { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + D.s.access_token }, body: fd });
      var j = {}; try { j = await r.json(); } catch (e) {} if (!r.ok) throw new Error(j.error || ('http_' + r.status)); txt.push(String(j.text || '').trim());
    }
    return txt.join('\n\n').trim();
  }

  /* ---------- Fiche d'un enregistrement ---------- */
  CC.docExtras.audio = async function (d, el) {
    if (!el) return; var url = null;
    try { var b = await get('a:' + d.id); if (b) url = URL.createObjectURL(b); } catch (e) {}
    el.innerHTML = '<section class="cc-card">' + (url ? '<audio controls style="width:100%" src="' + url + '"></audio>' : '<p class="cc-mut" style="margin:0">Fichier audio absent de cet appareil (seuls les textes sont sauvegardés en ligne).</p>') +
      (d.dur ? '<small class="cc-mut">Durée : ' + mmss(d.dur) + '</small>' : '') + '</section>' +
      '<div class="cc-row" style="margin:0 0 10px">' + (url ? '<select id="cc-lg" style="max-width:120px"><option value="fr">Français</option><option value="en">English</option></select><button class="cc-b1" data-a="transcribe:' + d.id + '">📝 ' + (d.txt ? 'Retranscrire' : 'Transcrire') + '</button>' : '') + '</div><p class="cc-mut" id="cc-tp"></p>' +
      (d.res ? '<section class="cc-card"><h3>Résumé</h3><div class="cc-pre">' + esc(d.res) + '</div></section>' : '') +
      (d.txt ? '<div class="cc-row" style="margin:0 0 10px"><button class="cc-b1" data-a="resume:' + d.id + '">✨ Résumé</button><button class="cc-b1" data-a="pv:' + d.id + '">📄 Générer le PV</button></div>' +
        '<label class="cc-mut">Transcription (modifiable)<textarea data-i="docf:' + d.id + ':txt" rows="12">' + esc(d.txt) + '</textarea></label>' : '');
  };
  var doc = function (id) { return CC.S().docs.filter(function (x) { return x.id === id; })[0]; };
  var say = function (m) { var e = $('#cc-tp'); if (e) e.textContent = m; };
  CC.act('transcribe', async function (id) {
    var d = doc(id); if (!d) return; if (!CC.logged()) return T('Connectez-vous pour transcrire');
    say('Début…'); try { var t = await transcribe(d, ($('#cc-lg') || {}).value || 'fr', say); if (!t) { say('Aucune parole détectée.'); return; } d.txt = t; d.maj = Date.now(); CC.save(); CC.refresh(); }
    catch (e) { say(/audio_absent/.test(String(e.message)) ? 'Audio absent de cet appareil.' : /EncodingError|decode/i.test(String(e)) ? 'Cet audio ne peut pas être lu ici. Réessayez avec un enregistrement plus court.' : errTxt(e)); }
  });
  CC.act('resume', async function (id) {
    var d = doc(id); if (!d || !d.txt) return; say('Résumé en cours…');
    try { var j = await CC.call('resume', { texte: d.txt.slice(0, 120000), titre: d.titre }); d.res = String(j.resume || '').trim(); d.maj = Date.now(); CC.save(); CC.refresh(); } catch (e) { say(errTxt(e)); }
  });

  /* ---------- Procès-verbal ---------- */
  var L = function (a) { return Array.isArray(a) ? a.map(function (x) { return String(x == null ? '' : x).trim(); }).filter(Boolean) : []; };
  CC.pvHtml = function (pv, p) {
    p = p || {}; pv = pv || {};
    var ul = function (a, o) { a = L(a); return a.length ? '<' + (o || 'ul') + '>' + a.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</' + (o || 'ul') + '>' : '<p>—</p>'; };
    var dv = (pv.deroulement || []).map(function (x) { return '<p><b>' + esc(x.point || '') + '</b><br>' + esc(x.resume || '').replace(/\n/g, '<br>') + '</p>'; }).join('') || '<p>—</p>';
    var ac = (pv.actions || []).filter(function (x) { return x && (x.quoi || x.qui); });
    var meta = [p.org, pv.date, pv.lieu, pv.heure].filter(Boolean).map(esc).join(' · ');
    return '<div class="cc-pv"><h1>PROCÈS-VERBAL' + (pv.titre ? ' — ' + esc(pv.titre) : '') + '</h1><small>' + meta + '</small>' +
      '<h2>Participants</h2>' + ul(pv.participants) + '<h2>Ordre du jour</h2>' + ul(pv.ordre_du_jour, 'ol') + '<h2>Déroulement</h2>' + dv + '<h2>Décisions</h2>' + ul(pv.decisions) +
      '<h2>Actions à mener</h2>' + (ac.length ? '<table><tr><th>Qui</th><th>Quoi</th><th>Délai</th></tr>' + ac.map(function (x) { return '<tr><td>' + esc(x.qui || '') + '</td><td>' + esc(x.quoi || '') + '</td><td>' + esc(x.delai || '') + '</td></tr>'; }).join('') + '</table>' : '<p>—</p>') +
      '<h2>Prochaine réunion</h2><p>' + (esc(pv.prochaine_reunion || '') || '—') + '</p>' + (p.nom ? '<p><small>Rédigé par ' + esc(p.nom) + '</small></p>' : '') + '</div>';
  };
  CC.act('pv', async function (id) {
    var d = doc(id); if (!d || !d.txt) return; var p = CC.S().prefs; say('Rédaction du PV…');
    try {
      var j = await CC.call('pv', { texte: d.txt.slice(0, 120000), titre: d.titre, org: p.org, date: new Date(d.cre).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) });
      var pv = j.pv || {}; var n = CC.newDoc('pv', d.dos, { titre: 'PV · ' + (d.titre || 'Réunion'), pv: pv, src: d.id }); d.pvid = n.id; CC.save(); CC.go('doc', n.id);
    } catch (e) { say(errTxt(e)); }
  });
  CC.docExtras.pv = function (d, el) {
    if (!el) return; el.innerHTML = '<section class="cc-card">' + CC.pvHtml(d.pv, CC.S().prefs) + '</section><div class="cc-row" style="margin:0 0 10px"><button class="cc-b1" data-a="pvedit:' + d.id + '">✏️ Modifier le PV</button></div>' +
      (d.src ? '<div class="cc-row"><button class="cc-b2" data-a="doc:' + d.src + '">🎙️ Voir l’enregistrement</button></div>' : '');
  };
  var lines = function (a) { return L(a).join('\n'); }, split = function (s) { return String(s || '').split('\n').map(function (x) { return x.trim(); }).filter(Boolean); };
  CC.act('pvedit', function (id) {
    var d = doc(id); if (!d) return; var pv = d.pv || {};
    CC.sheet({ t: 'Modifier le PV', p: 'Une ligne par élément. Actions : « Qui — Quoi — Délai ». Déroulement : un bloc par point, séparés par une ligne vide (première ligne = intitulé).', f: [
      { k: 'titre', l: 'Objet de la réunion', v: pv.titre }, { k: 'date', l: 'Date', v: pv.date }, { k: 'lieu', l: 'Lieu', v: pv.lieu }, { k: 'heure', l: 'Horaire', v: pv.heure },
      { k: 'part', l: 'Participants', rows: 4, v: lines(pv.participants) }, { k: 'odj', l: 'Ordre du jour', rows: 4, v: lines(pv.ordre_du_jour) },
      { k: 'der', l: 'Déroulement', rows: 8, v: (pv.deroulement || []).map(function (x) { return (x.point || '') + '\n' + (x.resume || ''); }).join('\n\n') },
      { k: 'dec', l: 'Décisions', rows: 4, v: lines(pv.decisions) }, { k: 'act', l: 'Actions à mener', rows: 5, v: (pv.actions || []).map(function (x) { return [x.qui, x.quoi, x.delai].join(' — '); }).join('\n') }, { k: 'pro', l: 'Prochaine réunion', v: pv.prochaine_reunion }], ok: 'Enregistrer' }, function (v) {
      d.pv = { titre: v.titre.trim(), date: v.date.trim(), lieu: v.lieu.trim(), heure: v.heure.trim(), participants: split(v.part), ordre_du_jour: split(v.odj),
        deroulement: v.der.split(/\n\s*\n/).map(function (b) { var l = split(b); return l.length ? { point: l[0], resume: l.slice(1).join('\n') } : null; }).filter(Boolean),
        decisions: split(v.dec), actions: split(v.act).map(function (x) { var p = x.split(/\s+[—-]\s+/); return { qui: p[0] || '', quoi: p[1] || '', delai: p[2] || '' }; }), prochaine_reunion: v.pro.trim() };
      d.maj = Date.now(); CC.save(); CC.refresh();
    });
  });
})();
