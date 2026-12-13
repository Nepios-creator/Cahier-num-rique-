/* v47 : « Compléter » intelligent (les notes sont enrichies en place, ajouts en vert, bouton Original / Complété)
   et « Leçon complète » approfondie (plan exhaustif de la note, un développement par point).
   Fonction serveur : cn-enrichir. Si elle est absente, on retombe sur l'ancien comportement. À charger après v46.js. */
(function () {
  'use strict';
  var FN = 'cn-enrichir';
  var CX = null;                       // travail en cours (animation)
  var OLD_ENR = window.enr, OLD_LECON = window.cn34Lecon;

  var st = document.createElement('style');
  st.textContent =
    '.cn47a{background:#d1fae5;border-radius:4px;padding:0 2px;-webkit-box-decoration-break:clone;box-decoration-break:clone}' +
    '#ed.cn47-orig .cn47a{display:none}' +
    '.cn47p{display:block;border-radius:8px;padding:4px 8px;margin:4px 0}' +
    '#cn47bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 12px;margin:6px 0;border-radius:16px;background:#ecfdf5;border:1px solid #10b981;color:#065f46;flex:none;font-size:14px}' +
    '#cn47bar b{flex:1;min-width:130px}' +
    '#cn47bar button{padding:8px 12px;border-radius:12px;border:1px solid #10b981;background:#fff;color:#065f46;font-weight:600}' +
    '#cn47bar button.p{background:#059669;color:#fff;border-color:#059669}' +
    '#cn47l{position:fixed;top:0;right:0;bottom:0;left:0;z-index:300;background:#000a;display:flex}' +
    '#cn47l .scb{display:flex;flex-direction:column}' +
    '#cn47l .lc{font-size:16px;line-height:1.75;color:#1b1d2e;overflow:auto;-webkit-overflow-scrolling:touch}' +
    '#cn47l .lc h3{margin:22px 0 6px;font-size:19px;color:#3730a3;border-left:4px solid #6366f1;padding-left:10px}' +
    '#cn47l .lc h2{margin:30px 0 8px;font-size:22px;color:#1e1b4b;border-bottom:2px solid #6366f1;padding-bottom:4px}' +
    '#cn47l .lc p{margin:8px 0}#cn47l .lc ul,#cn47l .lc ol{margin:8px 0;padding-left:22px}#cn47l .lc li{margin:4px 0}';
  document.head.appendChild(st);

  function say(m) { try { toast(m); } catch (e) { try { alert(m); } catch (x) {} } }
  function edEl() { return document.getElementById('ed'); }
  function saveNow() { var e = edEl(); if (!e || typeof pg === 'undefined' || !pg) return; pg.html = e.innerHTML; try { save(); } catch (x) {} }
  function slp(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  /* ---------- Découpage de la page en blocs de texte ---------- */
  var BLK = 'p,div,li,h1,h2,h3,h4,h5,h6,blockquote,td,th,pre';
  var SKIP = '[data-ind],[data-cplx],[contenteditable="false"],#cn47bar';

  function isBlock(n) { return n.nodeType === 1 && /^(P|DIV|LI|H[1-6]|BLOCKQUOTE|TD|TH|PRE|UL|OL|TABLE|TR|TBODY|THEAD)$/.test(n.tagName); }

  // Transforme « texte<br>texte » en un bloc par ligne, pour pouvoir traiter chaque ligne.
  function splitBr(box) {
    var hasBr = false, k;
    for (k = 0; k < box.childNodes.length; k++) if (box.childNodes[k].nodeName === 'BR') { hasBr = true; break; }
    if (!hasBr) return;
    var runs = [], out = [], curr = [];
    Array.prototype.slice.call(box.childNodes).forEach(function (n) {
      if (n.nodeName === 'BR') { runs.push({ nodes: curr, br: 1 }); curr = []; }
      else if (isBlock(n) || (n.nodeType === 1 && n.matches && n.matches(SKIP))) { if (curr.length) runs.push({ nodes: curr }); runs.push({ blk: n }); curr = []; }
      else curr.push(n);
    });
    if (curr.length) runs.push({ nodes: curr });
    runs.forEach(function (r) {
      if (r.blk) { out.push(r.blk); return; }
      if (!r.nodes.length && !r.br) return;
      var d = document.createElement('div');
      if (r.nodes.length) r.nodes.forEach(function (n) { d.appendChild(n); }); else d.appendChild(document.createElement('br'));
      out.push(d);
    });
    while (box.firstChild) box.removeChild(box.firstChild);
    out.forEach(function (n) { box.appendChild(n); });
  }

  function prepare(ed) {
    splitBr(ed);
    Array.prototype.slice.call(ed.querySelectorAll(BLK)).forEach(function (b) {
      if (b.closest(SKIP) && b.closest(SKIP) !== ed) return;
      if (!b.querySelector(BLK)) splitBr(b);
    });
    // texte « nu » directement dans l'éditeur, mêlé à des blocs
    var run = [];
    function flush(before) {
      if (!run.length) return;
      var txt = run.map(function (n) { return n.textContent; }).join('');
      if (txt.trim()) { var d = document.createElement('div'); ed.insertBefore(d, before || null); run.forEach(function (n) { d.appendChild(n); }); }
      run = [];
    }
    Array.prototype.slice.call(ed.childNodes).forEach(function (n) {
      if (isBlock(n) || (n.nodeType === 1 && n.matches && n.matches(SKIP))) flush(n); else run.push(n);
    });
    flush(null);
  }

  function ownText(b) {      // texte de l'étudiant seulement (sans les ajouts de l'IA)
    var c = b.cloneNode(true);
    Array.prototype.forEach.call(c.querySelectorAll('.cn47a,[data-cn42]'), function (n) { n.remove(); });
    return c.textContent.replace(/ /g, ' ');
  }

  function boldShare(b) {      // part du texte réellement affichée en gras (balises b/strong, style, titres)
    var w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT, { acceptNode: function (n) { return n.parentNode.closest && n.parentNode.closest('.cn47a,[data-cn42]') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT; } });
    var all = 0, bold = 0, n;
    while ((n = w.nextNode())) {
      var t = n.nodeValue.replace(/[\s ]/g, ''); if (!t) continue;
      all += t.length;
      var fw = 400; try { var v = getComputedStyle(n.parentElement).fontWeight; fw = /^(bold|bolder)$/.test(v) ? 700 : (parseInt(v, 10) || 400); } catch (e) {}
      if (fw >= 600) bold += t.length;
    }
    return all ? bold / all : 0;
  }
  function fullyBold(b) {      // texte en gras = titre, sous-titre ou point : on n'y touche pas
    var sh = boldShare(b);
    if (sh >= 0.98) return true;
    var t = ownText(b).trim();
    return sh >= 0.85 && t.length < 180 && !/[.!?]$/.test(t);
  }

  function collect(ed) {
    var list = [];
    Array.prototype.forEach.call(ed.querySelectorAll(BLK), function (b) {
      if (b === ed || b.querySelector(BLK)) return;
      var s = b.closest(SKIP); if (s && s !== ed) return;
      var t = ownText(b).replace(/\s+/g, ' ').trim();
      if (t.length < 2) return;
      var h = (/^H[1-6]$/.test(b.tagName) || fullyBold(b)) ? '(titre) ' : '';
      list.push({ el: b, i: list.length + 1, t: t, send: h + t });
    });
    return list;
  }

  /* ---------- Appel du serveur ---------- */
  async function call(body) {
    await tok();
    var r = await fetch(SB + '/functions/v1/' + FN, { method: 'POST', headers: Object.assign({}, stH(), { 'Content-Type': 'application/json' }), body: JSON.stringify(body) });
    var j = {}; try { j = await r.json(); } catch (e) {}
    j.detail = String(j.message || j.msg || j.code || '').slice(0, 120);
    if (!r.ok && !j.error) j.error = 'http_' + r.status;
    j.status = r.status;
    return j;
  }
  function errMsg(j) {
    var e = j && j.error;
    if (e === 'limite') return 'Limite du jour atteinte pour « Compléter / Leçon ». Elle revient demain.';
    if (e === 'non_valide') return 'Votre compte n’est pas encore activé.';
    if (e === 'non_connecte') return 'Connectez-vous pour utiliser l’IA.';
    if (e === 'no_key') return 'L’IA n’est pas encore activée côté serveur.';
    if (e === 'notes_vides') return 'Écrivez d’abord quelques notes dans la page.';
    if (e === 'reseau') return 'Connexion impossible avec le serveur. Vérifiez votre internet. (' + ((j && j.detail) || 'réseau') + ')';
    var adm48 = false; try { adm48 = !!(typeof D !== 'undefined' && D && D.adm); } catch (x) {}
    if (e === 'hors_rdc' && window.cn48Block) { try { window.cn48Block('hard'); } catch (x) {} return 'Cette application fonctionne uniquement en République démocratique du Congo.'; }
    if (e === 'profil_requis' && window.cn48Profil) { try { window.cn48Profil(true); } catch (x) {} return 'Indiquez d’abord votre faculté et votre niveau.'; }
    if (!adm48) return 'Le service est très sollicité en ce moment. Patientez quelques minutes puis réessayez : vos notes sont intactes.';
    return 'IA indisponible pour le moment. Code : ' + e + ((j && j.detail) ? ' — ' + j.detail : '');
  }
  // Fonction absente du serveur (404), ou injoignable depuis le navigateur (une fonction non déployée n'envoie pas d'en-têtes CORS)
  function missingFn(j) { return j && (j.status === 404 || j.error === 'NOT_FOUND' || /not.?found|http_404/i.test(String(j.error || '') + String(j.message || '')) || (j.error === 'reseau' && navigator.onLine)); }

  async function wiki(q) {
    if (!q) return '';
    try {
      var ctl = new AbortController(), tm = setTimeout(function () { ctl.abort(); }, 4000);
      var r = await fetch('https://fr.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=' + encodeURIComponent(q) + '&gsrlimit=2&prop=extracts&exintro=1&explaintext=1&exchars=1800&format=json&origin=*', { signal: ctl.signal });
      clearTimeout(tm);
      var j = await r.json();
      return Object.values((j.query || {}).pages || {}).sort(function (a, b) { return a.index - b.index; })
        .map(function (p) { return p.title + ' : ' + (p.extract || ''); }).join('\n\n').slice(0, 4500);
    } catch (e) { return ''; }
  }
  function ctx() {
    return { cours: (typeof cur !== 'undefined' && cur ? cur.cours : '') || '', chap: (pg && pg.chap) || '', sujet: (pg && pg.sujet) || '' };
  }

  /* ---------- COMPLÉTER : enrichissement en place ---------- */
  var nw = function (s) { return s.replace(/\s+/g, ''); };

  function parseMarks(t) {       // « abc ⟦def⟧ ghi » -> [{t:'abc ',a:0},{t:'def',a:1},{t:' ghi',a:0}]
    var out = [], re = /⟦([\s\S]*?)⟧/g, last = 0, m;
    while ((m = re.exec(t))) { if (m.index > last) out.push({ t: t.slice(last, m.index), a: 0 }); out.push({ t: m[1], a: 1 }); last = re.lastIndex; }
    if (last < t.length) out.push({ t: t.slice(last), a: 0 });
    return out;
  }

  function mkSpan(text) {
    var s = document.createElement('span');
    s.className = 'cn47a'; s.setAttribute('data-cn47', '1'); s.setAttribute('data-full', text);
    s.style.cssText = 'background:#d1fae5;border-radius:4px;padding:0 2px';
    return s;
  }

  function addPara(b, after, text) {      // nouveau paragraphe d'enrichissement, juste après le bloc (ou après le précédent ajout)
    var tag = b.el.tagName === 'LI' ? 'li' : 'div';
    var d = document.createElement(tag);
    d.className = 'cn47a cn47p'; d.setAttribute('data-cn47', '1'); d.setAttribute('data-full', text);
    d.style.cssText = 'background:#d1fae5;border-radius:8px;padding:4px 8px;margin:4px 0';
    var ref = after || b.el;
    ref.parentNode.insertBefore(d, ref.nextSibling);
    return d;
  }

  // Insère un span juste après le k-ième caractère non blanc du bloc (k = 0 : au début).
  function insertAt(block, k, span) {
    var w = document.createTreeWalker(block, NodeFilter.SHOW_TEXT, { acceptNode: function (n) { return n.parentNode.closest && n.parentNode.closest('.cn47a') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT; } });
    var n, seen = 0, hit = null, off = 0;
    if (k <= 0) { var first = w.nextNode(); if (first) { first.parentNode.insertBefore(span, first); } else block.insertBefore(span, block.firstChild); return; }
    while ((n = w.nextNode())) {
      var v = n.nodeValue, c = nw(v).length;
      if (seen + c >= k) {
        var need = k - seen, cnt = 0, i = 0;
        for (; i < v.length; i++) { if (!/\s/.test(v[i])) { cnt++; if (cnt === need) { i++; break; } } }
        hit = n; off = i; break;
      }
      seen += c;
    }
    if (!hit) { block.appendChild(span); return; }
    if (off >= hit.nodeValue.length) {
      var x = hit;
      while (x !== block && x.parentNode !== block && !x.nextSibling && x.parentNode) x = x.parentNode;
      if (x === block) block.appendChild(span); else x.parentNode.insertBefore(span, x.nextSibling);
    } else {
      var tail = hit.splitText(off);
      tail.parentNode.insertBefore(span, tail);
    }
  }

  function applyBlock(b, t) {
    var segs = parseMarks(t), orig = segs.filter(function (s) { return !s.a; }).map(function (s) { return s.t; }).join('');
    var adds = [];
    if (nw(orig) === nw(b.t)) {
      var pos = 0;
      segs.forEach(function (s) { if (s.a) { if (s.t.trim()) adds.push({ k: pos, t: s.t }); } else pos += nw(s.t).length; });
    } else {      // le texte renvoyé a été retouché : on garde l'original et on ajoute les compléments à la fin
      var all = segs.filter(function (s) { return s.a && s.t.trim(); }).map(function (s) { return s.t.trim(); }).join(' ');
      if (all) adds.push({ k: nw(b.t).length, t: all });
    }
    var spans = [];
    // du dernier au premier, pour ne pas décaler les positions
    adds.sort(function (a, c) { return c.k - a.k; }).forEach(function (a) {
      var txt = a.t.replace(/\s+/g, ' ');
      if (a.k > 0 && !/^[\s.,;:!?)\]»]/.test(txt)) txt = ' ' + txt;
      if (a.k <= 0 && !/\s$/.test(txt)) txt = txt + ' ';
      var s = mkSpan(txt); insertAt(b.el, a.k, s); spans.push(s);
    });
    return spans.reverse();
  }

  function stopAnim(done) {
    var c = CX; if (!c) return;
    if (c.timer) clearInterval(c.timer);
    c.spans.forEach(function (s) { var f = s.getAttribute('data-full'); if (f != null) { s.textContent = f; s.removeAttribute('data-full'); } });
    try { c.ed.contentEditable = 'true'; } catch (e) {}
    CX = null;
    try { c.pg.html = c.ed.innerHTML; save(); } catch (e) {}
    ensureBar();
    if (done) say('Notes complétées : les ajouts sont en vert. « Voir l’original » les masque.');
  }

  function animate(ed, spans) {
    var N = 0; spans.forEach(function (s) { N += s.getAttribute('data-full').length; });
    var dur = Math.min(9000, Math.max(2200, N * 10)), chunk = Math.max(1, Math.ceil(N / (dur / 40)));
    var c = CX = { ed: ed, pg: pg, spans: spans, i: 0, pos: 0, timer: 0 };
    ed.contentEditable = 'false';
    c.timer = setInterval(function () {
      var budget = chunk;
      while (budget > 0 && c.i < spans.length) {
        var s = spans[c.i], f = s.getAttribute('data-full');
        if (c.pos === 0) { try { s.scrollIntoView({ block: 'center' }); } catch (e) {} }
        var take = Math.min(budget, f.length - c.pos); c.pos += take; budget -= take;
        s.textContent = f.slice(0, c.pos);
        if (c.pos >= f.length) { s.removeAttribute('data-full'); c.i++; c.pos = 0; }
      }
      if (c.i >= spans.length) stopAnim(true);
    }, 40);
    return c;
  }

  function barBusy(msg) {
    var e = edEl(); if (!e) return;
    var b = document.getElementById('cn47bar');
    if (!b) { b = document.createElement('div'); b.id = 'cn47bar'; e.parentNode.insertBefore(b, e); }
    b.innerHTML = ''; var m = document.createElement('b'); m.textContent = msg; b.appendChild(m);
  }

  async function notesGo() {
    if (CX || window.__cn47busy) { say('Un travail est déjà en cours'); return; }
    if (typeof pg === 'undefined' || !pg || typeof cur === 'undefined' || !cur) { say('Ouvrez une page'); return; }
    var ed = edEl();
    if (!ed) { try { window.draw(1); await slp(250); } catch (e) {} ed = edEl(); }
    if (!ed) { say('Ouvrez la page en écriture'); return; }
    if (ed.classList.contains('cn47-orig')) { ed.classList.remove('cn47-orig'); ed.contentEditable = 'true'; }
    if (typeof D !== 'undefined' && !D.s) { say('Connectez-vous pour utiliser l’IA'); return; }
    prepare(ed);
    var L = collect(ed);
    if (!L.length) { say('Écrivez d’abord quelques notes dans la page'); return; }
    window.__cn47busy = 1; ed.blur();
    barBusy('✨ Lecture de vos notes et recherche du contexte… (10 à 40 s)');
    var j;
    try {
      var c = ctx(), w = await wiki((c.sujet || c.chap || c.cours || L[0].t).slice(0, 120));
      j = await call({ mode: 'notes', cours: c.cours, chap: c.chap, sujet: c.sujet, wiki: w, blocks: L.map(function (x) { return { i: x.i, t: x.send }; }) });
    } catch (e) { j = { error: 'reseau', detail: String((e && e.message) || e).slice(0, 80) }; }
    window.__cn47busy = 0;
    var bar = document.getElementById('cn47bar'); if (bar) bar.remove();
    if (!edEl() || edEl() !== ed) return;               // l'étudiant a quitté la page
    if (missingFn(j) && typeof OLD_ENR === 'function') { say('Fonction « cn-enrichir » pas encore active : ancienne méthode utilisée'); return OLD_ENR(); }
    if (j.error) { say(errMsg(j)); return; }
    var by = {}; L.forEach(function (x) { by[x.i] = x; });
    var spans = [];
    (j.blocks || []).forEach(function (r) {
      var b = by[r.i]; if (!b || !b.el.isConnected) return;
      b.t = b.send.replace(/^\(titre\) /, ''); var t = String(r.t || '').replace(/^\(titre\) /, '');
      if (t.indexOf('⟦') >= 0) spans = spans.concat(applyBlock(b, t));
      var last = null;
      (Array.isArray(r.after) ? r.after : []).forEach(function (pt) {
        pt = String(pt || '').replace(/\s+/g, ' ').trim(); if (!pt) return;
        last = addPara(b, last, pt); spans.push(last);
      });
    });
    if (!spans.length) { say('Vos notes sont déjà complètes : rien à ajouter'); ensureBar(); return; }
    spans.sort(function (a, b) { return (a.compareDocumentPosition(b) & 4) ? -1 : 1; });
    animate(ed, spans);
  }

  /* ---------- Barre « Original / Complété » (reste visible tant que la page contient des ajouts) ---------- */
  function ensureBar() {
    var e = edEl(), b = document.getElementById('cn47bar');
    if (window.__cn47busy) return;
    var has = !!(e && e.querySelector('.cn47a'));
    if (!has || CX) { if (b && !CX) b.remove(); return; }
    if (b && b.getAttribute('data-ok')) return;
    if (!b) { b = document.createElement('div'); b.id = 'cn47bar'; e.parentNode.insertBefore(b, e); }
    b.setAttribute('data-ok', '1'); b.innerHTML = '';
    var m = document.createElement('b'); m.textContent = '✨ Notes complétées (ajouts en vert)'; b.appendChild(m);
    var mk = function (t, f, p) { var x = document.createElement('button'); x.type = 'button'; x.textContent = t; if (p) x.className = 'p'; x.onclick = f; b.appendChild(x); return x; };
    var tog = mk('👁 Voir l’original', function () {
      var ed = edEl(); if (!ed) return;
      var on = ed.classList.toggle('cn47-orig');
      ed.contentEditable = on ? 'false' : 'true';
      tog.textContent = on ? '✨ Voir complété' : '👁 Voir l’original';
      m.textContent = on ? '📄 Vos notes d’origine (lecture seule)' : '✨ Notes complétées (ajouts en vert)';
      tog.className = on ? 'p' : '';
    });
    mk('✓ Garder', function () {
      var ed = edEl(); if (!ed) return;
      ed.classList.remove('cn47-orig'); ed.contentEditable = 'true';
      Array.prototype.slice.call(ed.querySelectorAll('.cn47a')).forEach(function (s) {
        if (s.classList.contains('cn47p')) { ['class', 'style', 'data-cn47', 'data-full'].forEach(function (a) { s.removeAttribute(a); }); }
        else s.replaceWith(document.createTextNode(s.textContent));
      });
      ed.normalize(); saveNow(); b.remove(); say('Ajouts conservés dans vos notes');
    });
    var del = mk('↩ Retirer', function () {
      if (del.getAttribute('data-a') !== '1') { del.setAttribute('data-a', '1'); del.textContent = 'Confirmer ?'; setTimeout(function () { del.removeAttribute('data-a'); del.textContent = '↩ Retirer'; }, 3000); return; }
      var ed = edEl(); if (!ed) return;
      ed.classList.remove('cn47-orig'); ed.contentEditable = 'true';
      Array.prototype.slice.call(ed.querySelectorAll('.cn47a')).forEach(function (s) { s.remove(); });
      ed.normalize(); saveNow(); b.remove(); say('Ajouts retirés : vos notes d’origine sont intactes');
    });
  }
  var q = 0;
  try { new MutationObserver(function () { if (q) return; q = requestAnimationFrame(function () { q = 0; ensureBar(); }); }).observe(document.body, { childList: true, subtree: true }); } catch (e) {}

  /* ---------- LEÇON COMPLÈTE ---------- */
  function closeL() { var o = document.getElementById('cn47l'); if (o) o.remove(); window.__cn47lessonBusy = 0; if (window.__cn47t) { clearInterval(window.__cn47t); window.__cn47t = 0; } }

  function plain(html) {
    var d = document.createElement('div'); d.innerHTML = html;
    Array.prototype.forEach.call(d.querySelectorAll('h3,p,li'), function (n) { n.appendChild(document.createTextNode('\n')); });
    return d.textContent.replace(/\n{3,}/g, '\n\n').trim();
  }

  async function leconGo() {
    if (window.__cn47lessonBusy) { say('La leçon est déjà en préparation'); return; }
    if (typeof pg === 'undefined' || !pg || typeof cur === 'undefined' || !cur) { say('Ouvrez une page'); return; }
    var ed = edEl();
    if (typeof D !== 'undefined' && !D.s) { say('Connectez-vous pour utiliser l’IA'); return; }
    var L = ed ? (prepare(ed), collect(ed)) : [];
    if (!L.length) { say('Écrivez d’abord quelques notes dans la page'); return; }
    window.__cn47lessonBusy = 1;
    var o = document.createElement('div'); o.id = 'cn47l';
    o.innerHTML = '<div class="scb"><div class="drh"><b>📘 Leçon complète</b><button id="cn47x">✕</button></div><div id="cn47r" style="padding:6px 2px"></div></div>';
    document.body.appendChild(o);
    var r = o.querySelector('#cn47r');
    o.querySelector('#cn47x').onclick = closeL;
    var t0 = Date.now(), steps = ['Lecture de toutes vos notes…', 'Établissement du plan : chaque point de la note est relevé…', 'Rédaction point par point, avec explications et exemples…', 'Vérification : aucun point oublié…'];
    var tick = function () { var s = Math.round((Date.now() - t0) / 1000), k = Math.min(steps.length - 1, Math.floor(s / 14)); r.innerHTML = '<p class="hint">' + steps[k] + '<br>' + s + ' s — comptez 30 à 100 secondes selon la longueur de la note. Vous pouvez patienter ici.</p>'; };
    tick(); window.__cn47t = setInterval(tick, 1000);
    var j;
    try {
      var c = ctx(), w = await wiki((c.sujet || c.chap || c.cours || L[0].t).slice(0, 120));
      j = await call({ mode: 'lecon', cours: c.cours, chap: c.chap, sujet: c.sujet, wiki: w, blocks: L.map(function (x) { return { i: x.i, t: x.send }; }) });
    } catch (e) { j = { error: 'reseau', detail: String((e && e.message) || e).slice(0, 80) }; }
    if (!document.getElementById('cn47l')) return;       // fermé pendant l'attente
    clearInterval(window.__cn47t); window.__cn47t = 0; window.__cn47lessonBusy = 0;
    if (missingFn(j) && typeof OLD_LECON === 'function') { closeL(); say('Fonction « cn-enrichir » pas encore active : ancienne méthode utilisée'); return OLD_LECON(); }
    if (j.error || !j.html) { r.innerHTML = '<p class="hint">' + errMsg(j) + '</p><div class="f"><button class="p" id="cn47re">Réessayer</button></div>'; var rb = r.querySelector('#cn47re'); if (rb) rb.onclick = function () { closeL(); leconGo(); }; return; }
    var title = 'Leçon : ' + ((pg.sujet || pg.chap || cur.cours || '').toString().slice(0, 60) || 'ma note');
    r.innerHTML = '<p class="hint">' + (j.points ? j.points + ' points de votre note développés. ' : '') + (typeof j.restant === 'number' ? 'Demandes restantes aujourd’hui : ' + j.restant + '/' + (j.max || 20) + '.' : '') + '</p><div class="lc">' + j.html + '</div>' +
      '<div class="f" style="position:sticky;bottom:-16px;background:var(--bg);padding:10px 0"><button class="p" id="cn47s">💾 Enregistrer dans Notes complémentaires</button><button id="cn47c">📋 Copier</button></div>';
    r.querySelector('#cn47s').onclick = function () { try { saveC(title, j.html, 'lecon'); } catch (e) { say('Enregistrement impossible'); } };
    r.querySelector('#cn47c').onclick = function () {
      var tx = plain(j.html);
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(tx).then(function () { say('Leçon copiée'); }, function () { say('Copie impossible'); });
      else say('Copie impossible sur cet appareil');
    };
  }

  /* ---------- Branchement : remplace les anciens boutons ---------- */
  window.enr = notesGo;
  window.lecon = window.cn34Lecon = window.cn38Lecon = leconGo;
  document.addEventListener('click', function (ev) {
    var t = ev.target && ev.target.closest && ev.target.closest('[data-cn38],[data-cn34]');
    if (!t) return;
    var tx = (t.textContent || '');
    if (/Le[cç]on/i.test(tx)) { ev.preventDefault(); ev.stopImmediatePropagation(); leconGo(); }
  }, true);
})();
