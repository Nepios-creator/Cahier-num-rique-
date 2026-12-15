/* v48 : Faculté + niveau LMD (remplace le pays), application réservée à la RDC, révision hebdomadaire (stockée sur le téléphone),
   impression (notes, leçons, examens, révisions, cahier entier), guide discret. À charger après v47.js et v48e.js. */
(function () {
'use strict';
var NS = 'cn48';
var $q = function (s, r) { return (r || document).querySelector(s); };
var E = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
var ls = {
  g: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  s: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
  d: function (k) { try { localStorage.removeItem(k); } catch (e) {} }
};
var jget = function (k, d) { try { var v = ls.g(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
var mail = function () { try { return String(D.s.email || '').toLowerCase(); } catch (e) { return ''; } };
var adm = function () { try { return !!D.adm; } catch (e) { return false; } };
var say = function (m) { try { toast(m); } catch (e) { alert(m); } };
var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

/* ---------- styles ---------- */
var css = document.createElement('style');
css.textContent =
'.cn48o{position:fixed;top:0;right:0;bottom:0;left:0;z-index:260;background:var(--bg,#fff);color:var(--ink,#111);overflow:auto;-webkit-overflow-scrolling:touch}' +
'.cn48m{position:fixed;top:0;right:0;bottom:0;left:0;z-index:270;background:#000b;display:flex;align-items:center;justify-content:center;padding:14px}' +
'.cn48c{background:var(--bg,#fff);color:var(--ink,#111);border:1px solid var(--line,#ddd);border-radius:20px;padding:18px;width:100%;max-width:460px;max-height:92vh;overflow:auto;box-sizing:border-box}' +
'.cn48c h2{margin:0 0 6px;font-size:20px}.cn48c p{line-height:1.5}' +
'.cn48h2{display:flex;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid var(--line,#ddd);position:sticky;top:0;background:var(--bg,#fff);z-index:2}' +
'.cn48h2 h1{margin:0;font-size:18px;flex:1}' +
'.cn48b{width:100%;box-sizing:border-box;padding:13px;border-radius:14px;border:1px solid var(--line,#ccc);background:transparent;color:inherit;font-size:16px;margin-top:8px}' +
'.cn48b.p{background:#1e40af;color:#fff;border-color:#1e40af;font-weight:700}.cn48b[disabled]{opacity:.45}' +
'.cn48i{width:100%;box-sizing:border-box;padding:12px;border:1px solid var(--line,#ccc);border-radius:12px;font-size:16px;background:transparent;color:inherit}' +
'.cn48l{max-height:34vh;overflow:auto;border:1px solid var(--line,#ddd);border-radius:12px;margin-top:8px}' +
'.cn48l button{display:block;width:100%;text-align:left;padding:11px 12px;border:0;border-bottom:1px solid var(--line,#eee);background:transparent;color:inherit;font-size:15px}' +
'.cn48l button.on{background:#1e40af;color:#fff}' +
'.cn48n{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}.cn48n button{padding:10px 14px;border-radius:999px;border:1px solid var(--line,#ccc);background:transparent;color:inherit;font-size:15px}.cn48n button.on{background:#1e40af;color:#fff;border-color:#1e40af}' +
'.cn48s{border:1px solid var(--line,#ddd);border-radius:16px;margin:12px 14px;padding:14px}' +
'.cn48s h3{margin:0 0 8px;font-size:17px}.cn48s ul{margin:6px 0 10px;padding-left:20px;line-height:1.55}' +
'.cn48ret{background:#fef9c3;color:#422006;border-radius:12px;padding:10px 12px;margin:8px 0;line-height:1.5}' +
'.cn48q{border-top:1px dashed var(--line,#ddd);padding-top:10px;margin-top:10px}.cn48q p{margin:0 0 6px;font-weight:600}' +
'.cn48q button{display:block;width:100%;text-align:left;margin-top:6px;padding:10px 12px;border-radius:12px;border:1px solid var(--line,#ccc);background:transparent;color:inherit;font-size:15px}' +
'.cn48q button.ok{background:#16a34a;color:#fff;border-color:#16a34a}.cn48q button.ko{background:#dc2626;color:#fff;border-color:#dc2626}' +
'.cn48q .ex{margin-top:8px;font-size:14px;opacity:.85;line-height:1.45}' +
'.cn48ban{display:block;width:100%;box-sizing:border-box;text-align:left;padding:12px 14px;border-radius:14px;border:1px solid var(--line,#ccc);background:transparent;color:inherit;font-size:15px;margin:0 0 10px}' +
'.cn48ban.hot{background:#1e40af;color:#fff;border-color:#1e40af}' +
'.cn48pb{border:1px solid var(--line,#ccc);background:transparent;color:inherit;border-radius:12px;padding:8px 12px;font-size:15px;margin:0 4px}' +
'@keyframes cn48p{0%{box-shadow:0 0 0 0 rgba(37,99,235,.65)}70%{box-shadow:0 0 0 12px rgba(37,99,235,0)}100%{box-shadow:0 0 0 0 rgba(37,99,235,0)}}' +
'.cn48-pulse{animation:cn48p 1.6s ease-out infinite;border-radius:14px}' +
'.cn48tip{position:fixed;left:12px;right:12px;max-width:420px;margin:0 auto;bottom:calc(14px + env(safe-area-inset-bottom,0px));z-index:120;background:var(--bg,#fff);color:var(--ink,#111);border:1px solid var(--line,#ddd);border-radius:16px;padding:10px 14px;box-shadow:0 8px 28px #0005;font-size:14.5px;line-height:1.45}' +
'.cn48tip div{margin:3px 0}';
document.head.appendChild(css);

/* ---------- Facultés et niveaux ---------- */
var FAC = ['Droit', 'Sciences économiques et de gestion', 'Médecine', 'Médecine dentaire', 'Médecine vétérinaire', 'Sciences pharmaceutiques', 'Sciences de la santé / Techniques médicales', 'Polytechnique', 'Sciences', 'Sciences agronomiques', 'Sciences de l’éducation et psychologie', 'Psychologie', 'Lettres et sciences humaines', 'Sciences sociales, administratives et politiques', 'Théologie', 'Information et communication', 'Architecture et urbanisme', 'Informatique et télécommunications', 'Mines et géologie', 'Pétrole, gaz et énergies renouvelables', 'Sciences de l’environnement', 'Sciences de l’information et de la communication', 'Pédagogie appliquée', 'Relations internationales', 'Commerce et finances', 'Gestion hôtelière et tourisme', 'Sciences infirmières', 'Santé publique', 'Biologie et chimie', 'Mathématiques, physique et informatique'];
var NIV = [['L1', 'L1 · Licence 1 (G1)'], ['L2', 'L2 · Licence 2 (G2)'], ['L3', 'L3 · Licence 3 (G3)'], ['M1', 'M1 · Master 1 (travail de recherche)'], ['M2', 'M2 · Master 2 (mémoire)'], ['D1', 'D1 · Doctorat 1'], ['D2', 'D2 · Doctorat 2'], ['D3', 'D3 · Doctorat 3 (thèse)']];
var pkey = function () { return NS + '_prof:' + mail(); };
var getProf = function () { var p = jget(pkey(), null); return p && p.faculte && p.niveau ? p : null; };
window.cn48Prof = getProf;

/* ---------- Blocage hors RDC ---------- */
var RDC = NS + '_rdc';
var cc = null;
var rdcFlag = function () { return ls.g(RDC) === '1'; };
function geo() {
  return new Promise(function (res) {
    var done = false, t = setTimeout(function () { if (!done) { done = true; res(null); } }, 6500);
    try {
      fetch('https://ipwho.is/?fields=success,country_code').then(function (r) { return r.json(); }).then(function (j) {
        if (done) return; done = true; clearTimeout(t); cc = j && j.success ? String(j.country_code || '').toUpperCase() : null; res(cc);
      }).catch(function () { if (!done) { done = true; clearTimeout(t); res(null); } });
    } catch (e) { done = true; clearTimeout(t); res(null); }
  });
}
function block(mode) {
  var o = $q('#cn48b'); if (o) o.remove();
  o = document.createElement('div'); o.id = 'cn48b'; o.className = 'cn48o'; o.style.zIndex = 400;
  o.innerHTML = '<div style="max-width:440px;margin:0 auto;padding:40px 22px;text-align:center"><div style="font-size:54px">🇨🇩</div><h2 style="font-size:22px">Disponible uniquement en RDC</h2>' +
    '<p style="line-height:1.55">Le Cahier numérique est réservé aux étudiants de la République démocratique du Congo. Votre position actuelle ne semble pas se trouver en RDC.</p>' +
    (mode === 'hard' ? '<p style="line-height:1.55" class="hint">Votre compte n’a pas été créé en RDC. Si vous pensez qu’il s’agit d’une erreur, contactez l’administration.</p>' :
      '<p style="line-height:1.55" class="hint">Si votre compte a été créé en RDC et que vous voyagez, vous pouvez vous connecter normalement.</p>') +
    '<button class="cn48b p" id="cn48br">Réessayer</button>' + (mode === 'hard' ? '' : '<button class="cn48b" id="cn48bl">J’ai un compte créé en RDC</button>') + '<p id="cn48bi" class="hint"></p></div>';
  document.body.appendChild(o);
  $q('#cn48br').onclick = async function () {
    $q('#cn48bi').textContent = 'Vérification…';
    var c = await geo();
    if (c === null || c === 'CD') { o.remove(); say('Merci, vous pouvez continuer.'); setTimeout(profGate, 500); } else $q('#cn48bi').textContent = 'Toujours hors RDC.';
  };
  var l = $q('#cn48bl'); if (l) l.onclick = function () { try { sessionStorage.setItem(NS + '_pass', '1'); } catch (e) {} o.remove(); };
}
window.cn48Block = block;
async function geoStart() {
  if (rdcFlag()) return;
  var c = await geo();
  var pass = false; try { pass = sessionStorage.getItem(NS + '_pass') === '1'; } catch (e) {}
  if (c && c !== 'CD' && !pass) block('geo');
}

/* ---------- Faculté et niveau ---------- */
function profil(force, then) {
  var old = $q('#cn48p'); if (old) old.remove();
  var cur0 = getProf() || {}, fac = cur0.faculte || '', niv = cur0.niveau || '', other = false;
  if (fac && FAC.indexOf(fac) < 0) other = true;
  var o = document.createElement('div'); o.id = 'cn48p'; o.className = 'cn48m'; o.style.zIndex = 380;
  o.innerHTML = '<div class="cn48c"><h2>🎓 Faculté et niveau</h2><p class="hint" style="margin:0 0 6px">Pour adapter l’IA à votre filière. ' + (force ? 'Cette étape est obligatoire.' : '') + '</p>' +
    '<b>Ma faculté</b><input class="cn48i" id="cn48fq" type="search" autocomplete="off" placeholder="Rechercher ma faculté…" style="margin-top:6px"><div class="cn48l" id="cn48fl"></div>' +
    '<input class="cn48i" id="cn48fo" maxlength="90" placeholder="Écrivez votre faculté" style="margin-top:8px;display:none">' +
    '<div style="margin-top:14px"><b>Mon niveau (LMD)</b></div><div class="cn48n" id="cn48n"></div><p id="cn48e" style="color:#b91c1c;min-height:18px;margin:8px 0 0;font-size:14px"></p>' +
    '<button class="cn48b p" id="cn48ok" disabled>Enregistrer</button>' + (force ? '' : '<button class="cn48b" id="cn48x">Fermer</button>') + '</div>';
  document.body.appendChild(o);
  var list = $q('#cn48fl'), fo = $q('#cn48fo'), ok = $q('#cn48ok'), er = $q('#cn48e');
  var norm = function (s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); };
  var val = function () { return other ? fo.value.replace(/\s+/g, ' ').trim() : fac; };
  var upd = function () { ok.disabled = !(val().length >= 2 && niv); };
  function drawL() {
    var q = norm($q('#cn48fq').value), h = '';
    FAC.forEach(function (f, i) { if (!q || norm(f).indexOf(q) >= 0) h += '<button data-i="' + i + '" class="' + (!other && f === fac ? 'on' : '') + '">' + E(f) + '</button>'; });
    h += '<button data-o="1" class="' + (other ? 'on' : '') + '">✏️ Autre (saisir ma faculté)</button>';
    list.innerHTML = h;
    Array.prototype.forEach.call(list.querySelectorAll('button'), function (b) {
      b.onclick = function () {
        if (b.dataset.o) { other = true; fo.style.display = 'block'; fo.focus(); } else { other = false; fac = FAC[+b.dataset.i]; fo.style.display = 'none'; }
        drawL(); upd();
      };
    });
  }
  function drawN() {
    var n = $q('#cn48n'); n.innerHTML = NIV.map(function (x) { return '<button data-n="' + x[0] + '" class="' + (x[0] === niv ? 'on' : '') + '">' + E(x[1]) + '</button>'; }).join('');
    Array.prototype.forEach.call(n.querySelectorAll('button'), function (b) { b.onclick = function () { niv = b.dataset.n; drawN(); upd(); }; });
  }
  if (other) { fo.style.display = 'block'; fo.value = fac; }
  $q('#cn48fq').oninput = drawL; fo.oninput = upd; drawL(); drawN(); upd();
  if (!force) $q('#cn48x').onclick = function () { o.remove(); };
  ok.onclick = async function () {
    ok.disabled = true; er.textContent = '';
    try {
      var f = val();
      var j = await cnxCall('cn-profil', { action: 'set', faculte: f, niveau: niv });
      if (j && j.error) {
        if (j.error === 'hors_rdc') { o.remove(); block('hard'); return; }
        er.textContent = j.error === 'faculte_invalide' ? 'Écrivez votre faculté.' : (adm() ? 'Échec : ' + j.error : 'Enregistrement impossible pour le moment. Réessayez dans un instant.'); ok.disabled = false; return;
      }
      ls.s(pkey(), JSON.stringify({ faculte: f, niveau: niv })); if (j && j.rdc) ls.s(RDC, '1');
      o.remove(); say('Faculté et niveau enregistrés ✓'); if (then) then();
    } catch (e) { er.textContent = 'Connexion impossible. Vérifiez internet et réessayez.'; ok.disabled = false; }
  };
}
window.cn48Profil = profil;

var gating = false;
async function profGate() {
  if (gating) return;
  try {
    if (!D.s || !D.ok || !navigator.onLine) return;
    if ($q('#sp') || $q('#cn48p') || $q('#cn48b')) return;
    if (getProf() && rdcFlag()) return;
    gating = true;
    var j = await cnxCall('cn-profil', { action: 'get' });
    if (!j || j.error) return;
    if (j.rdc) ls.s(RDC, '1');
    else if (cc && cc !== 'CD') { block('hard'); try { out(); } catch (e) {} return; }
    if (j.faculte && j.niveau) { ls.s(pkey(), JSON.stringify({ faculte: j.faculte, niveau: j.niveau })); return; }
    if (j.admin) return;
    profil(true);
  } catch (e) {} finally { gating = false; }
}

/* ---------- Impression ---------- */
var PCSS = '@page{size:A4;margin:16mm}*{box-sizing:border-box}body{font:12pt/1.55 Georgia,"Times New Roman",serif;color:#111;margin:0}h1{font-size:21pt;margin:0 0 4pt}h2{font-size:16pt;margin:16pt 0 4pt}h3{font-size:13pt;margin:12pt 0 3pt}h4{margin:8pt 0 2pt}img{max-width:100%;height:auto}table{border-collapse:collapse;max-width:100%}td,th{border:1px solid #999;padding:3pt 5pt}.sub{color:#555;font-size:10pt;margin:0 0 8pt}.pb{page-break-before:always}.q{margin:8pt 0;page-break-inside:avoid}.ln{border-bottom:1px solid #999;height:20pt}.ret{border:1px solid #aaa;padding:6pt 8pt;margin:6pt 0}';
function clean(html) {
  try {
    var d = new DOMParser().parseFromString('<body>' + String(html || '') + '</body>', 'text/html');
    Array.prototype.forEach.call(d.querySelectorAll('script,iframe,object,embed,link,style,audio,video,button'), function (n) { n.remove(); });
    Array.prototype.forEach.call(d.querySelectorAll('*'), function (n) {
      Array.prototype.slice.call(n.attributes).forEach(function (a) { if (/^on/i.test(a.name) || (/^(href|src)$/i.test(a.name) && /^\s*javascript:/i.test(a.value))) n.removeAttribute(a.name); });
    });
    return d.body.innerHTML;
  } catch (e) { return E(txt(html)); }
}
function fullDoc(title, body) { return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + E(title) + '</title><style>' + PCSS + '</style></head><body>' + body + '</body></html>'; }
function printDoc(title, body) {
  var html = fullDoc(title, body);
  try {
    var C = window.Capacitor;
    if (C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.Print && C.Plugins.Print.html) {
      return C.Plugins.Print.html({ html: html, title: title }).catch(function () { webPrint(html); });
    }
  } catch (e) {}
  webPrint(html);
}
function webPrint(html) {
  var f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none';
  f.onload = function () { setTimeout(function () { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { say('Impression indisponible sur cet appareil.'); } setTimeout(function () { f.remove(); }, 90000); }, 400); };
  f.srcdoc = html; document.body.appendChild(f);
}
window.cn48Print = function (title, body) { printDoc(title || 'Cahier numérique', clean(body)); };
var fdate = function (ms) { try { return new Date(ms).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return ''; } };

async function pageHtml(c, p, opt) {
  var h = '<h2>' + E(p.sujet || 'Sans titre') + '</h2><p class="sub">' + E(c.cours || '') + (p.chap ? ' · ' + E(p.chap) : '') + (p.start ? ' · ' + E(fdate(p.start)) : '') + '</p>';
  if (opt.notes) h += clean(p.html || '');
  if (opt.cpl && p.cpl && p.cpl.length) { h += '<h3>Notes complémentaires</h3>'; p.cpl.forEach(function (x) { h += '<h4>' + E(x.t || 'Complément') + '</h4>' + clean(x.h || ''); }); }
  if (opt.tr && p.att) {
    for (var i = 0; i < p.att.length; i++) {
      var a = p.att[i]; if (!a || a.k !== 'a') continue;
      try { var t = await fget('tr:' + a.id); if (t) h += '<h3>Transcription · ' + E(a.n || 'audio') + '</h3><p>' + E(String(t)).replace(/\n/g, '<br>') + '</p>'; } catch (e) {}
    }
  }
  return h;
}
function ask(title, opts, go) {
  var o = document.createElement('div'); o.className = 'cn48m';
  o.innerHTML = '<div class="cn48c"><h2>' + E(title) + '</h2>' + opts.map(function (x, i) { return '<label style="display:flex;gap:10px;align-items:center;padding:8px 0;font-size:16px"><input type="checkbox" data-i="' + i + '"' + (x.on ? ' checked' : '') + ' style="width:22px;height:22px"> ' + E(x.l) + '</label>'; }).join('') +
    '<button class="cn48b p" id="cn48go">🖨 Imprimer</button><button class="cn48b" id="cn48no">Annuler</button></div>';
  document.body.appendChild(o);
  $q('#cn48no', o).onclick = function () { o.remove(); };
  $q('#cn48go', o).onclick = function () { var r = {}; Array.prototype.forEach.call(o.querySelectorAll('input'), function (i) { r[opts[+i.dataset.i].k] = i.checked; }); o.remove(); go(r); };
}
function printCahier() {
  if (!cur) return;
  ask('Imprimer le cahier « ' + (cur.cours || '') + ' »', [{ k: 'notes', l: 'Mes notes', on: 1 }, { k: 'cpl', l: 'Notes complémentaires', on: 1 }, { k: 'tr', l: 'Transcriptions des audios', on: 0 }], async function (opt) {
    var ps = (cur.pages || []).filter(function (p) { return !p.del; }).sort(function (a, b) { return (a.start || 0) - (b.start || 0); });
    if (!ps.length) return say('Ce cahier est vide.');
    say('Préparation de l’impression…');
    var body = '<h1>' + E(cur.cours || 'Cahier') + '</h1><p class="sub">' + E(cur.prof || '') + ' · imprimé le ' + E(fdate(Date.now())) + '</p>';
    for (var i = 0; i < ps.length; i++) body += '<section class="' + (i ? 'pb' : '') + '">' + await pageHtml(cur, ps[i], opt) + '</section>';
    printDoc(cur.cours || 'Cahier', body);
  });
}
function printPage() {
  if (!cur || !pg) return;
  ask('Imprimer cette page', [{ k: 'notes', l: 'Mes notes', on: 1 }, { k: 'cpl', l: 'Notes complémentaires', on: 1 }, { k: 'tr', l: 'Transcriptions des audios', on: 0 }], async function (opt) {
    var html = pg.html;
    try { var ed = $q('#ed'); if (ed) html = ed.innerHTML; } catch (e) {}
    var p = Object.assign({}, pg, { html: html });
    printDoc(pg.sujet || 'Page', await pageHtml(cur, p, opt));
  });
}
function printNode(sel, title) {
  var n = $q(sel); if (!n) return;
  var c = n.cloneNode(true);
  Array.prototype.forEach.call(c.querySelectorAll('textarea'), function (t) { var d = document.createElement('div'); d.innerHTML = '<div class="ln"></div><div class="ln"></div><div class="ln"></div>'; t.parentNode.replaceChild(d, t); });
  Array.prototype.forEach.call(c.querySelectorAll('input'), function (t) { var s = document.createElement('span'); s.textContent = (t.type === 'radio' || t.type === 'checkbox') ? '☐ ' : '________________'; t.parentNode.replaceChild(s, t); });
  Array.prototype.forEach.call(c.querySelectorAll('.cn48p,.cn48pb'), function (x) { x.remove(); });
  printDoc(title, clean('<h1>' + E(title) + '</h1>' + c.innerHTML));
}
function pbtn(label, fn) { var b = document.createElement('button'); b.type = 'button'; b.className = 'cn48pb cn48p'; b.textContent = label || '🖨'; b.setAttribute('aria-label', 'Imprimer'); b.onclick = function (ev) { ev.stopPropagation(); fn(); }; return b; }
function inject() {
  try {
    var eh = $q('.ed .eh');
    if (eh && !eh.querySelector('.cn48p')) eh.appendChild(pbtn('🖨', printPage));
    var del = $q('#del');
    if (del && !$q('.cn48cb') && !$q('.ed')) { var b = pbtn('🖨', printCahier); b.classList.add('cn48cb'); del.parentNode.insertBefore(b, del); }
    var ak = $q('#ak .card');
    if (ak && !$q('#ak .cn48p')) { var b2 = pbtn('🖨 Imprimer', function () { printNode('#ak .card', 'Notes complémentaires'); }); ak.parentNode.insertBefore(b2, ak); }
    var v = $q('#v13b');
    if (v && !v.querySelector('.cn48p') && v.querySelector('.v13q')) { var b3 = pbtn('🖨 Imprimer', function () { printNode('#v13b', 'Examen simulé / révision'); }); v.insertBefore(b3, v.firstChild); }
    var l = $q('#cn47l');
    var lh = l && l.querySelector('.drh'), lc = l && l.querySelector('.lc');
    if (lh && lc && !lh.querySelector('.cn48p')) { var b4 = pbtn('🖨', function () { printNode('#cn47l .lc', 'Leçon complète'); }); lh.insertBefore(b4, lh.querySelector('#cn47x')); }
  } catch (e) {}
}
var injT = null;
new MutationObserver(function () { clearTimeout(injT); injT = setTimeout(inject, 200); }).observe(document.body, { childList: true, subtree: true });

/* ---------- Révision hebdomadaire ---------- */
var CFG = NS + '_cfg';
var cfg = function () { var c = jget(CFG, {}); return { on: c.on !== false, day: c.day == null ? 0 : c.day, at: c.at || '16:00', re: c.re || '20:00' }; };
var DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
var tm = function (s) { var p = String(s || '16:00').split(':'); return [Math.min(23, +p[0] || 0), Math.min(59, +p[1] || 0)]; };
var ymd = function (d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); };
function slotAt(base, hm, day) { var d = new Date(base); d.setHours(hm[0], hm[1], 0, 0); d.setDate(d.getDate() + ((day - d.getDay() + 7) % 7)); return d; }
function lastSlot(now) { /* dernier créneau de présentation <= maintenant */
  var c = cfg(), d = slotAt(now, tm(c.at), c.day); if (d > now) d.setDate(d.getDate() - 7); return d;
}
var doneKey = function () { return NS + '_done:' + mail(); };
var doneSet = function () { return jget(doneKey(), {}); };
function markDone(slot) { var s = doneSet(); s[ymd(slot)] = 1; var ks = Object.keys(s).sort().slice(-12), n = {}; ks.forEach(function (k) { n[k] = 1; }); ls.s(doneKey(), JSON.stringify(n)); }
function windowStart(end) { var d = new Date(end); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - 6); return d.getTime(); }
function chunks(t, max) {
  t = String(t || '').replace(/\s+/g, ' ').trim(); var out = [];
  while (t.length > max) { var i = t.lastIndexOf('. ', max); if (i < max * 0.5) i = max; out.push(t.slice(0, i + 1).trim()); t = t.slice(i + 1).trim(); }
  if (t) out.push(t); return out;
}
async function gather(ws) {
  var res = [];
  for (var ci = 0; ci < (D.c || []).length; ci++) {
    var c = D.c[ci]; if (!c || c.del) continue; var items = [];
    var add = function (lab, t) { chunks(t, 2800).forEach(function (x, i) { if (items.length < 40) items.push({ l: lab + (i ? ' (suite ' + (i + 1) + ')' : ''), t: x }); }); };
    for (var pi = 0; pi < (c.pages || []).length; pi++) {
      var p = c.pages[pi]; if (!p || p.del) continue;
      var act = Math.max(p.start || 0, p.u || 0) >= ws, name = 'Page « ' + (p.sujet || 'sans titre') + ' »';
      if (act) { var t = txt(p.html || ''); if (t.length > 30) add(name, t); }
      (p.cpl || []).forEach(function (x) { if ((x.d || 0) >= ws) { var t2 = txt(x.h || ''); if (t2.length > 30) add(name + ' · complément « ' + (x.t || '') + ' »', t2); } });
      for (var ai = 0; ai < (p.att || []).length; ai++) {
        var a = p.att[ai]; if (!a || a.k !== 'a') continue;
        if ((a.d || 0) >= ws || act) { try { var tr = await fget('tr:' + a.id); if (tr && String(tr).length > 30 && (a.d || 0) >= ws) add(name + ' · audio « ' + (a.n || '') + ' »', String(tr)); } catch (e) {} }
      }
    }
    if (items.length) res.push({ id: String(c.id), nom: c.cours || 'Cahier', items: items });
  }
  return res;
}
var rkey = function (k) { return 'rev48:' + mail() + ':' + k; };
var ridx = function () { return jget(NS + '_revs:' + mail(), []); };
async function saveRev(r) {
  try { await fput(rkey(r.key), JSON.stringify(r)); } catch (e) { return false; }
  var ix = ridx().filter(function (x) { return x.key !== r.key; }); ix.unshift({ key: r.key, gen: r.gen, ws: r.ws, n: r.matieres.length });
  ix.slice(12).forEach(function (x) { try { fput(rkey(x.key), ''); } catch (e) {} });
  ls.s(NS + '_revs:' + mail(), JSON.stringify(ix.slice(0, 12))); return true;
}
async function loadRev(key) { try { var s = await fget(rkey(key)); return s ? JSON.parse(s) : null; } catch (e) { return null; } }
function revBody(r, withKey) {
  var h = '<h1>Révision de la semaine</h1><p class="sub">Du ' + E(fdate(r.ws)) + ' au ' + E(fdate(r.gen)) + '</p>', corr = '';
  r.matieres.forEach(function (m) {
    if (m.erreur) return;
    h += '<h2>' + E(m.nom) + '</h2>';
    if (m.resume && m.resume.length) h += '<h3>Résumé</h3><ul>' + m.resume.map(function (x) { return '<li>' + E(x) + '</li>'; }).join('') + '</ul>';
    if (m.retenir) h += '<div class="ret"><b>À retenir :</b> ' + E(m.retenir) + '</div>';
    if (m.quiz && m.quiz.length) {
      h += '<h3>Quiz d’autoévaluation</h3>'; corr += '<h3>' + E(m.nom) + '</h3>';
      m.quiz.forEach(function (q, i) {
        h += '<div class="q"><b>' + (i + 1) + '. ' + E(q.q) + '</b><br>' + q.choix.map(function (c, k) { return '☐ ' + 'ABCD'[k] + '. ' + E(c); }).join('<br>') + '</div>';
        corr += '<p>' + (i + 1) + '. <b>' + 'ABCD'[q.bonne] + '</b> — ' + E(q.explication || '') + '</p>';
      });
    }
  });
  return h + '<section class="pb"><h2>Corrigé du quiz</h2>' + corr + '</section>';
}
function fname(r) { return ('Revision de la semaine ' + ymd(new Date(r.gen))).replace(/[^A-Za-z0-9 ._-]/g, '') + '.html'; }
function download(r) {
  try {
    var b = new Blob([fullDoc('Révision de la semaine', revBody(r))], { type: 'text/html;charset=utf-8' }), a = document.createElement('a');
    a.href = URL.createObjectURL(b); a.download = fname(r); document.body.appendChild(a); a.click(); setTimeout(function () { a.remove(); URL.revokeObjectURL(a.href); }, 4000);
    say('Fichier téléchargé sur ce téléphone.');
  } catch (e) { say('Téléchargement impossible. Utilisez Imprimer → Enregistrer au format PDF.'); }
}
function viewRev(r) {
  var o = $q('#cn48r'); if (o) o.remove();
  o = document.createElement('div'); o.id = 'cn48r'; o.className = 'cn48o'; o.style.zIndex = 290;
  var score = 0, tot = 0;
  r.matieres.forEach(function (m) { if (m.quiz) tot += m.quiz.length; });
  var h = '<div class="cn48h2"><button id="cn48rx" style="font-size:22px;background:transparent;border:0;color:inherit">‹</button><h1>Révision de la semaine</h1><button class="cn48pb" id="cn48rp">🖨</button></div>' +
    '<p class="hint" style="margin:10px 14px 0">Du ' + E(fdate(r.ws)) + ' au ' + E(fdate(r.gen)) + ' · enregistrée sur ce téléphone uniquement.</p><p id="cn48sc" style="margin:6px 14px;font-weight:700"></p>';
  r.matieres.forEach(function (m, mi) {
    h += '<div class="cn48s"><h3>📘 ' + E(m.nom) + '</h3>';
    if (m.erreur) { h += '<p class="hint">Cette matière n’a pas pu être traitée. Relancez la révision plus tard.</p></div>'; return; }
    if (m.resume && m.resume.length) h += '<b>Résumé</b><ul>' + m.resume.map(function (x) { return '<li>' + E(x) + '</li>'; }).join('') + '</ul>';
    if (m.retenir) h += '<div class="cn48ret">⭐ ' + E(m.retenir) + '</div>';
    (m.quiz || []).forEach(function (q, qi) {
      h += '<div class="cn48q" data-m="' + mi + '" data-q="' + qi + '"><p>' + (qi + 1) + '. ' + E(q.q) + '</p>' + q.choix.map(function (c, k) { return '<button data-k="' + k + '">' + 'ABCD'[k] + '. ' + E(c) + '</button>'; }).join('') + '<div class="ex"></div></div>';
    });
    h += '</div>';
  });
  h += '<div style="padding:4px 14px 30px"><button class="cn48b" id="cn48dl">⬇️ Télécharger sur ce téléphone</button><button class="cn48b" id="cn48pr">🖨 Imprimer (avec corrigé)</button></div>';
  o.innerHTML = h; document.body.appendChild(o);
  var sc = function () { $q('#cn48sc').textContent = tot ? 'Quiz : ' + score + ' / ' + tot + ' bonne(s) réponse(s)' : ''; }; sc();
  Array.prototype.forEach.call(o.querySelectorAll('.cn48q'), function (qd) {
    var q = r.matieres[+qd.dataset.m].quiz[+qd.dataset.q], done = false;
    Array.prototype.forEach.call(qd.querySelectorAll('button'), function (b) {
      b.onclick = function () {
        if (done) return; done = true; var k = +b.dataset.k;
        if (k === q.bonne) { b.className = 'ok'; score++; } else { b.className = 'ko'; qd.querySelector('button[data-k="' + q.bonne + '"]').className = 'ok'; }
        qd.querySelector('.ex').textContent = (k === q.bonne ? '✔ Bonne réponse. ' : '✘ La bonne réponse est ' + 'ABCD'[q.bonne] + '. ') + (q.explication || ''); sc();
      };
    });
  });
  $q('#cn48rx').onclick = function () { o.remove(); };
  var pr = function () { printDoc('Révision de la semaine', revBody(r)); };
  $q('#cn48rp').onclick = pr; $q('#cn48pr').onclick = pr; $q('#cn48dl').onclick = function () { download(r); };
}
var generating = false;
async function generate() {
  if (generating) return; generating = true;
  var btn = $q('#cn48gen'); if (btn) { btn.disabled = true; btn.textContent = 'Préparation en cours…'; }
  try {
    var now = new Date(), ws = windowStart(now), ms = await gather(ws);
    if (!ms.length) { say('Aucune activité récente dans vos cahiers : prenez quelques notes cette semaine, puis revenez.'); return; }
    var j = await cnxCall('cn-revision', { matieres: ms });
    if (!j || j.error) { var m = j && j.error ? j.error : 'erreur'; say(window.cnxErr ? window.cnxErr(m) : 'Échec : ' + m); return; }
    var r = { key: ymd(now), ws: ws, gen: now.getTime(), matieres: j.matieres || [] };
    await saveRev(r); markDone(lastSlot(now));
    if (typeof j.restant === 'number') say('Révision prête ✓ · il vous reste ' + j.restant + ' utilisation(s) de l’IA aujourd’hui.');
    var m0 = $q('#cn48rm'); if (m0) m0.remove();
    viewRev(r);
  } catch (e) { say(window.cnxErr ? window.cnxErr(String(e && e.message || e)) : 'Échec de la révision.'); }
  finally { generating = false; var b2 = $q('#cn48gen'); if (b2) { b2.disabled = false; b2.textContent = '✨ Générer la révision de cette semaine'; } }
}
function cfgDlg() {
  var c = cfg(), o = document.createElement('div'); o.className = 'cn48m'; o.style.zIndex = 300;
  o.innerHTML = '<div class="cn48c"><h2>⚙️ Réglages de la révision</h2>' +
    '<label style="display:flex;gap:10px;align-items:center;padding:8px 0;font-size:16px"><input type="checkbox" id="cn48c1" ' + (c.on ? 'checked' : '') + ' style="width:22px;height:22px"> Me rappeler chaque semaine</label>' +
    '<label class="hint">Jour de présentation<select class="cn48i" id="cn48c2">' + DAYS.map(function (d, i) { return '<option value="' + i + '"' + (i === c.day ? ' selected' : '') + '>' + d + '</option>'; }).join('') + '</select></label>' +
    '<label class="hint" style="display:block;margin-top:8px">Heure de présentation<input class="cn48i" type="time" id="cn48c3" value="' + E(c.at) + '"></label>' +
    '<label class="hint" style="display:block;margin-top:8px">Heure du rappel<input class="cn48i" type="time" id="cn48c4" value="' + E(c.re) + '"></label>' +
    '<button class="cn48b p" id="cn48cs">Enregistrer</button><button class="cn48b" id="cn48cx">Fermer</button></div>';
  document.body.appendChild(o);
  $q('#cn48cx', o).onclick = function () { o.remove(); };
  $q('#cn48cs', o).onclick = function () { ls.s(CFG, JSON.stringify({ on: $q('#cn48c1').checked, day: +$q('#cn48c2').value, at: $q('#cn48c3').value || '16:00', re: $q('#cn48c4').value || '20:00' })); o.remove(); say('Réglages enregistrés ✓'); };
}
function revHome() {
  var o = $q('#cn48rm'); if (o) o.remove();
  o = document.createElement('div'); o.id = 'cn48rm'; o.className = 'cn48o'; o.style.zIndex = 280;
  var c = cfg(), ix = ridx();
  o.innerHTML = '<div class="cn48h2"><button id="cn48mx" style="font-size:22px;background:transparent;border:0;color:inherit">‹</button><h1>📚 Révision de la semaine</h1><button class="cn48pb" id="cn48cg">⚙️</button></div>' +
    '<div style="padding:14px"><p style="line-height:1.55;margin:0 0 6px">Votre IA rassemble les <b>notes, notes complémentaires et audios transcrits</b> de la semaine, <b>matière par matière</b> (uniquement celles où vous avez travaillé), puis prépare un résumé à assimiler et un quiz d’autoévaluation.</p>' +
    '<p class="hint" style="margin:0 0 6px">Présentée chaque ' + E(DAYS[c.day]) + ' à ' + E(c.at) + (c.on ? ', rappel à ' + E(c.re) : ' (rappels désactivés)') + '. Compte pour 1 utilisation de l’IA sur 10 par jour. Le résultat reste sur ce téléphone.</p>' +
    '<button class="cn48b p" id="cn48gen">✨ Générer la révision de cette semaine</button>' +
    '<h3 style="margin:18px 0 4px">Mes révisions enregistrées</h3><div id="cn48lst">' + (ix.length ? ix.map(function (x) { return '<button class="cn48b" data-k="' + E(x.key) + '">📘 Semaine du ' + E(fdate(x.ws)) + ' · ' + x.n + ' matière(s)</button>'; }).join('') : '<p class="hint">Aucune pour le moment.</p>') + '</div></div>';
  document.body.appendChild(o);
  $q('#cn48mx').onclick = function () { o.remove(); }; $q('#cn48cg').onclick = cfgDlg; $q('#cn48gen').onclick = generate;
  Array.prototype.forEach.call(o.querySelectorAll('#cn48lst button'), function (b) { b.onclick = async function () { var r = await loadRev(b.dataset.k); if (r) viewRev(r); else say('Cette révision n’est plus disponible sur ce téléphone.'); }; });
}
window.cn48Rev = revHome;

/* rappels : ajout aux notifications planifiées par le Carnet */
function hookPush() {
  try {
    if (!window.CC || typeof CC.pushItems !== 'function') return false;
    if (CC.pushItems.__cn48) return true;
    var p0 = CC.pushItems;
    CC.pushItems = function () {
      var out = p0.apply(this, arguments);
      try {
        var c = cfg(); if (!c.on || !D.s || !D.ok) return out;
        var now = Date.now(), dn = doneSet();
        for (var w = 0; w < 4; w++) {
          var s = slotAt(new Date(now), tm(c.at), c.day); s.setDate(s.getDate() + w * 7); if (s.getTime() < now - 6 * 3600000) s.setDate(s.getDate() + 7);
          var k = ymd(s), r = slotAt(new Date(s), tm(c.re), s.getDay()); r.setFullYear(s.getFullYear(), s.getMonth(), s.getDate()); r.setHours(tm(c.re)[0], tm(c.re)[1], 0, 0);
          if (s.getTime() > now && !dn[k]) out.push({ id: 'rev48-' + k + '-a', t: '📚 Révision de la semaine', b: 'Votre résumé et votre quiz de la semaine sont prêts à être préparés.', at: s.getTime() });
          if (r.getTime() > now && !dn[k]) out.push({ id: 'rev48-' + k + '-b', t: '⏰ Révision de la semaine', b: 'Pas encore faite ? Une dizaine de minutes suffisent.', at: r.getTime() });
        }
        out.sort(function (a, b) { return a.at - b.at; });
      } catch (e) {}
      return out;
    };
    CC.pushItems.__cn48 = 1; return true;
  } catch (e) { return false; }
}
var hp = 0; (function tryHook() { if (!hookPush() && hp++ < 40) setTimeout(tryHook, 1500); })();

/* accueil : bouton discret, mis en avant le jour de la révision */
var asked = false;
function homeBtn() {
  try {
    if (!D.s || !D.ok) return;
    var sb = $q('.sb'); if (!sb || $q('.cn48ban') || !$q('.top')) return;
    var now = new Date(), c = cfg(), sl = lastSlot(now), due = c.on && !doneSet()[ymd(sl)] && (now - sl) < 6 * 864e5 && (now - sl) >= 0;
    var b = document.createElement('button'); b.className = 'cn48ban' + (due ? ' hot' : ''); b.type = 'button';
    b.innerHTML = due ? '📚 <b>Votre révision de la semaine est prête à être préparée</b> · toucher' : '📚 Révision de la semaine';
    b.onclick = revHome; sb.insertBefore(b, sb.firstChild);
    if (due && !asked) { asked = true; setTimeout(function () { say('📚 C’est l’heure de votre révision de la semaine.'); }, 1200); }
  } catch (e) {}
}
var h0 = window.home;
if (typeof h0 === 'function') window.home = function () { var r = h0.apply(this, arguments); try { setTimeout(homeBtn, 50); } catch (e) {} return r; };
var m0 = window.menu;
if (typeof m0 === 'function') window.menu = function () {
  var r = m0.apply(this, arguments);
  try {
    var f = $q('.f');
    if (f && D.s && !f.querySelector('[data-cn48]')) {
      var hr = f.querySelector('hr');
      [['🎓 Faculté et niveau', function () { profil(false); }], ['📚 Révision de la semaine', revHome]].forEach(function (x) {
        var b = document.createElement('button'); b.setAttribute('data-cn48', '1'); b.textContent = x[0]; b.onclick = x[1]; f.insertBefore(b, hr || null);
      });
    }
  } catch (e) {}
  return r;
};

/* ---------- Après la vérification d'accès : profil obligatoire ---------- */
var g0 = window.v6gate;
if (typeof g0 === 'function') window.v6gate = async function () { var r = await g0.apply(this, arguments); try { setTimeout(profGate, 5000); } catch (e) {} return r; };
setInterval(function () { try { if (D.s && D.ok && !(getProf() && rdcFlag())) profGate(); } catch (e) {} }, 30000);
document.addEventListener('visibilitychange', function () { if (!document.hidden) setTimeout(profGate, 1500); });
addEventListener('online', function () { setTimeout(profGate, 1500); });
setTimeout(geoStart, 800);
setTimeout(profGate, 7000);

/* ---------- Guide discret : pas de voile, juste un halo qui pulse et une bulle qui s'efface ---------- */
window.v6tour = function (key, steps, force) {
  try {
    D.tour = D.tour || {};
    if (!force && D.tour[key]) return;
    if (!D.s || !D.ok || $q('#sp') || $q('#v6t') || $q('#ak') || $q('#cn48p') || $q('#cn48b')) return;
    var list = (steps || []).filter(function (s) { return !s.sel || document.querySelector(s.sel); }).slice(0, 3);
    if (!list.length) return;
    D.tour[key] = 1; raw();
    var old = $q('.cn48tip'); if (old) old.remove();
    var els = [];
    list.forEach(function (s) {
      var el = s.sel && document.querySelector(s.sel); if (!el) return;
      el.classList.add('cn48-pulse'); els.push(el);
      var off = function () { el.classList.remove('cn48-pulse'); };
      el.addEventListener('click', off, { once: true }); setTimeout(off, 20000);
    });
    var b = document.createElement('div'); b.className = 'cn48tip';
    b.innerHTML = '<div style="opacity:.7;font-size:12.5px">💡 Astuce</div>' + list.map(function (s) { return '<div>' + E(s.t) + '</div>'; }).join('');
    var end = function () { b.remove(); };
    b.onclick = end; document.body.appendChild(b); setTimeout(end, force ? 16000 : 9000);
  } catch (e) {}
};
})();
