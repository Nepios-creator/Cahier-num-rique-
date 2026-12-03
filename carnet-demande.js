/* Carnet intelligent : « Demande à ton carnet ».
   Le navigateur retrouve les passages utiles (notes, transcriptions, résumés, PV, agenda) ; le serveur (fonction « cn-carnet »)
   répond UNIQUEMENT à partir de ces passages et renvoie les sources. Si rien ne correspond, aucune requête n'est envoyée. */
(function () {
  'use strict';
  var CC = window.CC; if (!CC || CC.demande) return; CC.demande = 1;
  var esc = CC.esc, $ = CC.$, busy = false;
  var STOP = 'le la les un une des du de d l a au aux et ou en dans sur pour par avec sans que qui quoi est sont ete etre il elle on nous vous ils ce cet cette ces se sa son ses mon ma mes ton ta tes mais donc car ne pas plus je tu y quel quelle quels quelles comment quand combien fait faire dit parle'.split(' ');
  var nz = function (s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9\s]/g, ' '); };
  var toks = function (s) { return nz(s).split(/\s+/).filter(function (w) { return w.length > 2 && STOP.indexOf(w) < 0; }); };
  var stem = function (w) { return w.length > 5 ? w.replace(/(ements?|ations?|ions?|ees?|es|s|e|x)$/, '') : w.replace(/s$/, ''); };
  var BROAD = /\b(resum|synthese|tout|dernier|derniere|recent|recemment|semaine|mois|aujourd|demain|agenda|rendez|prevu)/;

  function pvText(pv) {
    if (!pv) return ''; var a = [pv.titre, pv.date, pv.lieu, 'Participants : ' + (pv.participants || []).join(', '), 'Ordre du jour : ' + (pv.ordre_du_jour || []).join('; ')];
    (pv.deroulement || []).forEach(function (x) { a.push(x.point + ' : ' + x.resume); }); a.push('Décisions : ' + (pv.decisions || []).join('; '));
    (pv.actions || []).forEach(function (x) { a.push('Action — ' + x.qui + ' : ' + x.quoi + ' (' + x.delai + ')'); }); a.push('Prochaine réunion : ' + (pv.prochaine_reunion || '')); return a.join('\n');
  }
  function passages() {
    var s = CC.S(), out = [], n = 0;
    s.docs.forEach(function (d) {
      var dos = s.dos.filter(function (x) { return x.id === d.dos; })[0], head = (d.t === 'pv' ? 'PV' : d.t === 'audio' ? 'Enregistrement' : d.t === 'recu' ? 'Document reçu' : 'Note') + ' « ' + (d.titre || 'Sans titre') + ' » (' + (dos ? dos.nom + ', ' : '') + CC.fdate(d.cre) + ')';
      var body = [d.res ? 'Résumé : ' + d.res : '', d.t === 'pv' ? pvText(d.pv) : '', d.txt || ''].filter(Boolean).join('\n');
      if (!body.trim()) { out.push({ id: 'P' + (++n), doc: d.id, src: head, txt: '(vide)', t: d.maj || d.cre }); return; }
      for (var i = 0; i < body.length; i += 650) out.push({ id: 'P' + (++n), doc: d.id, src: head, txt: body.slice(i, i + 650), t: d.maj || d.cre });
    });
    s.ev.forEach(function (e) { out.push({ id: 'P' + (++n), doc: '', src: 'Agenda', txt: 'Rendez-vous « ' + e.t + ' » le ' + CC.fdate(e.at) + ' à ' + CC.fhm(e.at) + (e.lieu ? ', lieu : ' + e.lieu : '') + (e.note ? '. ' + e.note : ''), t: e.at }); });
    return out;
  }
  function pick(q) {
    var all = passages(), qs = toks(q).map(stem), broad = BROAD.test(nz(q));
    var sc = all.map(function (p) { var h = nz(p.src + ' ' + p.txt), c = 0; qs.forEach(function (w) { if (h.indexOf(w) >= 0) c += 1 + (nz(p.src).indexOf(w) >= 0 ? 1 : 0); }); return { p: p, c: c }; });
    var hit = sc.filter(function (x) { return x.c > 0; }).sort(function (a, b) { return b.c - a.c || b.p.t - a.p.t; });
    var top = hit.slice(0, 10).map(function (x) { return x.p; });
    if (broad) { var seen = {}; top.forEach(function (p) { seen[p.id] = 1; }); all.slice().sort(function (a, b) { return b.t - a.t; }).slice(0, 6).forEach(function (p) { if (!seen[p.id] && top.length < 14) top.push(p); }); }
    return { top: top, all: all };
  }
  var hkey = function () { return 'carnet-dem:' + (CC.logged() ? D.s.email : ''); };
  var hist = function () { try { return JSON.parse(localStorage.getItem(hkey()) || '[]'); } catch (e) { return []; } };

  CC.reg('demande', function (el, q) {
    var h = hist();
    el.innerHTML = '<div class="cc-bar"><h2>Demande à ton carnet</h2></div><p class="cc-mut">Posez une question : la réponse vient uniquement de vos notes, enregistrements, PV et agenda.</p>' +
      '<form class="cc-ask" data-f="dem"><input id="dm-q" placeholder="Ex. Qu’avons-nous décidé pour le budget ?" autocomplete="off" value="' + esc(q || '') + '"><button>➜</button></form><div id="dm-r"></div>' +
      (h.length ? '<section class="cc-card"><h3>Récentes</h3>' + h.map(function (x, i) { return '<button class="cc-li" data-a="dmh:' + i + '"><span class="i">💬</span><span class="m"><b>' + esc(x.q) + '</b><small>' + CC.fdate(x.t) + '</small></span></button>'; }).join('') + '</section>' : '');
    if (q) ask(q);
  });
  function show(r) {
    var o = $('#dm-r'); if (!o) return; var s = CC.S();
    o.innerHTML = '<section class="cc-card"><div class="cc-pre">' + esc(r.a) + '</div>' + ((r.s || []).length ? '<p class="cc-mut" style="margin:10px 0 4px;font-size:12px">Sources</p>' + r.s.map(function (x) { return x.doc && s.docs.some(function (d) { return d.id === x.doc; }) ? '<button class="cc-chip" data-a="doc:' + x.doc + '">' + esc(x.src) + '</button>' : '<span class="cc-chip">' + esc(x.src) + '</span>'; }).join('') : '') + '</section>';
  }
  async function ask(q) {
    q = String(q || '').trim(); if (!q || busy) return; var o = $('#dm-r'); if (!o) return;
    var r = pick(q); if (!r.all.length) { o.innerHTML = '<p class="cc-mut">Votre carnet est vide : ajoutez des notes, des enregistrements ou des rendez-vous.</p>'; return; }
    if (!r.top.length) { show({ a: 'Je ne trouve rien à ce sujet dans votre carnet.', s: [] }); return; }
    busy = true; o.innerHTML = '<p class="cc-mut">Recherche dans votre carnet…</p>';
    try {
      var j = await CC.call('demande', { question: q.slice(0, 500), passages: r.top.map(function (p) { return { id: p.id, src: p.src, texte: p.txt }; }) });
      var map = {}; r.top.forEach(function (p) { map[p.id] = p; }); var seen = {}, srcs = [];
      (j.sources || []).forEach(function (id) { var p = map[id]; if (p && !seen[p.src]) { seen[p.src] = 1; srcs.push({ doc: p.doc, src: p.src }); } });
      var res = { a: String(j.reponse || 'Je ne trouve pas cela dans votre carnet.'), s: srcs }; show(res);
      var h = hist().filter(function (x) { return x.q !== q; }); h.unshift({ q: q, t: Date.now() }); try { localStorage.setItem(hkey(), JSON.stringify(h.slice(0, 10))); } catch (e) {}
    } catch (e) { o.innerHTML = '<p class="cc-mut">' + esc(CC.errTxt(e)) + '</p>'; } finally { busy = false; }
  }
  CC.form('dem', function () { ask($('#dm-q').value); });
  CC.act('dmh', function (i) { var x = hist()[Number(i)]; if (!x) return; var q = $('#dm-q'); if (q) q.value = x.q; ask(x.q); });
  CC._pick = pick;
})();
