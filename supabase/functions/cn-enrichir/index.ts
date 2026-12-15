// Edge Function « cn-enrichir » : « Compléter mes notes » (en place, dans le contexte) et « Leçon complète » (couvre tous les points).
// Fichier autonome (aucun import local) : il peut être collé tel quel dans l'éditeur du tableau de bord Supabase.
// POST { mode: "notes"|"lecon", cours?, chap?, sujet?, wiki?, blocks: [{i, t}] }   (jeton de l'utilisateur dans Authorization)
//  - notes → { blocks: [{ i, t }], restant }   t = texte du bloc ; le texte ajouté est entouré de ⟦ et ⟧, l'original reste intact.
//  - lecon → { html, points, restant }
// Les clés Mistral sont dans les secrets (MISTRAL_API_KEY, _2 … _10). Jamais dans l'application.
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
const admin = () =>
  createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

async function getUser(req: Request) {
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error } = await admin().auth.getUser(token);
  return error || !data.user ? null : data.user;
}

/* ---------- IA : Mistral (rotation de clés), puis secours Groq -> Google -> Cloudflare (mêmes secrets que « cn-ia ») ---------- */
const env = (n: string) => (Deno.env.get(n) || "").trim();
function keyList(prefix: string, extra: string[] = []): string[] {
  const out: string[] = [];
  const add = (v: string) => { const k = v.trim(); if (k && !out.includes(k)) out.push(k); };
  add(env(prefix));
  for (let i = 2; i <= 10; i++) add(env(`${prefix}_${i}`));
  extra.forEach((n) => env(n).split(",").forEach(add));
  return out;
}
const cool = new Map<string, number>();
let lastProv = "", lastRaw = "";
type Opt = { json?: boolean; max?: number; temp?: number };

async function post(url: string, headers: Record<string, string>, body: unknown): Promise<Response> {
  return await fetch(url, { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(58000) });
}
async function mistral(system: string, user: string, o: Opt = {}): Promise<string> {
  const sys = o.json ? system + "\nRéponds uniquement par un objet JSON valide, sans texte autour." : system;
  const temperature = o.temp ?? 0.3, max = o.max ?? 6000;
  const oai = (url: string, model: string, json: boolean) => async (key: string) => {
    const body: Record<string, unknown> = { model, temperature, max_tokens: max, messages: [{ role: "system", content: sys }, { role: "user", content: user }] };
    if (json) body.response_format = { type: "json_object" };
    const r = await post(url, { Authorization: `Bearer ${key}` }, body);
    if (!r.ok) throw Object.assign(new Error(`http_${r.status}`), { status: r.status });
    const j = await r.json(); const c = j.choices?.[0]?.message?.content;
    return Array.isArray(c) ? c.map((x: any) => (typeof x === "string" ? x : String(x?.text ?? ""))).join("") : String(c ?? "");
  };
  const google = (model: string) => async (key: string) => {
    const r = await post(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {}, {
      systemInstruction: { parts: [{ text: sys }] }, contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig: { temperature, maxOutputTokens: max, thinkingConfig: { thinkingBudget: 0 }, ...(o.json ? { responseMimeType: "application/json" } : {}) },
    });
    if (!r.ok) throw Object.assign(new Error(`http_${r.status}`), { status: r.status });
    const j = await r.json();
    return (j.candidates?.[0]?.content?.parts || []).map((p: any) => String(p?.text ?? "")).join("");
  };
  const cf = (acc: string, model: string) => async (key: string) => {
    const r = await post(`https://api.cloudflare.com/client/v4/accounts/${acc}/ai/run/${model}`, { Authorization: `Bearer ${key}` },
      { messages: [{ role: "system", content: sys }, { role: "user", content: user }], max_tokens: Math.min(max, 4000), temperature });
    if (!r.ok) throw Object.assign(new Error(`http_${r.status}`), { status: r.status });
    const j = await r.json();
    const rr = j.result?.response;
    return typeof rr === "string" ? rr : rr == null ? "" : JSON.stringify(rr);
  };
  const tries: { id: string; run: () => Promise<string> }[] = [];
  const size = sys.length + user.length;      // les petits fournisseurs refusent (413) les très longs textes : on ne les sollicite pas pour rien
  const mm = env("MISTRAL_MODEL") || "mistral-small-latest";
  keyList("MISTRAL_API_KEY", ["MISTRAL_API_KEYS"]).forEach((k) => tries.push({ id: "m:" + k, run: () => oai("https://api.mistral.ai/v1/chat/completions", mm, !!o.json)(k) }));
  if (size < 24000) keyList("GROQ_API_KEY").forEach((k) => tries.push({ id: "g:" + k, run: () => oai("https://api.groq.com/openai/v1/chat/completions", env("GROQ_MODEL") || "llama-3.3-70b-versatile", !!o.json)(k) }));
  const gm = [env("GOOGLE_MODEL") || "gemini-2.5-flash", "gemini-2.5-flash-lite"].filter((x, i, arr) => arr.indexOf(x) === i);
  keyList("GOOGLE_API_KEY").forEach((k) => gm.forEach((m, n) => tries.push({ id: "o" + n + ":" + k, run: () => google(m)(k) })));
  const acc = env("CLOUDFLARE_ACCOUNT_ID");
  if (acc && size < 45000) keyList("CLOUDFLARE_API_TOKEN").forEach((k) => tries.push({ id: "c:" + k, run: () => cf(acc, env("CLOUDFLARE_MODEL") || "@cf/meta/llama-3.3-70b-instruct-fp8-fast")(k) }));
  if (!tries.length) throw new Error("no_key");
  const now = Date.now();
  const ordered = [...tries.filter((t) => (cool.get(t.id) || 0) <= now), ...tries.filter((t) => (cool.get(t.id) || 0) > now)];
  const errs: string[] = [];
  const nameOf = (id: string) => (id[0] === "m" ? "mistral" : id[0] === "g" ? "groq" : id[0] === "o" ? "google" : "cloudflare");
  for (const t of ordered) {
    try {
      const txt = await t.run();
      if (txt && txt.trim()) { lastProv = nameOf(t.id); lastRaw = txt.slice(0, 90).replace(/\s+/g, " "); return txt; }
      errs.push(nameOf(t.id) + "_vide");
    } catch (e) {
      const st = (e as { status?: number }).status;
      errs.push(`${nameOf(t.id)}_${st ?? "reseau"}`);
      cool.set(t.id, Date.now() + (st === 429 ? 60_000 : st === 402 || st === 401 || st === 403 ? 600_000 : 15_000));
    }
  }
  throw new Error([...new Set(errs)].join(",") || "ia_indisponible");
}
function parseJson(t: string) {
  const s = t.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
  const fixCtl = (x: string) => x.replace(/"((?:[^"\\]|\\.)*)"/gs, (_m, g) => '"' + g.replace(/\n/g, "\\n").replace(/\r/g, "").replace(/\t/g, "\\t") + '"');
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  const cands = [s, a >= 0 && b > a ? s.slice(a, b + 1) : ""].filter(Boolean);
  for (const c of cands) {
    try { return JSON.parse(c); } catch { /* suite */ }
    try { return JSON.parse(fixCtl(c)); } catch { /* suite */ }
  }
  throw new Error(`json_invalide|${lastProv}|${lastRaw}`);
}
// Récupère les blocs {"i":N,"t":"..."} même si le JSON est tronqué ou mal formé.
function salvageBlocks(raw: string): { i: number; t: string }[] {
  const out: { i: number; t: string }[] = [];
  const re = /"i"\s*:\s*"?(\d+)"?\s*,\s*"t"\s*:\s*"((?:[^"\\]|\\.)*)"/gs;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    let t = m[2];
    try { t = JSON.parse('"' + m[2].replace(/\n/g, "\\n").replace(/\r/g, "").replace(/\t/g, "\\t") + '"'); } catch { /* brut */ }
    out.push({ i: Number(m[1]), t });
  }
  return out;
}

const MAX_PAR_JOUR = 10;   // plafond commun à toutes les fonctions IA (compté en base, reset à 5h30 heure de Kinshasa)
const S = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);

async function profil(uid: string) {
  const db = admin();
  const { data } = await db.from("cn_profils").select("statut,est_admin").eq("user_id", uid).maybeSingle();
  const { data: e } = await db.from("cn_profil_etude").select("faculte,niveau,rdc_ok").eq("user_id", uid).maybeSingle();
  return {
    admin: data?.est_admin === true, valide: data?.statut === "valide",
    faculte: String(e?.faculte || "").slice(0, 90), niveau: String(e?.niveau || "").slice(0, 10), rdc: e?.rdc_ok === true,
  };
}
async function quota(uid: string, delta: number): Promise<number> {
  const { data, error } = await admin().rpc("cn_carnet_quota", { p_user: uid, p_key: "enrichir", p_delta: delta, p_max: MAX_PAR_JOUR });
  if (error) return 999; // compteur indisponible : on ne bloque pas l'étudiant
  return typeof data === "number" ? data : 999;
}

const CTX = (b: any) =>
  `Cours : ${S(b.cours, 120) || "—"}\nChapitre : ${S(b.chap, 160) || "—"}\nSujet : ${S(b.sujet, 200) || "—"}` +
  `\nPays : République démocratique du Congo (système LMD ; adapte lois, institutions, programmes, exemples et vocabulaire à la RDC, sans les mélanger avec ceux d'un autre pays)` +
  (S(b.faculte, 90) ? `\nFaculté de l'étudiant : ${S(b.faculte, 90)}` : "") +
  (S(b.niveau, 10) ? `\nNiveau d'études (LMD) : ${S(b.niveau, 10)} : adapte la profondeur, le vocabulaire technique et les exemples à ce niveau et à cette faculté` : "");
const WIKI = (b: any) => (S(b.wiki, 4500) ? `\nEXTRAITS DE RÉFÉRENCE (Wikipédia, pour vérifier les faits) :\n${S(b.wiki, 4500)}\n` : "");

/* ================= COMPLÉTER LES NOTES ================= */
// 1) diagnostic de chaque bloc (code, pas IA) ; 2) lecture globale de la page : thème + seuls ajouts essentiels ;
// 3) rédaction ciblée par lots ; 4) garde-fous : le texte d'origine ne peut jamais être modifié.
const FUNC = /^(de|du|des|d|la|le|les|l|un|une|et|ou|que|qu|qui|quoi|dont|à|au|aux|en|dans|par|pour|sur|sous|avec|sans|est|sont|a|ont|se|ne|ce|cette|ces|son|sa|ses|leur|leurs|comme|mais|donc|car|si|lorsque|quand|ainsi|alors|selon|entre|vers|chez|plus|très|tout|tous|toute|toutes|être|avoir|peut|doit|doivent|peuvent)$/i;
function kindOf(raw: string): string {
  const titre = /^\(titre\)\s*/i.test(raw);
  const t = raw.replace(/^\(titre\)\s*/i, "").trim();
  if (titre) return "TITRE";
  if (/\.{3}|…|\?\?\?/.test(t)) return "TROU";
  if (t.length < 130 && !/[.!?:;»)]$/.test(t) && /^(\d+|[IVXLC]+|[A-Za-z])\s*[.)°-]\s+\S/.test(t)) return "TITRE";
  if (t.length < 120 && !/[.!?]$/.test(t) && /^(chapitre|section|titre|partie|paragraphe|introduction|conclusion|sous-titre)\b/i.test(t)) return "TITRE";
  const last = (/([\p{L}]+)['’]?\s*$/u.exec(t) || [])[1] || "";
  if (/[,;]$/.test(t) || /['’]$/.test(t) || (/\p{L}$/u.test(t) && FUNC.test(last))) return "COUPEE";
  if (!/[.!?:»)”"]$/.test(t)) return "SANS_POINT";
  return "COMPLET";
}

// Reconstruit t à partir de l'original : tolère un marqueur « ... » retiré ou déplacé par l'IA ; renvoie null si l'original est altéré.
function realign(orig: string, t: string): string | null {
  const parts = t.split(/(⟦[\s\S]*?⟧)/);
  const isE = (c: string) => c === "." || c === "…";
  let i = 0, lastEnd = 0, prevE = false;
  const ins: { at: number; txt: string }[] = [];
  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith("⟦") && part.endsWith("⟧")) {
      const txt = part.slice(1, -1).trim();
      if (!txt) continue;
      let j = i; while (j < orig.length && /\s/.test(orig[j])) j++;
      if (j < orig.length && isE(orig[j])) { while (j < orig.length && isE(orig[j])) j++; i = j; lastEnd = j; prevE = true; }   // ajout placé juste après le marqueur
      ins.push({ at: lastEnd, txt });
      continue;
    }
    for (const c of part) {
      if (/\s/.test(c)) continue;
      while (i < orig.length && /\s/.test(orig[i])) i++;
      if (isE(c) && prevE && orig[i] !== c) continue;               // marqueur déjà passé
      if (i < orig.length && isE(orig[i]) && !isE(c)) { while (i < orig.length && (isE(orig[i]) || /\s/.test(orig[i]))) i++; }   // marqueur retiré par l'IA
      if (orig[i] !== c) return null;
      i++; lastEnd = i; prevE = isE(c);
    }
  }
  if (/[^\s.…]/.test(orig.slice(i))) return null;
  let out = "", pos = 0;
  for (const x of ins) { out += orig.slice(pos, x.at) + "⟦" + x.txt + "⟧"; pos = x.at; }
  return out + orig.slice(pos);
}

// Repère chaque marqueur « ... » / « … » / « ??? » d'un bloc, avec le texte juste avant et juste après.
type Gap = { end: number; before: string; after: string };
function gapsOf(t: string): Gap[] {
  const out: Gap[] = [], re = /\.{3,}|…|\?\?\?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(t))) {
    const end = m.index + m[0].length;
    out.push({ end, before: t.slice(Math.max(0, m.index - 80), m.index).trim(), after: t.slice(end, end + 80).trim() });
  }
  return out;
}

const BRIEF_SYS = `Tu es un professeur expérimenté qui relit la page de notes d'un étudiant AVANT de la compléter. Tu comprends d'abord ce que la page enseigne, puis tu repères ce qu'un bon cours de CETTE matière ne devrait pas manquer ici, et où l'insérer.
Réponds par UN objet JSON : {"theme":"matière et sujet précis","idee":"ce que raconte cette page, en 1 ou 2 phrases","ajouts":[{"apres":numéro d'un bloc,"mode":"phrase" ou "paragraphe","idee":"ce qu'il faut apporter : notion, définition, base légale, mécanisme, condition, distinction, exemple, exception, conséquence… en une phrase","raison":"pourquoi c'est essentiel à cet endroit"}]}
Deux modes : « phrase » = une ou deux phrases qui prolongent le bloc dans le même paragraphe (expliquer un terme, justifier une affirmation sèche, préciser une idée) ; « paragraphe » = un nouveau paragraphe de développement (définition complète, mécanisme, cadre juridique, exemple détaillé, comparaison). Mélange les deux selon ce que chaque endroit exige.
Règles : éléments essentiels, précis et vraiment utiles à la compréhension ou à l'examen, adaptés à la nature de ces notes (droit, médecine, maths, histoire… n'attendent pas le même enrichissement). Vise un ajout pour trois ou quatre blocs de contenu, quatorze au maximum ; moins seulement si la page est très courte. Jamais sur un titre, jamais pour répéter ce qui est déjà écrit. « apres » est le bloc de contenu après lequel l'ajout s'insère le plus naturellement. Ne propose rien dont tu n'es pas sûr (pas de date, d'article ou de chiffre incertain).`;

const NOTES_SYS = `Tu es un enseignant sage et très intelligent qui aide un étudiant dont les notes, prises à la dictée ou à la volée, sont inachevées. Tu complètes comme le ferait un excellent camarade qui connaît parfaitement le cours : avec justesse et utilité pédagogique, en adaptant ta façon de faire à ce que chaque bloc exige réellement. Tes compléments doivent être substantiels, jamais squelettiques.
Tu reçois : le contexte (cours, chapitre, sujet, faculté, niveau LMD), ta compréhension d'ensemble de la page, la page entière (blocs numérotés et étiquetés), puis les BLOCS À TRAITER avec la consigne propre à leur étiquette.
CONSIGNES PAR ÉTIQUETTE
- COUPEE : phrase manifestement coupée. Écris la suite la plus probable, ⟦…⟧ collée juste après le dernier mot, en t'appuyant sur le bloc qui précède, celui qui suit, le sujet et le cours, pour retrouver l'idée que l'étudiant voulait écrire. Termine la phrase proprement, puis développe l'idée avec deux ou trois phrases de plus (explication, précision, conséquence, exemple) : le résultat fait au moins trois phrases complètes et utiles.
- SANS_POINT : le bloc n'a pas de point final. Juge d'abord : si la phrase est en réalité complète, ne la « complète » pas, mais tu peux la prolonger si un AJOUT PRÉVU le demande. Si elle est inachevée, traite-la comme COUPEE.
- TROU : le bloc contient un ou plusieurs marqueurs « ... », « … » ou « ??? » : de la dictée perdue. Chaque marqueur est listé sous « TROUS À COMBLER » avec ce qui le précède et ce qui le suit. Pour chacun, écris dans le champ "gaps" (un texte par trou, dans l'ordre) UNIQUEMENT le texte manquant, qui sera inséré exactement à la place du marqueur. Il doit se raccorder grammaticalement et logiquement à la fin de ce qui précède ET au début de ce qui suit, comme si l'étudiant n'avait rien perdu : reconstitue le mot, le groupe de mots ou les phrases (de quelques mots à quatre phrases) qui rendent l'ensemble cohérent ; CHAQUE trou reçoit un texte, jamais un texte vide : un marqueur en début de bloc appelle ce qui introduit l'idée, un marqueur en fin de bloc appelle la suite de l'idée sur deux à quatre phrases, un marqueur au milieu appelle le raccord, d'après les blocs du dessus et du dessous, le sujet et le cours. Si ce qui suit commence par une majuscule, ton texte finit par un point. Ne répète ni ce qui précède ni ce qui suit. Pour un bloc TROU, ne renvoie pas "t".
- Un bloc COMPLET ou SANS_POINT portant un AJOUT PRÉVU de mode « phrase » : ajoute à sa fin, entre ⟦ ⟧, deux ou trois phrases qui développent l'idée demandée.
- Les blocs non listés (titres, sous-titres, phrases terminées sans ajout prévu) ne sont JAMAIS modifiés ni continués. Un texte en gras est presque toujours un titre ou un point : sois prudent, ne le complète jamais.
RÈGLES
1. Le texte d'origine reste intact mot pour mot (ponctuation et fautes comprises). Tu n'ajoutes que dans ⟦ ⟧ ; hors de ⟦ ⟧, rien ne change, et les marqueurs « ... » restent en place.
2. Les compléments reprennent la voix, le temps, le vocabulaire et le niveau de l'étudiant. Pas de « selon… », pas de Markdown, pas de balises, pas de parenthèses explicatives du type « (Comprendre que… ) » : écris le contenu lui-même, comme un cours.
3. ENRICHISSEMENT PAR PARAGRAPHE (champ "after") : seulement pour un bloc portant un AJOUT PRÉVU de mode « paragraphe ». Écris 1 paragraphe (2 au plus) de 4 à 6 phrases (environ 90 à 160 mots) qui apportent précisément l'élément essentiel indiqué : définition exacte, fondement, mécanisme, condition, distinction, exemple concret, selon ce que la matière exige. Il doit enseigner du nouveau, s'insérer naturellement après le bloc, ne rien répéter, ne rien contredire. N'ajoute un sous-point que si une énumération est nécessaire : commence alors le paragraphe par « – ». Jamais de titre.
4. Exactitude avant tout : tiens compte de la RDC, de la faculté, du niveau et du cours. Ne donne aucune date, aucun numéro d'article, chiffre ou nom propre dont tu n'es pas sûr : reste général ou n'ajoute rien. Ne tire pas de conclusion générale si le contexte ne la soutient pas.
5. Un bloc qui n'a rien à gagner n'est pas renvoyé.
Réponds par UN objet JSON : {"blocks":[{"i":numéro,"t":"texte COMPLET du bloc avec les compléments entre ⟦ ⟧ (omets t s'il n'y a rien à ajouter dans le bloc ; pour un bloc TROU, omets t)","gaps":["texte du trou 1","texte du trou 2"] (seulement pour un bloc TROU),"after":["paragraphe d'enrichissement"] (omets after s'il n'y a pas d'AJOUT PRÉVU de mode paragraphe)}]}`;

const GAP_SYS = `Tu es un enseignant sage et très intelligent. Un étudiant a pris ses notes à la dictée et un bloc contient des marqueurs « ... » : de la dictée perdue. On te donne la page entière (contexte), le bloc, et la liste des trous à combler avec ce qui précède et ce qui suit chacun.
Pour CHAQUE trou listé, écris le texte manquant qui sera inséré exactement à la place du marqueur. Aucun trou ne reste vide. Le texte se raccorde grammaticalement et logiquement à la fin de ce qui précède ET au début de ce qui suit : un trou en début de bloc appelle ce qui introduit l'idée ; un trou en fin de bloc appelle la suite de l'idée, sur deux à quatre phrases utiles ; un trou au milieu appelle le raccord. Si ce qui suit commence par une majuscule, ton texte finit par un point. Appuie-toi sur les blocs du dessus et du dessous, le sujet, le cours et le pays d'étude. Reprends la voix et le niveau de l'étudiant, sans « selon… », sans Markdown, sans parenthèse explicative. N'invente ni date, ni numéro d'article, ni chiffre dont tu n'es pas sûr.
Réponds par UN objet JSON : {"gaps":["texte du premier trou listé","texte du deuxième trou listé"]}`;

type NB = { i: number; t: string; k: string };
type Ajout = { mode: "phrase" | "paragraphe"; idee: string };
async function notes(b: any) {
  const all: NB[] = (Array.isArray(b.blocks) ? b.blocks : [])
    .map((x: any) => { const raw = S(x.t, 1500); return { i: Number(x.i), t: raw.replace(/^\(titre\)\s*/i, ""), k: kindOf(raw) }; })
    .filter((x: NB) => Number.isFinite(x.i) && x.t).slice(0, 160);
  if (!all.length) throw new Error("notes_vides");
  const page = all.map((x) => `[${x.i}] (${x.k}) ${x.t}`).join("\n").slice(0, 14000);

  // Lecture globale : thème + ajouts essentiels (si elle échoue, on continue sans).
  let theme = "", idee = "";
  const plan: Record<number, Ajout[]> = {};
  try {
    const o = parseJson(await mistral(BRIEF_SYS, `${CTX(b)}${WIKI(b)}\nPAGE :\n${page}`, { json: true, max: 3000, temp: 0.25 }));
    theme = S(o.theme, 160); idee = S(o.idee, 400);
    (Array.isArray(o.ajouts) ? o.ajouts : []).slice(0, 14).forEach((a: any) => {
      const i = Number(a?.apres), kk = all.find((x) => x.i === i)?.k;
      if (!Number.isFinite(i) || !kk || kk === "TITRE" || !S(a.idee, 300)) return;
      const mode = /phrase/i.test(String(a.mode)) ? "phrase" : "paragraphe";
      (plan[i] ||= []).push({ mode, idee: S(a.idee, 300) + (S(a.raison, 200) ? ` (${S(a.raison, 200)})` : "") });
    });
  } catch { /* sans lecture globale */ }
  const wants = (i: number, m: string) => (plan[i] || []).some((x) => x.mode === m);

  const todo = all.filter((x) => x.k === "COUPEE" || x.k === "SANS_POINT" || x.k === "TROU" || plan[x.i]);
  if (!todo.length) return [];
  const batches: NB[][] = [];
  let cur: NB[] = [], n = 0;
  for (const x of todo) {
    if (cur.length >= 8 || n + x.t.length > 2600) { batches.push(cur); cur = []; n = 0; }
    cur.push(x); n += x.t.length;
  }
  if (cur.length) batches.push(cur);
  const kinds = new Map(all.map((x) => [x.i, x] as const));

  const outs = await Promise.all(batches.map(async (bt) => {
    const list = bt.map((x) => `[${x.i}] (${x.k}) ${x.t}` + (x.k === "TROU" ? "\n   TROUS À COMBLER (un texte par trou, dans l'ordre) :" + gapsOf(x.t).map((q, k) => `\n   (${k + 1}) après « ${q.before ? "…" + q.before : "(début du bloc)"} » — avant « ${q.after ? q.after + "…" : "(fin du bloc)"} »`).join("") : "") +
      (plan[x.i] ? "\n" + plan[x.i].map((a) => `   AJOUT PRÉVU (mode ${a.mode}) : ${a.idee}`).join("\n") : "")).join("\n");
    const raw = await mistral(NOTES_SYS,
      `${CTX(b)}${WIKI(b)}${theme || idee ? `\nCOMPRÉHENSION D'ENSEMBLE : ${theme} — ${idee}\n` : ""}\nPAGE ENTIÈRE (pour le contexte) :\n${page}\n\nBLOCS À TRAITER :\n${list}`,
      { json: true, max: 7000, temp: 0.35 });
    let arr: any[] = [];
    try { const o = parseJson(raw); arr = Array.isArray(o.blocks) ? o.blocks : []; } catch { arr = []; }
    if (!arr.length) arr = salvageBlocks(raw);
    if (!arr.length) { if (/"blocks"\s*:\s*\[\s*\]/.test(raw)) return []; throw new Error(`json_invalide|${lastProv}|${raw.slice(0, 90).replace(/\s+/g, " ")}`); }
    const res: { i: number; t: string; after: string[] }[] = [];
    const pend: { i: number; nb: NB; fills: string[]; after: string[] }[] = [];
    for (const x of arr) {
      const i = Number(x?.i), nb = kinds.get(i);
      if (!nb || !bt.some((y) => y.i === i)) continue;
      // Paragraphes d'enrichissement seulement là où la lecture globale en a prévu.
      const after = wants(i, "paragraphe") && Array.isArray(x.after)
        ? x.after.map((v: unknown) => S(v, 2000)).filter((v: string) => v.length > 25).slice(0, 2) : [];
      if (nb.k === "TROU") {      // trous comblés exactement à la place des marqueurs, tous
        const g = gapsOf(nb.t);
        const raw0: unknown[] = Array.isArray(x.gaps) ? x.gaps : x.gaps && typeof x.gaps === "object" ? Object.values(x.gaps) : [];
        pend.push({ i, nb, fills: g.map((_, k) => S(String(raw0[k] ?? "").replace(/[⟦⟧]/g, ""), 1000)), after });
        continue;
      }
      // Garde-fou : phrase complétée seulement si elle est coupée ou prévue au plan, et l'original doit rester intact.
      let t = "";
      const tt = String(x.t ?? "");
      const okKind = nb.k === "COUPEE" || nb.k === "SANS_POINT" || wants(i, "phrase");
      if (okKind && tt.includes("⟦") && tt.includes("⟧")) {
        const r = realign(nb.t, tt);
        const addLen = r ? (r.match(/⟦[\s\S]*?⟧/g) || []).join("").length : 0;
        if (r && addLen <= 1500) t = r;
      }
      if (t || after.length) res.push({ i, t, after });
    }
    await Promise.all(pend.map(async (p) => {
      const g = gapsOf(p.nb.t);
      const miss = p.fills.map((f, k) => (f.length < 3 ? k : -1)).filter((k) => k >= 0);
      if (miss.length) {      // reprise ciblée : aucun trou ne reste vide
        try {
          const o = parseJson(await mistral(GAP_SYS,
            `${CTX(b)}${theme || idee ? `\nCOMPRÉHENSION D'ENSEMBLE : ${theme} — ${idee}\n` : ""}\nPAGE ENTIÈRE (pour le contexte) :\n${page}\n\nBLOC [${p.i}] : ${p.nb.t}\n\nTROUS À COMBLER (un texte par trou, dans l'ordre) :` +
            miss.map((k) => `\n(${k + 1}) après « ${g[k].before ? "…" + g[k].before : "(début du bloc)"} » — avant « ${g[k].after ? g[k].after + "…" : "(fin du bloc)"} »`).join(""),
            { json: true, max: 2500, temp: 0.35 }));
          const a2: unknown[] = Array.isArray(o.gaps) ? o.gaps : o.gaps && typeof o.gaps === "object" ? Object.values(o.gaps) : [];
          miss.forEach((k, n) => { const f = S(String(a2[n] ?? "").replace(/[⟦⟧]/g, ""), 1000); if (f.length >= 3) p.fills[k] = f; });
        } catch { /* on garde ce qui est déjà comblé */ }
      }
      let out = "", pos = 0, added = 0;
      g.forEach((q, k) => {
        out += p.nb.t.slice(pos, q.end); pos = q.end;
        if (p.fills[k] && p.fills[k].length >= 3) { out += "⟦" + p.fills[k] + "⟧"; added++; }
      });
      const t = added ? out + p.nb.t.slice(pos) : "";
      if (t || p.after.length) res.push({ i: p.i, t, after: p.after });
    }));
    return res;
  }).map((p) => p.catch((e) => e)));
  const good = outs.filter((x) => Array.isArray(x)) as { i: number; t: string; after: string[] }[][];
  if (!good.length) throw (outs[0] instanceof Error ? outs[0] : new Error("json_invalide"));
  return good.flat();
}

/* ================= LEÇON COMPLÈTE ================= */
const PLAN_SYS = `Tu es un professeur qui conçoit un MINI-SYLLABUS à partir des notes d'un étudiant (blocs numérotés). Tu dresses le PLAN EXHAUSTIF d'une leçon qui couvrira TOUT ce que contiennent ces notes, dans un ordre pédagogique cohérent.
D'abord, dégage le fil conducteur : la question centrale que traite cette page (en une phrase), en t'aidant du cours, du chapitre et du sujet. Ensuite relève chaque point distinct, sans en oublier un seul : titres, définitions, énumérations (chaque élément compte), exemples, chiffres, noms propres, formules, causes, conséquences, remarques, questions. Regroupe seulement ce qui est vraiment le même point.
Organise les points en 2 à 6 PARTIES logiques (une seule si la page est très courte), avec un titre de partie clair. Ordonne parties et points du plus général au plus particulier, du cadre vers l'application, de la définition vers les conséquences ; tu peux réordonner par rapport aux notes si cela rend la leçon plus compréhensible, mais aucun point ne doit disparaître. Pour chaque point, écris « lien » : une phrase qui dit pourquoi ce point est là, à quoi il se rattache dans le fil conducteur et ce qu'il apporte après le point précédent. Un point qui semble isolé ou hors sujet doit être rattaché à son vrai cadre (sujet, chapitre, cours) ou placé dans la partie où il prend sens ; ne le laisse jamais surgir sans explication.
Réponds par UN objet JSON : {"titre":string,"fil":"la question centrale de la leçon, en une phrase","intro":string (de quoi parle cette leçon, une phrase),"points":[{"id":1,"partie":"titre de la partie","titre":string,"lien":"pourquoi ce point est ici et comment il se rattache au précédent et à l'ensemble","notes":"ce que disent les notes sur ce point, fidèlement, avec les mots de l'étudiant","blocs":[numéros des blocs concernés]}]}`;

const SEC_SYS = `Tu es un excellent professeur d'université qui rédige la leçon complète qu'un étudiant relira pour apprendre. Tu rédiges la partie de la leçon qui correspond aux POINTS donnés.
Pour CHAQUE point, dans l'ordre, écris : <h3 data-p="ID">titre du point</h3> puis un développement naturel, fluide et profond, en paragraphes <p> : explique d'abord clairement l'idée en mots simples, définis chaque terme technique à sa première apparition, explique le pourquoi et le comment (mécanisme, raisonnement, causes, conséquences), donne un exemple concret ou une image parlante, relie ce point au précédent et au suivant. Intègre TOUS les éléments des notes de ce point (chaque élément d'une énumération, chaque chiffre, chaque nom) sans en omettre ni en déformer aucun, et complète ce que les notes laissent inachevé. Une courte liste <ul><li> est permise pour une vraie énumération ; ne remplace jamais l'explication par des puces.
Pour chaque point tu reçois sa PARTIE, sa PLACE dans la leçon, le point précédent, le point suivant et le fil conducteur. Ouvre chaque point par une ou deux phrases de transition qui le relient explicitement à ce qui précède et à l'ensemble : dis pourquoi on en parle ici et situe-le dans le cadre du cours, du chapitre et du fil conducteur ; un point ne doit jamais surgir de nulle part. Quand c'est naturel, annonce brièvement le point suivant en fin de développement. Les points forment un tout : la leçon se lit comme un seul enseignement continu, pas comme des fiches juxtaposées.
Termine chaque point par <p><strong>À retenir :</strong> …</p> (une ou deux phrases).
Style : français clair, ton d'un cours bien enseigné, phrases variées, pas de remplissage, pas de « dans cette section », pas de méta-commentaire. Exactitude d'abord : n'invente aucun fait ; si un détail est incertain, reste général.
Balises autorisées seulement : h3, p, ul, ol, li, strong, em. Pas de Markdown, pas de h1/h2. Formules en texte simple.`;

const INTRO_SYS = `Tu es un professeur. Écris l'introduction et la conclusion d'une leçon dont tu connais le plan. Réponds par UN objet JSON : {"intro":"HTML","conclusion":"HTML"}.
intro : 2 paragraphes <p> qui situent le sujet, son importance, et annoncent le fil conducteur de la leçon et l'enchaînement de ses parties (sans lister mécaniquement les titres).
conclusion : un paragraphe <p> de synthèse qui relie les parties et les points entre eux autour du fil conducteur, puis <h3>Pour réviser</h3> et un <ul> de 4 à 6 questions d'auto-évaluation <li> (sans réponses). Balises autorisées : p, h3, ul, li, strong, em.`;

const cleanHtml = (h: string) => {
  const t = h.replace(/^```(?:html)?\s*/i, "").replace(/```\s*$/, "");
  return t
    .replace(/<(?!\/?(?:h2|h3|p|ul|ol|li|strong|em)\b)[^>]*>/gi, "")
    .replace(/<(\/?)(h2|h3|p|ul|ol|li|strong|em)\b([^>]*)>/gi, (_m, s: string, tag: string, attrs: string) => {
      const dp = /data-p="(\d+)"/.exec(attrs);
      return `<${s}${tag.toLowerCase()}${!s && dp ? ` data-p="${dp[1]}"` : ""}>`;
    });
};

async function lecon(b: any) {
  const all: { i: number; t: string }[] = (Array.isArray(b.blocks) ? b.blocks : [])
    .map((x: any) => ({ i: Number(x.i), t: S(x.t, 2500) })).filter((x: any) => Number.isFinite(x.i) && x.t).slice(0, 220);
  if (!all.length) throw new Error("notes_vides");
  const src = all.map((x) => `[${x.i}] ${x.t}`).join("\n").slice(0, 30000);
  const plan = parseJson(await mistral(PLAN_SYS, `${CTX(b)}\n\nNOTES :\n${src}`, { json: true, max: 7000, temp: 0.1 }));
  const pts: { id: number; titre: string; notes: string; partie: string; lien: string }[] = (Array.isArray(plan.points) ? plan.points : [])
    .map((p: any, k: number) => ({ id: k + 1, titre: S(p.titre, 160), notes: S(p.notes, 2500), partie: S(p.partie, 120), lien: S(p.lien, 400) })).filter((p: any) => p.titre).slice(0, 40);
  if (!pts.length) throw new Error("plan_vide");
  const fil = S(plan.fil, 400);
  const parts: string[] = [];
  pts.forEach((p) => { if (p.partie && !parts.includes(p.partie)) parts.push(p.partie); });
  let lastPart = "";
  const outline = pts.map((p) => { const head = p.partie && p.partie !== lastPart ? `${lastPart ? "\n" : ""}PARTIE : ${p.partie}\n` : ""; lastPart = p.partie || lastPart; return `${head}${p.id}. ${p.titre}`; }).join("\n");
  const groups: typeof pts[] = [];
  for (let k = 0; k < pts.length; k += 3) groups.push(pts.slice(k, k + 3));
  const write = async (g: typeof pts) => {
    const raw = await mistral(SEC_SYS,
      `${CTX(b)}${WIKI(b)}${fil ? `\nFIL CONDUCTEUR DE LA LEÇON : ${fil}\n` : ""}\nPLAN GÉNÉRAL DE LA LEÇON (pour situer les points) :\n${outline}\n\nPOINTS À RÉDIGER :\n` +
      g.map((p) => `--- Point ${p.id} : ${p.titre}\nPartie : ${p.partie || "—"}\nPlace dans la leçon : ${p.lien || "—"}\nPoint précédent : ${pts[p.id - 2]?.titre || "(aucun : c'est le premier point)"}\nPoint suivant : ${pts[p.id]?.titre || "(aucun : c'est le dernier point)"}\nNotes de l'étudiant : ${p.notes}`).join("\n\n"),
      { max: 7000, temp: 0.4 });
    return cleanHtml(raw);
  };
  const secs: string[] = new Array(groups.length).fill("");
  let idx = 0;
  await Promise.all(Array.from({ length: Math.min(5, groups.length) }, async () => {
    while (idx < groups.length) { const k = idx++; secs[k] = await write(groups[k]); }
  }));
  // Contrôle de couverture : tout point absent est rédigé à part.
  for (let k = 0; k < groups.length; k++) {
    const miss = groups[k].filter((p) => !new RegExp(`data-p="${p.id}"`).test(secs[k]));
    if (miss.length) secs[k] += await write(miss);
  }
  let intro = "", conclusion = "";
  try {
    const o = parseJson(await mistral(INTRO_SYS, `${CTX(b)}\nTitre : ${S(plan.titre, 160)}${fil ? `\nFil conducteur : ${fil}` : ""}\nPLAN :\n${outline}`, { json: true, max: 1800, temp: 0.4 }));
    intro = cleanHtml(String(o.intro || "")); conclusion = cleanHtml(String(o.conclusion || ""));
  } catch { /* la leçon reste complète sans intro/conclusion */ }
  let body = secs.join("\n");
  if (parts.length > 1) {      // titres de parties : le mini-syllabus se lit comme un tout structuré
    const seen = new Set<string>();
    for (const p of pts) {
      if (!p.partie || seen.has(p.partie)) continue;
      seen.add(p.partie);
      body = body.replace(new RegExp(`<h3 data-p="${p.id}">`), (m) => `<h2>${p.partie.replace(/[<>&]/g, "")}</h2>${m}`);
    }
  }
  const html = (intro + body + conclusion).replace(/ data-p="\d+"/g, "");
  return { html, titre: S(plan.titre, 160), points: pts.length };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  let reserved = 0, uid = "";
  try {
    const user = await getUser(req);
    if (!user) return json({ error: "non_connecte" }, 401);
    uid = user.id;
    const p = await profil(uid);
    if (!p.admin && !p.valide) return json({ error: "non_valide" }, 403);
    if (!p.admin && !p.rdc) return json({ error: "hors_rdc" }, 403);
    if (!p.admin && (!p.faculte || !p.niveau)) return json({ error: "profil_requis" }, 403);
    const b = await req.json();
    b.faculte = p.faculte; b.niveau = p.niveau;
    const mode = b.mode === "lecon" ? "lecon" : "notes";
    if (!Array.isArray(b.blocks) || !b.blocks.length) return json({ error: "notes_vides" }, 400);
    let restant = 999;
    if (!p.admin) {
      restant = await quota(uid, 1);
      if (restant === -1) return json({ error: "limite", restant: 0, max: MAX_PAR_JOUR }, 429);
      reserved = 1;
    }
    const out = mode === "lecon" ? await lecon(b) : { blocks: await notes(b) };
    return json({ ...out, restant: p.admin ? null : restant, max: MAX_PAR_JOUR });
  } catch (e) {
    if (reserved) { try { await quota(uid, -1); } catch { /* ignore */ } }
    const m = String((e as Error)?.message || e);
    return json({ error: m === "no_key" ? "no_key" : m }, m === "notes_vides" ? 400 : 500);
  }
});
