// Edge Function « cn-demo » v3 : IA des comptes DÉMO (futurs ambassadeurs / managers) avec des clés API SÉPARÉES de celles des abonnés.
// Clés : table cn_demo_cles (service uniquement) + secrets facultatifs DEMO_MISTRAL_API_KEY[_2.._5], DEMO_GROQ_API_KEY[_2.._5], DEMO_GOOGLE_API_KEY[_2.._5].
// Modèles réglables (sans redéploiement du code) : secrets DEMO_MISTRAL_MODELS, DEMO_GROQ_MODELS, DEMO_GOOGLE_MODELS (liste séparée par des virgules).
// Aucune dépendance aux fonctions des abonnés (cn-demande, cn-cartes, cn-tfc, cn-langue, cn-common, cn-llm ne sont pas touchées) : jamais les clés du cahier officiel.
// Fonctions IA du démo : demande (Demande à ton cahier), cartes (révision), tfc (plan / reformuler / exposé), langue (résumé / explication).
// Quota commun : 25 demandes IA par jour et par compte démo.
// POST { action:"statut" } -> { demo, role, expire_le, restant, max, ia_prete }
// POST { action:"demande"|"cartes"|"tfc"|"langue", ...corps habituel de la fonction d'origine } -> même réponse que la fonction d'origine + { restant, max }
import { createClient } from "jsr:@supabase/supabase-js@2";

const MAX_JOUR = 25;
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-device-id, *",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const db = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const env = (n: string) => (Deno.env.get(n) || "").trim();
const S = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);
const arr = (v: unknown, n: number, m: number) => (Array.isArray(v) ? v : []).map((x) => S(x, m)).filter(Boolean).slice(0, n);

class Ver extends Error {
  code: string; status: number;
  constructor(code: string, status = 400) { super(code); this.code = code; this.status = status; }
}

const PROV = [
  { id: "mistral", url: "https://api.mistral.ai/v1/chat/completions", models: ["mistral-small-latest"], base: "DEMO_MISTRAL_API_KEY", menv: "DEMO_MISTRAL_MODELS" },
  { id: "groq", url: "https://api.groq.com/openai/v1/chat/completions", models: ["llama-3.3-70b-versatile"], base: "DEMO_GROQ_API_KEY", menv: "DEMO_GROQ_MODELS" },
  // gemini-2.5-flash n'est plus proposé aux nouveaux comptes : on utilise les modèles « flash-lite » (testés), avec repli.
  { id: "google", url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", models: ["gemini-3.1-flash-lite", "gemini-3.5-flash-lite", "gemini-flash-lite-latest"], base: "DEMO_GOOGLE_API_KEY", menv: "DEMO_GOOGLE_MODELS" },
];
const modelsOf = (p: { models: string[]; menv: string }) => {
  const l = env(p.menv).split(",").map((s) => s.trim()).filter(Boolean);
  return l.length ? l : p.models;
};

async function loadKeys(d: any): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = { mistral: [], groq: [], google: [] };
  try {
    const { data } = await d.from("cn_demo_cles").select("fournisseur,cle").eq("actif", true).order("id");
    for (const r of (data || [])) {
      const k = String(r.cle || "").trim();
      if (k && out[r.fournisseur] && !out[r.fournisseur].includes(k)) out[r.fournisseur].push(k);
    }
  } catch { /* table absente : on utilise les secrets */ }
  for (const p of PROV) {
    for (const k of [env(p.base), ...[2, 3, 4, 5].map((i) => env(`${p.base}_${i}`))]) {
      if (k && !out[p.id].includes(k)) out[p.id].push(k);
    }
  }
  return out;
}

function jsonOk(t: string): boolean {
  const s = t.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
  try { JSON.parse(s); return true; } catch { /* essaie d'extraire l'objet */ }
  const a = s.indexOf("{"), z = s.lastIndexOf("}");
  if (a >= 0 && z > a) { try { JSON.parse(s.slice(a, z + 1)); return true; } catch { /* non */ } }
  return false;
}
const parse = (raw: string) => {
  const t = raw.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
  try { return JSON.parse(t); } catch { const a = t.indexOf("{"), z = t.lastIndexOf("}"); return JSON.parse(t.slice(a, z + 1)); }
};

type Msg = { role: string; content: string };
type Res = { ok: boolean; status: number; text?: string };

async function attempt(p: any, k: string, model: string, degraded: boolean, messages: Msg[], json_: boolean, max: number): Promise<Res> {
  const body: Record<string, unknown> = { model, messages, temperature: 0.2, max_tokens: max };
  if (json_ && !degraded) body.response_format = { type: "json_object" };
  if (p.id === "google" && !degraded && /3\.1-flash-lite/.test(model)) body.reasoning_effort = "none";
  let r: Response;
  try {
    r = await fetch(p.url, { method: "POST", headers: { Authorization: `Bearer ${k}`, "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) });
  } catch (e) {
    console.error("[demo-ia]", p.id, model, "reseau", String((e as any)?.message || e).slice(0, 120));
    return { ok: false, status: 0 };
  }
  if (!r.ok) {
    const t = (await r.text().catch(() => "")).slice(0, 220).split(k).join("***");
    console.error("[demo-ia]", p.id, model, r.status, t.replace(/\s+/g, " "));
    return { ok: false, status: r.status };
  }
  let t = "";
  try { t = String((await r.json())?.choices?.[0]?.message?.content ?? ""); } catch { /* illisible */ }
  t = t.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  if (!t) { console.error("[demo-ia]", p.id, model, "reponse vide"); return { ok: false, status: 200 }; }
  if (json_ && !jsonOk(t)) { console.error("[demo-ia]", p.id, model, "json invalide"); return { ok: false, status: 200 }; }
  return { ok: true, status: 200, text: t };
}

// Appel IA : Mistral -> Groq -> Google ; pour chaque fournisseur, rotation des clés puis des modèles ; clé refusée => clé suivante ; modèle absent ou saturé => modèle suivant.
async function ia(keys: Record<string, string[]>, messages: Msg[], o: { json?: boolean; max?: number }): Promise<string> {
  const t0 = Date.now();
  let any = false;
  const errs: string[] = [];
  const inTok = Math.ceil(messages.reduce((n, m) => n + m.content.length, 0) / 3.2);
  for (const p of PROV) {
    const list = keys[p.id] || [];
    if (!list.length) continue;
    any = true;
    let max = o.max ?? 1500;
    if (p.id === "groq") { const room = 11000 - inTok; if (room < 700) continue; max = Math.min(max, room); }
    const off = Math.floor(Math.random() * list.length);
    for (let i = 0; i < list.length; i++) {
      const k = list[(off + i) % list.length];
      for (const model of modelsOf(p)) {
        if (Date.now() - t0 > 100000) throw new Error("ia_saturee:" + errs.slice(-6).join(","));
        let r = await attempt(p, k, model, false, messages, !!o.json, max);
        if (!r.ok && r.status === 400) r = await attempt(p, k, model, true, messages, !!o.json, max);
        if (r.ok) return r.text as string;
        errs.push(`${p.id}:${model}:${r.status}`);
        if (r.status === 401 || r.status === 403) break;   // clé refusée : clé suivante
      }
    }
  }
  throw new Error(any ? "ia_saturee:" + errs.slice(-6).join(",") : "no_key");
}

const LANGS: Record<string, string> = { fr: "français", ln: "lingala", sw: "swahili", en: "anglais" };
const norm = (v: unknown, n: number, textMax: number, labelMax: number) =>
  (Array.isArray(v) ? v : []).slice(0, n)
    .map((p: any) => ({ id: S(p?.id, 12), label: S(p?.label, labelMax), text: S(p?.text, textMax) }))
    .filter((p) => p.id && p.text);
const ctxNotes = (ps: { id: string; label: string; text: string }[]) => `NOTES DE L'ÉTUDIANT :\n${ps.map((p) => `[${p.id}] ${p.label}\n${p.text}`).join("\n\n")}`;

type Ask = (m: Msg[], o: { json?: boolean; max?: number }) => Promise<string>;
type Take = () => Promise<number>;

/* ---------- Demande à ton cahier ---------- */
const SYS_DEMANDE = (lang: string) => `Tu es l'assistant d'un cahier de cours de DÉMONSTRATION. Réponds UNIQUEMENT avec les PASSAGES fournis, sans connaissance extérieure.
Comprends l'intention de la question, rapproche les passages, reformule clairement en phrases courtes, texte brut.
Cite les passages utilisés par leur identifiant ([P1]) après l'affirmation. Si rien ne se rapporte à la question, réponds « Je ne trouve pas cela dans votre cahier. » avec "sources": [].
Rédige en ${LANGS[lang] || "français"}. Réponds par UN objet JSON : {"answer": string, "sources": [identifiants utilisés]}`;

async function demande(b: any, lang: string, ask: Ask, take: Take) {
  const question = S(b.question, 600);
  if (question.length < 3) throw new Ver("question_vide", 400);
  const passages = norm(b.passages, 30, 1000, 120);
  if (!passages.length) throw new Ver("cahier_vide", 400);
  await take();
  const raw = await ask([
    { role: "system", content: SYS_DEMANDE(lang) },
    { role: "user", content: `PASSAGES :\n${passages.map((p) => `[${p.id}] ${p.label}\n${p.text}`).join("\n\n")}\n\nQUESTION : ${question}` },
  ], { json: true, max: 900 });
  const o = parse(raw);
  const ids = new Set(passages.map((p) => p.id));
  const sources = (Array.isArray(o.sources) ? o.sources : []).map(String).filter((s: string) => ids.has(s));
  const answer = String(o.answer || "").trim();
  if (!answer) throw new Error("reponse_vide");
  return { answer, sources };
}

/* ---------- Cartes de révision ---------- */
const SYS_CARTES = (lang: string, n: number, cours: string) => `Tu es un enseignant d'université (système LMD, RDC) qui prépare des cartes de révision pour un étudiant${cours ? ` du cours « ${cours} »` : ""}, à partir de SES NOTES uniquement.
Écris ${n} questions comme celles d'un examen écrit : elles testent la COMPRÉHENSION du contenu, pas la mémoire d'un mot isolé.
Varie les types : définir un concept ; expliquer pourquoi/comment ; comparer ou distinguer deux notions ; énumérer (« Citez… ») ; donner le rôle, la condition ou la conséquence ; une courte mise en situation SEULEMENT si les notes permettent d'y répondre.
Règles strictes :
- Chaque question est autonome et entière : elle nomme le sujet précis (jamais « selon le texte », « dans cette phrase », « ce paragraphe », jamais un texte à trous).
- La réponse modèle (2 à 4 phrases) vient UNIQUEMENT des notes : pas de connaissance extérieure, pas d'invention. Si les notes ne permettent pas de bonnes questions sur un passage, passe-le.
- Pas de question sur des détails sans intérêt (dates sans enjeu, mots de liaison, numéros de page).
- "src" = identifiant du passage principal utilisé (ex. "P3" ou "A2").
- Rédige en ${LANGS[lang] || "français"}, avec les termes techniques du cours.
Réponds par UN objet JSON : {"cards":[{"q":string,"a":string,"src":string}]}`;

async function cartes(b: any, lang: string, ask: Ask, take: Take) {
  const n = Math.min(10, Math.max(4, Number(b.count) || 8));
  const passages = norm(b.passages, 30, 1100, 140);
  if (!passages.length) throw new Ver("cahier_vide", 400);
  await take();
  const raw = await ask([
    { role: "system", content: SYS_CARTES(lang, n, S(b.cours, 120)) },
    { role: "user", content: ctxNotes(passages) },
  ], { json: true, max: 3000 });
  const o = parse(raw);
  const ids = new Set(passages.map((p) => p.id));
  const seen = new Set<string>();
  const cards = (Array.isArray(o.cards) ? o.cards : [])
    .map((c: any) => ({ q: S(c?.q, 320), a: S(c?.a, 800), src: ids.has(S(c?.src, 12)) ? S(c?.src, 12) : passages[0].id }))
    .filter((c: any) => c.q.length >= 15 && c.a.length >= 8 && !/selon (le|ce) (texte|passage)|dans cette phrase|_{3,}/i.test(c.q))
    .filter((c: any) => { const k = c.q.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; })
    .slice(0, n);
  if (!cards.length) throw new Error("reponse_vide");
  return { cards };
}

/* ---------- Assistant TFC / mémoire / exposé ---------- */
async function tfc(b: any, lang: string, ask: Ask, take: Take) {
  const mode = ["plan", "reformuler", "expose"].includes(b.mode) ? String(b.mode) : "";
  if (!mode) throw new Ver("mode_inconnu", 400);
  const sujet = S(b.sujet, 300), niveau = S(b.niveau, 80), texte = S(b.texte, 6000);
  const passages = norm(b.passages, 26, 1100, 140);
  if (mode === "reformuler" ? texte.length < 20 : sujet.length < 4) throw new Ver(mode === "reformuler" ? "texte_trop_court" : "sujet_vide", 400);
  if (mode === "expose" && !passages.length) throw new Ver("cahier_vide", 400);
  await take();
  const ctx = passages.length ? ctxNotes(passages) : "";

  if (mode === "plan") {
    const sys = `Tu aides un étudiant congolais à structurer son travail de fin d'études dans le système LMD (Licence-Master-Doctorat, RDC). Réponds en ${LANGS[lang]}.
Repères LMD : Licence = L1, L2, L3 (1er cycle), clôturée par le TFC (travail de fin de cycle) en L3 ; Master = M1, M2 (2e cycle), clôturé par le MÉMOIRE de master en M2 ; Doctorat = thèse. L'ancien système (graduat G3 / licence L2) correspond respectivement au TFC (≈ L3) et au mémoire (≈ M2).
Détermine le type de travail d'après le niveau donné (${niveau || "non précisé : suppose un TFC de L3"}) et adapte le plan :
- TFC (L3) : travail surtout descriptif et appliqué ; 2 à 3 chapitres (cadre théorique/conceptuel, présentation du milieu ou de la méthode, résultats et analyse simple) ; ton pédagogique.
- Mémoire de master (M1/M2) : travail de recherche rigoureux ; problématique et hypothèses solides, état de la question approfondi, cadre théorique, méthodologie détaillée (échantillon, outils, analyse), résultats, discussion, limites et perspectives.
- Thèse (doctorat) : contribution originale, revue critique, méthodologie, résultats, discussion et apport scientifique.
Structure congolaise de l'introduction (garde ces rubriques) : choix et intérêt du sujet, état de la question, problématique et hypothèses, méthodes et techniques, délimitation du sujet, subdivision du travail. Puis chapitres, conclusion générale, bibliographie, table des matières.
Appuie-toi sur les NOTES fournies quand elles existent, sans leur faire dire autre chose. N'invente AUCUNE référence, AUCUN auteur, AUCUN chiffre.
Réponds par UN objet JSON : {"plan":[{"titre":string,"sous":[string]}],"conseils":[3 à 5 conseils courts de méthode adaptés au niveau]}`;
    const o = parse(await ask([{ role: "system", content: sys }, { role: "user", content: `SUJET : ${sujet}\n\n${ctx}` }], { json: true, max: 2600 }));
    const plan = (Array.isArray(o.plan) ? o.plan : []).slice(0, 14).map((c: any) => ({ titre: S(c?.titre, 160), sous: arr(c?.sous, 10, 200) })).filter((c: any) => c.titre);
    if (!plan.length) throw new Error("reponse_vide");
    return { plan, conseils: arr(o.conseils, 6, 240) };
  }

  if (mode === "reformuler") {
    const sys = `Tu reformules le texte de l'étudiant en ${LANGS[lang]}, dans un style ${S(b.ton, 30) === "simple" ? "simple et clair" : "académique, sobre et précis"}.
Règles strictes : garde exactement le même sens ; n'ajoute aucune information, aucune référence, aucune citation, aucun chiffre ; conserve les termes techniques et les noms propres ; ne fais pas plus long que l'original de plus d'un quart. Texte brut uniquement, sans commentaire.`;
    const t = S(await ask([{ role: "system", content: sys }, { role: "user", content: texte }], { max: 1800 }), 8000);
    if (!t) throw new Error("reponse_vide");
    return { texte: t };
  }

  const sys = `Tu prépares la présentation orale (exposé) d'un étudiant, en ${LANGS[lang]}, À PARTIR DES NOTES fournies et d'elles seules.
Fais 6 à 12 diapositives : titre, introduction/plan, développement (une idée par diapo), conclusion. Chaque diapo : un titre court, 2 à 4 points très courts (pas de phrases longues), et des "notes" d'orateur (2 à 3 phrases à dire à l'oral).
Cite dans "sources" les identifiants des notes réellement utilisées. N'invente rien : si les notes ne couvrent pas un point, ne le traite pas.
Réponds par UN objet JSON : {"slides":[{"titre":string,"points":[string],"notes":string,"sources":[identifiants]}]}`;
  const o = parse(await ask([{ role: "system", content: sys }, { role: "user", content: `SUJET DE L'EXPOSÉ : ${sujet}\n\n${ctx}` }], { json: true, max: 3200 }));
  const ids = new Set(passages.map((p) => p.id));
  const slides = (Array.isArray(o.slides) ? o.slides : []).slice(0, 14).map((s: any) => ({
    titre: S(s?.titre, 120), points: arr(s?.points, 5, 180), notes: S(s?.notes, 600),
    sources: (Array.isArray(s?.sources) ? s.sources : []).map(String).filter((x: string) => ids.has(x)),
  })).filter((s: any) => s.titre);
  if (!slides.length) throw new Error("reponse_vide");
  return { slides };
}

/* ---------- Résumé / explication en lingala, swahili, anglais, français ---------- */
async function langue(b: any, lang: string, ask: Ask, take: Take) {
  const texte = S(b.texte, 14000);
  if (texte.length < 80) throw new Ver("texte_trop_court", 400);
  const vocab = String(b.vocab || "").slice(0, 800);
  const simple = b.mode === "simple";
  const sys = `Tu aides un étudiant congolais à réviser. À partir du TEXTE du cours fourni (et de lui seul, sans rien inventer), ${simple ? "explique-le simplement, comme à un camarade, avec des mots courts et un exemple tiré du texte" : "rédige un résumé fidèle et structuré (idées clés en courts paragraphes ou tirets)"}.
Rédige en ${LANGS[lang]}. Conserve entre parenthèses les termes techniques d'origine (médicaux, juridiques) lorsque la traduction n'est pas courante.${vocab ? `\nTermes du cours à respecter tels quels : ${vocab}` : ""}
Si tu n'es pas sûr d'une tournure en ${LANGS[lang]}, préfère une phrase simple et claire plutôt qu'une traduction approximative. Texte brut uniquement.`;
  await take();
  const out = await ask([{ role: "system", content: sys }, { role: "user", content: `TITRE : ${S(b.titre, 120)}\n\nTEXTE :\n${texte}` }], { max: 1800 });
  const t = String(out || "").trim();
  if (!t) throw new Error("reponse_vide");
  return { texte: t };
}

const ACTIONS: Record<string, (b: any, lang: string, ask: Ask, take: Take) => Promise<Record<string, unknown>>> = { demande, cartes, tfc, langue };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = token ? await db().auth.getUser(token) : { data: null };
    const uid = u?.user?.id;
    if (!uid) return json({ error: "non_connecte" }, 401);
    const d = db();
    const { data: actif } = await d.rpc("cn_demo_actif", { uid });
    if (actif !== true) return json({ error: "demo_inactif" }, 403);   // jamais utilisable par un compte payant ou un compte désactivé/expiré
    const b = await req.json().catch(() => ({}));

    if (b.action === "statut") {
      const { data: row } = await d.from("cn_demo_comptes").select("role,expire_le").eq("user_id", uid).maybeSingle();
      const { data: us } = await d.from("cn_demo_usage").select("n").eq("user_id", uid).eq("jour", new Date(Date.now() + 3600000).toISOString().slice(0, 10)).maybeSingle();
      const k = await loadKeys(d);
      return json({ demo: true, role: row?.role, expire_le: row?.expire_le, restant: Math.max(MAX_JOUR - (us?.n || 0), 0), max: MAX_JOUR, ia_prete: Object.values(k).some((a) => a.length > 0) });
    }

    const fn = ACTIONS[String(b.action || "")];
    if (!fn) return json({ error: "action_inconnue" }, 400);
    const lang = LANGS[b.lang] ? String(b.lang) : "fr";

    let keys: Record<string, string[]> | null = null;
    const ask: Ask = async (m, o) => { if (!keys) keys = await loadKeys(d); return ia(keys, m, o); };
    let taken = false, used = 0;
    const take: Take = async () => {
      const r = await d.rpc("cn_demo_prendre", { p_user: uid, p_max: MAX_JOUR });
      if (r.error) throw r.error;
      if (r.data === -1) throw new Ver("limite_atteinte", 429);
      taken = true; used = r.data;
      return used;
    };
    try {
      const out = await fn(b, lang, ask, take);
      return json({ ...out, restant: Math.max(MAX_JOUR - used, 0), max: MAX_JOUR });
    } catch (e) {
      if (taken) await d.rpc("cn_demo_rendre", { p_user: uid });   // échec : non décompté
      throw e;
    }
  } catch (e) {
    if (e instanceof Ver) return json(e.code === "limite_atteinte" ? { error: e.code, restant: 0, max: MAX_JOUR } : { error: e.code }, e.status);
    const m = String((e as any)?.message || e);
    console.error("[cn-demo]", m.slice(0, 300));
    if (m === "no_key") return json({ error: "no_key" }, 503);
    if (m.startsWith("ia_saturee")) return json({ error: "ia_saturee", detail: m.slice(0, 160) }, 503);
    return json({ error: "erreur", detail: m.slice(0, 120) }, 500);
  }
});
