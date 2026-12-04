/* Carnet intelligent : calculatrice, convertisseur de devises, dictionnaire, documents reçus.
   Dépend de carnet-core.js. Devises : open.er-api.com (taux du jour, copie gardée hors ligne). Dictionnaire : Wiktionnaire français. */
(function () {
  'use strict';
  var CC = window.CC; if (!CC || CC.outils) return; CC.outils = 1;
  var esc = CC.esc, $ = CC.$, T = CC.toast;
  var jget = function (k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
  var jset = function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

  CC.reg('outils', function (el, w) {
    var tabs = [['calc', '🧮', 'Calculatrice'], ['devise', '💱', 'Devises'], ['dico', '📖', 'Dictionnaire']]; w = w || 'calc';
    el.innerHTML = '<div class="cc-bar"><h2>Outils</h2></div><div class="cc-row" style="margin:0 0 12px">' + tabs.map(function (t) { return '<button class="' + (t[0] === w ? 'cc-b1' : 'cc-b2') + '" data-a="go:outils:' + t[0] + '">' + t[1] + ' ' + t[2] + '</button>'; }).join('') +
      '<button class="cc-b2" data-a="go:agenda:mois">🗓️ Calendrier</button></div><div id="cc-tool"></div>';
    ({ calc: calc, devise: devise, dico: dico }[w] || calc)($('#cc-tool'));
  });

  /* ---------- Calculatrice (analyseur d'expressions, sans eval) ---------- */
  function evalExpr(s) {
    var t = String(s).replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/,/g, '.').replace(/\s+/g, ''), i = 0;
    function num() {
      var m = /^\d*\.?\d+/.exec(t.slice(i)); if (!m) throw 0; i += m[0].length; return parseFloat(m[0]);
    }
    function prim() {
      var v; if (t[i] === '(') { i++; v = add(); if (t[i] !== ')') throw 0; i++; } else if (t[i] === '-') { i++; return -prim(); } else if (t[i] === '+') { i++; return prim(); } else v = num();
      while (t[i] === '%') { i++; v = v / 100; } return v;
    }
    function mul() { var v = prim(); while (t[i] === '*' || t[i] === '/') { var o = t[i++], r = prim(); if (o === '/' && r === 0) throw 0; v = o === '*' ? v * r : v / r; } return v; }
    function add() { var v = mul(); while (t[i] === '+' || t[i] === '-') { var o = t[i++], r = mul(); v = o === '+' ? v + r : v - r; } return v; }
    var r = add(); if (i !== t.length || !isFinite(r)) throw 0; return r;
  }
  CC.evalExpr = evalExpr;
  var fmtN = function (n) { return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 10 }).format(Math.round(n * 1e10) / 1e10); };
  var calcState = { e: '', h: [] };
  function calc(el) {
    var K = ['C', '(', ')', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '0', ',', '%', '='];
    el.innerHTML = '<div class="cc-card"><div id="cc-ce" style="min-height:26px;color:var(--mu);text-align:right;word-break:break-all">' + esc(calcState.e) + '</div><div id="cc-cr" style="font-size:34px;text-align:right;min-height:44px">&nbsp;</div></div>' +
      '<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px">' + K.map(function (k) { return '<button data-a="ck:' + k + '" style="height:58px;border-radius:14px;border:1px solid var(--bd);background:' + (k === '=' ? 'var(--ac)' : 'var(--cd)') + ';color:' + (k === '=' ? '#111' : 'var(--tx)') + ';font-size:22px">' + k + '</button>'; }).join('') + '</div>' +
      '<div class="cc-row"><button class="cc-b2" data-a="ck:⌫">⌫ Effacer</button></div>' + (calcState.h.length ? '<section class="cc-card"><h3>Historique</h3>' + calcState.h.map(function (x) { return '<div class="cc-mut">' + esc(x) + '</div>'; }).join('') + '</section>' : '');
    live();
  }
  function live() { var e = $('#cc-ce'), r = $('#cc-cr'); if (!e) return; e.textContent = calcState.e; try { r.textContent = calcState.e ? '= ' + fmtN(evalExpr(calcState.e)) : ' '; } catch (x) { r.textContent = ' '; } }
  CC.act('ck', function (k) {
    var s = calcState; if (k === 'C') s.e = ''; else if (k === '⌫') s.e = s.e.slice(0, -1);
    else if (k === '=') { try { var r = fmtN(evalExpr(s.e)); s.h.unshift(s.e + ' = ' + r); s.h = s.h.slice(0, 6); s.e = String(Math.round(evalExpr(s.e) * 1e10) / 1e10).replace('.', ','); CC.refresh(); return; } catch (x) { T('Calcul invalide'); return; } }
    else s.e += k; live();
  });

  /* ---------- Devises ---------- */
  var CUR = ['USD', 'CDF', 'EUR', 'XAF', 'XOF', 'GBP', 'CAD', 'ZAR', 'AOA', 'RWF', 'UGX', 'KES', 'TZS', 'BIF', 'ZMW', 'AED', 'CNY', 'TRY', 'CHF', 'MAD'];
  var fx = { rates: null, t: 0 }, fxs = { a: '100', f: 'USD', to: 'CDF' };
  function loadFx(done) {
    var c = jget('carnet-fx', null); if (c && c.rates) { fx = c; }
    if (c && Date.now() - c.t < 6 * 3600000) return done(false);
    var ctl = new AbortController(), tm = setTimeout(function () { ctl.abort(); }, 7000);
    fetch('https://open.er-api.com/v6/latest/USD', { signal: ctl.signal }).then(function (r) { return r.json(); }).then(function (j) {
      clearTimeout(tm); if (j && j.rates && j.rates.CDF) { fx = { rates: j.rates, t: Date.now() }; jset('carnet-fx', fx); done(false); } else done(true);
    }).catch(function () { clearTimeout(tm); done(true); });
  }
  var fxMan = function () { return jget('carnet-fx-man', {}); };
  var fxNum = function (s) { var v = parseFloat(String(s == null ? '' : s).replace(/\s/g, '').replace(',', '.')); return isFinite(v) && v > 0 ? v : 0; };
  var fxFmt = function (v, d) { return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: d == null ? 4 : d }).format(v); };
  function devise(el) {
    fxs.pair = fxs.f + '>' + fxs.to;
    el.innerHTML = '<div class="cc-card"><label class="cc-mut">Montant<input id="fx-a" inputmode="decimal" value="' + esc(fxs.a) + '" data-i="fxi"></label>' +
      '<div style="display:flex;gap:8px;align-items:end;margin-top:8px"><label class="cc-mut" style="flex:1">De<select id="fx-f" data-i="fxi">' + CUR.map(function (c) { return '<option' + (c === fxs.f ? ' selected' : '') + '>' + c + '</option>'; }).join('') + '</select></label><button class="cc-ib" data-a="fxsw" style="margin-bottom:2px">⇄</button>' +
      '<label class="cc-mut" style="flex:1">Vers<select id="fx-t" data-i="fxi">' + CUR.map(function (c) { return '<option' + (c === fxs.to ? ' selected' : '') + '>' + c + '</option>'; }).join('') + '</select></label></div></div>' +
      '<div class="cc-card"><label class="cc-mut">Taux manuel (facultatif)<input id="fx-m" inputmode="decimal" placeholder="Laisser vide = taux automatique" value="' + esc(fxMan()[fxs.pair] || '') + '" data-i="fxi"></label><div class="cc-mut" id="fx-ml" style="font-size:12px;margin-top:4px"></div></div>' +
      '<div class="cc-card" style="text-align:center"><div id="fx-r" style="font-size:30px">…</div><div class="cc-mut" id="fx-n">Chargement des taux…</div></div>';
    loadFx(function (err) { fxShow(err); });
  }
  function fxShow(err) {
    var r = $('#fx-r'); if (!r) return; fxs.a = $('#fx-a').value; fxs.f = $('#fx-f').value; fxs.to = $('#fx-t').value;
    var n = $('#fx-n'), mi = $('#fx-m'), ml = $('#fx-ml'), pk = fxs.f + '>' + fxs.to, man = fxMan();
    if (pk !== fxs.pair) { fxs.pair = pk; mi.value = man[pk] || ''; }   /* autre paire : on recharge son taux manuel */
    else { var raw = mi.value.trim(); if (!raw) { delete man[pk]; jset('carnet-fx-man', man); } else if (fxNum(raw)) { man[pk] = raw; jset('carnet-fx-man', man); } }
    var m = fxNum(mi.value), rf = fx.rates && fx.rates[fxs.f], rt = fx.rates && fx.rates[fxs.to], auto = rf && rt ? rt / rf : 0;
    ml.textContent = auto ? 'Taux automatique : 1 ' + fxs.f + ' = ' + fxFmt(auto) + ' ' + fxs.to + (m ? ' · c’est le vôtre qui est utilisé' : '') : (m ? '' : 'Taux automatique indisponible : saisissez le taux ci-dessus.');
    if (!m && !fx.rates) { r.textContent = '—'; n.textContent = 'Taux indisponibles (aucune connexion et aucune copie). Saisissez un taux manuel.'; return; }
    var a = parseFloat(String(fxs.a).replace(/\s/g, '').replace(',', '.')); if (!isFinite(a)) { r.textContent = '—'; n.textContent = 'Saisissez un montant.'; return; }
    var rate = m || auto; if (!rate) { r.textContent = '—'; n.textContent = 'Devise non disponible : saisissez un taux manuel.'; return; }
    var out = a * rate; r.textContent = fxFmt(out, out < 1 ? 6 : 2) + ' ' + fxs.to;
    n.textContent = '1 ' + fxs.f + ' = ' + fxFmt(rate) + ' ' + fxs.to + ' · ' + (m ? 'taux saisi par vous' : 'taux du ' + CC.fdate(fx.t) + (err ? ' (copie hors ligne)' : '') + ' · indicatif');
  }
  CC.inp('fxi', function () { fxShow(false); });
  CC.act('fxsw', function () {
    var f = $('#fx-f'), t = $('#fx-t'), mi = $('#fx-m'), x = f.value, m = fxNum(mi.value);
    f.value = t.value; t.value = x; fxs.pair = f.value + '>' + t.value;
    mi.value = m ? String(Number((1 / m).toPrecision(8))).replace('.', ',') : (fxMan()[fxs.pair] || '');
    fxShow(false);
  });

  /* ---------- Dictionnaire (Wiktionnaire) ---------- */
  var strip = function (h) { var d = new DOMParser().parseFromString('<body>' + String(h || '') + '</body>', 'text/html'); return (d.body.textContent || '').replace(/\s+/g, ' ').trim(); };
  /* Lecture du texte source (wikitexte) d'une page du Wiktionnaire : rubriques françaises, une ligne « # » = une définition */
  var cap = function (t) { t = String(t || '').trim(); return t.charAt(0).toUpperCase() + t.slice(1); };
  function wclean(t) {
    for (var i = 0; i < 5; i++) t = t.replace(/\{\{([^{}]*)\}\}/g, function (_, b) {
      var a = b.split('|'), n = a[0].trim().toLowerCase();
      if (n === 'lexique') return a[1] && !/^lang=/.test(a[1]) ? '(' + cap(a[1]) + ') ' : '';
      if (n === 'w' || n === 'lien' || n === 'l') return a[1] && !/^lang=/.test(a[1]) ? a[1] : '';
      if (a[1] && a[1].trim() === 'fr' && n.length < 30) return '(' + cap(n) + ') ';
      return '';
    });
    return t.replace(/<ref[^>]*>[\s\S]*?<\/ref>|<ref[^>]*\/>|<[^>]+>/g, '').replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, '$2').replace(/'{2,}/g, '').replace(/\s+/g, ' ').trim();
  }
  function wikiDefs(wt) {
    var m = /^==\s*\{\{langue\|fr\}\}\s*==\s*$/m.exec(String(wt || '')); if (!m) return [];
    var rest = wt.slice(m.index + m[0].length), nx = /^==\s*\{\{langue\|/m.exec(rest); if (nx) rest = rest.slice(0, nx.index);
    var out = [], cur = null;
    rest.split('\n').forEach(function (ln) {
      var h = /^=+\s*\{\{S\|([^|}]+)\|fr(?:\||\}\})/.exec(ln);
      if (h) { cur = { p: h[1].replace(/_/g, ' '), d: [] }; out.push(cur); return; }
      if (/^=+\s*\{\{S\|/.test(ln)) { cur = null; return; }
      if (cur && /^#(?![*:#])\s*\S/.test(ln)) { var t = wclean(ln.replace(/^#\s*/, '')); if (t.length > 1 && cur.d.length < 6) cur.d.push(t); }
    });
    return out.filter(function (x) { return x.d.length; }).slice(0, 4);
  }
  CC.wikiDefs = wikiDefs;
  function dico(el) {
    var hist = jget('carnet-dico-h', []);
    el.innerHTML = '<form class="cc-ask" data-f="dico"><input id="dc-q" placeholder="Un mot (ex. quorum, pérenne…)" autocomplete="off" autocapitalize="off"><button>🔍</button></form><div id="dc-r"></div>' +
      (hist.length ? '<p class="cc-mut">Récents : ' + hist.map(function (w) { return '<button class="cc-chip" data-a="dw:' + esc(w) + '">' + esc(w) + '</button>'; }).join('') + '</p>' : '');
  }
  async function look(w) {
    var o = $('#dc-r'); if (!o) return; w = String(w || '').trim().toLowerCase(); if (!w) return;
    var cache = jget('carnet-dico', {}), res = cache[w]; o.innerHTML = '<p class="cc-mut">Recherche…</p>';
    if (!res) {
      try {
        var r = await fetch('https://fr.wiktionary.org/w/api.php?action=parse&format=json&formatversion=2&prop=wikitext&redirects=1&origin=*&page=' + encodeURIComponent(w));
        if (!r.ok) throw new Error('http_' + r.status);
        var j = await r.json();
        if (j.error && j.error.code === 'missingtitle') { o.innerHTML = '<p class="cc-mut">Aucune définition trouvée pour « ' + esc(w) + ' ». Vérifiez l’orthographe (forme de base : singulier, infinitif).</p>'; return; }
        if (j.error) throw new Error(j.error.code || 'erreur');
        res = wikiDefs((j.parse && j.parse.wikitext) || '');
        if (!res.length) { o.innerHTML = '<p class="cc-mut">Aucune définition française trouvée pour « ' + esc(w) + ' ».</p>'; return; }
        cache[w] = res; var ks = Object.keys(cache); if (ks.length > 150) delete cache[ks[0]]; jset('carnet-dico', cache);
      } catch (e) { o.innerHTML = '<p class="cc-mut">Dictionnaire indisponible hors connexion (les mots déjà consultés restent disponibles).</p>'; return; }
    }
    var h = jget('carnet-dico-h', []).filter(function (x) { return x !== w; }); h.unshift(w); jset('carnet-dico-h', h.slice(0, 8));
    o.innerHTML = '<section class="cc-card"><h3>' + esc(w) + '</h3>' + res.map(function (s) { return '<p style="margin:8px 0 2px"><i class="cc-mut">' + esc(s.p) + '</i></p><ol style="margin:0;padding-left:20px">' + s.d.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ol>'; }).join('') + '<p class="cc-mut" style="font-size:12px;margin:10px 0 0">Source : Wiktionnaire (licence CC BY-SA).</p></section>';
  }
  CC.form('dico', function () { look($('#dc-q').value); });
  CC.act('dw', function (w) { var q = $('#dc-q'); if (q) q.value = w; look(w); });

  /* ---------- Reçues : PV et notes envoyés par d'autres (table cn_partages existante) ---------- */
  var R = [];
  CC.reg('recues', async function (el) {
    el.innerHTML = '<div class="cc-bar"><h2>Reçues</h2></div><div id="cc-rl"><p class="cc-mut">Chargement…</p></div>';
    try {
      await tok(); R = await api('/rest/v1/cn_partages?select=*&order=cree_le.desc&limit=50');
      $('#cc-rl').innerHTML = R.map(function (x) { return '<section class="cc-card"><b>' + esc(x.titre || 'Document') + '</b><br><small class="cc-mut">De ' + esc(x.de_email) + ' · ' + CC.fdate(x.cree_le) + '</small><p class="cc-mut" style="margin:6px 0">' + esc(CC.plain(x.html).slice(0, 160)) + '…</p><div class="cc-row"><button class="cc-b1" data-a="rkeep:' + x.id + '">＋ Enregistrer</button><button class="cc-b2" data-a="rdrop:' + x.id + '">Ignorer</button></div></section>'; }).join('') || '<p class="cc-mut">Rien de reçu. Quand un collaborateur vous envoie un PV ou une note, il apparaît ici.</p>';
    } catch (e) { $('#cc-rl').innerHTML = '<p class="cc-mut">Impossible de charger (hors ligne ?).</p>'; }
  });
  CC.act('rkeep', async function (id) {
    var x = R.filter(function (a) { return String(a.id) === String(id); })[0]; if (!x) return; var s = CC.S();
    if (!s.dos.some(function (d) { return d.id === 'recues'; })) s.dos.push({ id: 'recues', nom: 'Reçues', ico: '📥', col: '#4a7fc1' });
    var h = CC.clean(x.html); CC.newDoc('recu', 'recues', { titre: (x.titre || 'Document reçu') + ' — de ' + x.de_email, h: h, txt: CC.plain(h) });
    try { await api('/rest/v1/cn_partages?id=eq.' + id, { m: 'DELETE' }); } catch (e) {} T('Enregistré dans le dossier « Reçues »'); CC.refresh();
  });
  CC.act('rdrop', async function (id) { try { await api('/rest/v1/cn_partages?id=eq.' + id, { m: 'DELETE' }); } catch (e) {} CC.refresh(); });
})();
