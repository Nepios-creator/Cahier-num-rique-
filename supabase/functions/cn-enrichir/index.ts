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

function keys(): string[] {
  const out: string[] = [];
  const add = (v?: string | null) => { const k = (v || "").trim(); if (k && !out.includes(k)) out.push(k); };
  add(Deno.env.get("MISTRAL_API_KEY"));
  for (let i = 2; i <= 10; i++) add(Deno.env.get(`MISTRAL_API_KEY_${i}`));
  (Deno.env.get("MISTRAL_API_KEYS") || "").split(",").forEach(add);
  return out;
}
const cool = new Map<string, number>();
let rr = 0;
async function mistral(system: string, user: string, o: { json?: boolean; max?: number; temp?: number } = {}) {
  const ks = keys();
  if (!ks.length) throw new Error("no_key");
  const body: Record<string, unknown> = {
    model: Deno.env.get("MISTRAL_MODEL") || "mistral-large-latest", temperature: o.temp ?? 0.3, max_tokens: o.max ?? 6000,
    messages: [{ role: "system", content: system }, { role: "user", content: user }],
  };
  if (o.json) body.response_format = { type: "json_object" };
  const now = Date.now(), start = rr++ % ks.length;
  const order = ks.map((_, i) => ks[(start + i) % ks.length]);
  order.sort((a, b) => ((cool.get(a) || 0) > now ? 1 : 0) - ((cool.get(b) || 0) > now ? 1 : 0));
  let last = "";
  for (const key of order) {
    for (let i = 0; i < 2; i++) {
      let r: Response;
      try {
        r = await fetch("https://api.mistral.ai/v1/chat/completions", {
          method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(body),
        });
      } catch { last = "mistral_network"; await new Promise((s) => setTimeout(s, 800)); continue; }
      if (r.ok) {
        const j = await r.json();
        const c = j.choices?.[0]?.message?.content;
        return Array.isArray(c) ? c.map((x: any) => (typeof x === "string" ? x : String(x?.text ?? ""))).join("") : String(c ?? "");
      }
      last = `mistral_${r.status}`;
      if ([401, 402, 403, 429].includes(r.status)) { cool.set(key, Date.now() + (r.status === 429 ? 60_000 : 600_000)); break; }
      if (r.status < 500) throw new Error(last);
      await new Promise((s) => setTimeout(s, 1500));
    }
  }
  throw new Error(last || "mistral_error");
}
function parseJson(t: string) {
  const s = t.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
  try { return JSON.parse(s); } catch { /* extraction */ }
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a >= 0 && b > a) return JSON.parse(s.slice(a, b + 1));
  throw new Error("json_invalide");
}

const MAX_PAR_JOUR = 20;
const S = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);

async function profil(uid: string) {
  const { data } = await admin().from("cn_profils").select("statut,est_admin").eq("user_id", uid).maybeSingle();
  return { admin: data?.est_admin === true, valide: data?.statut === "valide" };
}
async function quota(uid: string, delta: number): Promise<number> {
  const { data, error } = await admin().rpc("cn_carnet_quota", { p_user: uid, p_key: "enrichir", p_delta: delta, p_max: MAX_PAR_JOUR });
  if (error) return 999; // compteur indisponible : on ne bloque pas l'étudiant
  return typeof data === "number" ? data : 999;
}

const CTX = (b: any) =>
  `Cours : ${S(b.cours, 120) || "—"}\nChapitre : ${S(b.chap, 160) || "—"}\nSujet : ${S(b.sujet, 200) || "—"}`;
const WIKI = (b: any) => (S(b.wiki, 4500) ? `\nEXTRAITS DE RÉFÉRENCE (Wikipédia, pour vérifier les faits) :\n${S(b.wiki, 4500)}\n` : "");

/* ================= COMPLÉTER LES NOTES ================= */
const NOTES_SYS = `Tu es un enseignant qui aide un étudiant dont les notes, prises à la dictée ou à la volée, sont incomplètes : phrases coupées, idées à peine esquissées, marqueurs « ??? ».
On te donne le CONTEXTE (toute la page) puis des BLOCS numérotés à traiter. Pour chaque bloc, enrichis-le de façon naturelle, comme si l'étudiant avait eu le temps de finir sa phrase.
RÈGLES ABSOLUES :
1. Le texte d'origine reste INTACT, mot pour mot, y compris la ponctuation et les fautes. Tu AJOUTES seulement, et tout ajout est placé entre ⟦ et ⟧. Hors de ⟦ ⟧, rien ne change.
2. Phrase coupée ou inachevée (« Il se compose », « Le potentiel d'action est ») : écris la suite exacte, ⟦…⟧ collé juste après le dernier mot, jusqu'à une phrase correcte et terminée par un point.
3. Marqueur « ??? » ou « ... » : laisse-le, et ajoute le contenu manquant juste après, entre ⟦ ⟧.
4. Idée complète mais sèche (un terme sans définition, une notion sans explication ni exemple) : ajoute à la fin du bloc une ou deux phrases ⟦ ⟧ qui l'expliquent clairement, dans le même style et la même personne que la note.
5. Tiens compte du CONTEXTE de toute la page : ne répète pas ce qu'un autre bloc dit déjà, reste cohérent avec le sujet et le vocabulaire du cours. Un titre ne reçoit pas d'ajout, sauf s'il est coupé.
6. Exactitude : n'invente rien. Si tu n'es pas sûr, n'ajoute rien à ce bloc. N'écris jamais « selon Wikipédia », ni de titre, ni de liste, ni de balises, ni de Markdown : du texte courant seulement.
7. Un bloc qui n'a rien à gagner n'est pas renvoyé.
Réponds par UN objet JSON : {"blocks":[{"i":numéro,"t":"le texte COMPLET du bloc avec les ajouts entre ⟦ ⟧"}]}`;

async function notes(b: any) {
  const all: { i: number; t: string }[] = (Array.isArray(b.blocks) ? b.blocks : [])
    .map((x: any) => ({ i: Number(x.i), t: S(x.t, 1500) })).filter((x: any) => Number.isFinite(x.i) && x.t).slice(0, 160);
  if (!all.length) throw new Error("notes_vides");
  const ctx = all.map((x) => `[${x.i}] ${x.t}`).join("\n").slice(0, 14000);
  const batches: { i: number; t: string }[][] = [];
  let cur: { i: number; t: string }[] = [], n = 0;
  for (const x of all) {
    if (cur.length >= 30 || n + x.t.length > 5000) { batches.push(cur); cur = []; n = 0; }
    cur.push(x); n += x.t.length;
  }
  if (cur.length) batches.push(cur);
  const outs = await Promise.all(batches.map(async (bt) => {
    const raw = await mistral(NOTES_SYS,
      `${CTX(b)}${WIKI(b)}\nCONTEXTE (toute la page) :\n${ctx}\n\nBLOCS À TRAITER :\n${bt.map((x) => `[${x.i}] ${x.t}`).join("\n")}`,
      { json: true, max: 7000, temp: 0.2 });
    const o = parseJson(raw);
    return (Array.isArray(o.blocks) ? o.blocks : []).map((x: any) => ({ i: Number(x.i), t: String(x.t ?? "") }))
      .filter((x: any) => Number.isFinite(x.i) && x.t.includes("⟦") && x.t.includes("⟧"));
  }));
  return outs.flat();
}

/* ================= LEÇON COMPLÈTE ================= */
const PLAN_SYS = `Tu es un professeur. On te donne les notes d'un étudiant (blocs numérotés). Ta tâche : dresser le PLAN EXHAUSTIF d'une leçon qui couvrira TOUT ce que contiennent ces notes.
Relève chaque point distinct, sans en oublier un seul : titres, définitions, énumérations (chaque élément compte), exemples, chiffres, noms propres, formules, causes, conséquences, remarques, questions. Regroupe seulement ce qui est vraiment le même point. Ordonne dans l'ordre pédagogique le plus naturel (en général celui des notes).
Réponds par UN objet JSON : {"titre":string,"intro":string (de quoi parle cette leçon, une phrase),"points":[{"id":1,"titre":string,"notes":"ce que disent les notes sur ce point, fidèlement, avec les mots de l'étudiant","blocs":[numéros des blocs concernés]}]}`;

const SEC_SYS = `Tu es un excellent professeur d'université qui rédige la leçon complète qu'un étudiant relira pour apprendre. Tu rédiges la partie de la leçon qui correspond aux POINTS donnés.
Pour CHAQUE point, dans l'ordre, écris : <h3 data-p="ID">titre du point</h3> puis un développement naturel, fluide et profond, en paragraphes <p> : explique d'abord clairement l'idée en mots simples, définis chaque terme technique à sa première apparition, explique le pourquoi et le comment (mécanisme, raisonnement, causes, conséquences), donne un exemple concret ou une image parlante, relie ce point au précédent et au suivant. Intègre TOUS les éléments des notes de ce point (chaque élément d'une énumération, chaque chiffre, chaque nom) sans en omettre ni en déformer aucun, et complète ce que les notes laissent inachevé. Une courte liste <ul><li> est permise pour une vraie énumération ; ne remplace jamais l'explication par des puces.
Termine chaque point par <p><strong>À retenir :</strong> …</p> (une ou deux phrases).
Style : français clair, ton d'un cours bien enseigné, phrases variées, pas de remplissage, pas de « dans cette section », pas de méta-commentaire. Exactitude d'abord : n'invente aucun fait ; si un détail est incertain, reste général.
Balises autorisées seulement : h3, p, ul, ol, li, strong, em. Pas de Markdown, pas de h1/h2. Formules en texte simple.`;

const INTRO_SYS = `Tu es un professeur. Écris l'introduction et la conclusion d'une leçon dont tu connais le plan. Réponds par UN objet JSON : {"intro":"HTML","conclusion":"HTML"}.
intro : 2 paragraphes <p> qui situent le sujet, son importance, et annoncent le fil de la leçon (sans lister mécaniquement les titres).
conclusion : un paragraphe <p> de synthèse qui relie les points entre eux, puis <h3>Pour réviser</h3> et un <ul> de 4 à 6 questions d'auto-évaluation <li> (sans réponses). Balises autorisées : p, h3, ul, li, strong, em.`;

const cleanHtml = (h: string) => {
  const t = h.replace(/^```(?:html)?\s*/i, "").replace(/```\s*$/, "");
  return t
    .replace(/<(?!\/?(?:h3|p|ul|ol|li|strong|em)\b)[^>]*>/gi, "")
    .replace(/<(\/?)(h3|p|ul|ol|li|strong|em)\b([^>]*)>/gi, (_m, s: string, tag: string, attrs: string) => {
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
  const pts: { id: number; titre: string; notes: string }[] = (Array.isArray(plan.points) ? plan.points : [])
    .map((p: any, k: number) => ({ id: k + 1, titre: S(p.titre, 160), notes: S(p.notes, 2500) })).filter((p: any) => p.titre).slice(0, 40);
  if (!pts.length) throw new Error("plan_vide");
  const outline = pts.map((p) => `${p.id}. ${p.titre}`).join("\n");
  const groups: typeof pts[] = [];
  for (let k = 0; k < pts.length; k += 3) groups.push(pts.slice(k, k + 3));
  const write = async (g: typeof pts) => {
    const raw = await mistral(SEC_SYS,
      `${CTX(b)}${WIKI(b)}\nPLAN GÉNÉRAL DE LA LEÇON (pour situer les points) :\n${outline}\n\nPOINTS À RÉDIGER :\n` +
      g.map((p) => `--- Point ${p.id} : ${p.titre}\nNotes de l'étudiant : ${p.notes}`).join("\n\n"),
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
    const o = parseJson(await mistral(INTRO_SYS, `${CTX(b)}\nTitre : ${S(plan.titre, 160)}\nPLAN :\n${outline}`, { json: true, max: 1800, temp: 0.4 }));
    intro = cleanHtml(String(o.intro || "")); conclusion = cleanHtml(String(o.conclusion || ""));
  } catch { /* la leçon reste complète sans intro/conclusion */ }
  const html = (intro + secs.join("\n") + conclusion).replace(/ data-p="\d+"/g, "");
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
    const b = await req.json();
    const mode = b.mode === "lecon" ? "lecon" : "notes";
    if (!Array.isArray(b.blocks) || !b.blocks.length) return json({ error: "notes_vides" }, 400);
    let restant = 999;
    if (!p.admin) {
      restant = await quota(uid, 1);
      if (restant === -1) return json({ error: "limite", restant: 0, max: MAX_PAR_JOUR }, 429);
      reserved = 1;
    }
    const out = mode === "lecon" ? await lecon(b) : { blocks: await notes(b) };
    return json({ ...out, restant: p.admin ? null : Math.min(restant, MAX_PAR_JOUR), max: MAX_PAR_JOUR });
  } catch (e) {
    if (reserved) { try { await quota(uid, -1); } catch { /* ignore */ } }
    const m = String((e as Error)?.message || e);
    return json({ error: m === "no_key" ? "no_key" : m }, m === "notes_vides" ? 400 : 500);
  }
});
