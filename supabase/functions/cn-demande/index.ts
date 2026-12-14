// Edge Function « cn-demande » : « Demande à ton cahier ».
// POST { notebook_id, question, mode: "repondre"|"simple", lang, passages: [{id,label,text}], fast?, hist?, peek?: true }
// POST { notebook_id, action: "index", passages: [{id,text}] } -> { items: [{id,k,qa}] }
import { createClient } from "jsr:@supabase/supabase-js@2";
import { gemini } from "./cn-gemini.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-device-id, *",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Max-Age": "86400",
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
async function isValidated(uid: string): Promise<boolean> {
  const { data } = await admin().from("cn_profils").select("statut").eq("user_id", uid).maybeSingle();
  return data?.statut === "valide";
}
async function hasPremium(uid: string): Promise<boolean> {
  const { data } = await admin().rpc("cn_has_premium_access", { uid });
  return data === true;
}

const MAX_PAR_JOUR = 10;
const MAX_INDEX_JOUR = 150;
const LANGS: Record<string, string> = { fr: "français", ln: "lingala", sw: "swahili", en: "anglais" };

const SYS = (lang: string, simple: boolean) => `Tu es l'assistant intelligent d'un cahier de cours (étudiant congolais, système LMD). Tu réponds avec les PASSAGES fournis : notes de l'étudiant et transcriptions de cours audio.
Comprends d'abord l'INTENTION de la question, même si elle est mal écrite, familière ou formulée avec d'autres mots que les notes : « c'est quoi X ? » = cherche la définition de X ; « qu'a dit le prof sur… » = cherche ce qui est enseigné sur le sujet ; tiens compte des synonymes, des abréviations, des fautes d'orthographe et des transcriptions imparfaites (mots mal reconnus à l'oral).
Raisonne : rapproche plusieurs passages, synthétise, reformule clairement. Tu peux répondre à partir d'une définition donnée sous un autre nom ou d'éléments dispersés.
Règles :
- Appuie-toi UNIQUEMENT sur les passages : aucune connaissance extérieure, aucun ajout inventé. Ne dis pas qu'une information est absente tant qu'un passage proche permet d'y répondre, même en partie.
- Si les passages ne répondent qu'en partie, donne ce qu'ils disent et précise ce qui manque.
- Si vraiment rien ne s'y rapporte, réponds : "Je ne trouve pas cela dans votre cahier." puis indique en une phrase les sujets proches que contient le cahier, avec "sources": [].
- Cite les passages utilisés par leur identifiant, par exemple [P1], [A2], juste après l'affirmation concernée.
- Texte brut uniquement (pas de tableau, pas d'image). Phrases courtes.
${simple ? "- Explique comme à un camarade de première année : mots simples, un exemple concret tiré du cahier si possible, sans jargon non expliqué." : "- Reste précis et fidèle aux termes du cours."}
- Rédige la réponse en ${LANGS[lang] || "français"}. Garde les termes techniques du cours (médicaux, juridiques) entre parenthèses dans leur forme d'origine.
Réponds par UN objet JSON : {"answer": string, "sources": [identifiants réellement utilisés]}`;

const SYS_INDEX = `Tu prépares l'index d'un cahier de cours (système LMD, RDC) pour qu'on puisse y répondre très vite.
Pour CHAQUE passage (identifiant donné), produis :
- "k" : 6 à 12 mots-clés ou expressions qu'un étudiant pourrait employer pour chercher ce contenu : termes exacts du passage, synonymes courants, abréviations, formulations familières (« c'est quoi… », « différence entre… »).
- "qa" : 1 à 2 paires question/réponse de type examen. La question doit être PRÉCISE, COMPLÈTE et AUTONOME : elle nomme le sujet exact et se comprend sans voir le passage (jamais « cette obligation », « ce », « selon le texte », « ci-dessus »). La réponse (200 caractères maximum) vient UNIQUEMENT du passage, sans rien inventer.
Si un passage n'a pas de contenu utile (titre seul, bruit de transcription), mets "k":[] et "qa":[].
Réponds par UN objet JSON : {"items":[{"id":string,"k":[string],"qa":[{"q":string,"a":string}]}]}`;
const ANAPH = /\b(cet|cette|ces|celui|celle|ceux|celles|ledit|ladite|lesdits|lesdites|ci-dessus|ci-dessous)\b|\bce\b(?!\s+(qui|que|qu))|selon (le|ce) (texte|passage)|dans cette phrase/i;
const S = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);
const parse = (t: string) => JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));

async function estAdmin(uid: string): Promise<boolean> {
  const { data } = await admin().from("cn_profils").select("est_admin").eq("user_id", uid).maybeSingle();
  return data?.est_admin === true;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const user = await getUser(req);
    if (!user) return json({ error: "non_connecte" }, 401);
    const adm = await estAdmin(user.id);
    if (!adm && !(await isValidated(user.id))) return json({ error: "non_valide" }, 403);
    if (!adm && !(await hasPremium(user.id))) return json({ error: "premium_required" }, 402);
    const b = await req.json();
    const db = admin();
    const nb = String(b.notebook_id || "").slice(0, 80);
    if (!nb) return json({ error: "cahier_manquant" }, 400);

    if (b.peek && adm) return json({ restant: -1, max: -1, illimite: true });
    if (b.peek) {
      const { data } = await db.rpc("cn_demande_restant", { p_user: user.id, p_nb: nb, p_max: MAX_PAR_JOUR });
      return json({ restant: data ?? MAX_PAR_JOUR, max: MAX_PAR_JOUR });
    }

    if (b.action === "index") {
      const ps = (Array.isArray(b.passages) ? b.passages : []).slice(0, 10)
        .map((p: any) => ({ id: S(p.id, 12), text: S(p.text, 800) })).filter((p: any) => p.id && p.text.length >= 40);
      if (!ps.length) return json({ items: [] });
      if (!adm) {
        const r = await db.rpc("cn_demande_prendre", { p_user: user.id, p_nb: "index", p_max: MAX_INDEX_JOUR });
        if (r.error) throw r.error;
        if (r.data === -1) return json({ error: "limite_atteinte", index: true }, 429);
      }
      try {
        const o = parse(await gemini({ uid: user.id, system: SYS_INDEX, parts: [{ text: ps.map((p: any) => `[${p.id}]\n${p.text}`).join("\n\n") }], json: true, max: 3000, temp: 0.1 }));
        const ids = new Set(ps.map((p: any) => p.id));
        const items = (Array.isArray(o.items) ? o.items : []).filter((it: any) => ids.has(S(it.id, 12))).map((it: any) => ({
          id: S(it.id, 12),
          k: (Array.isArray(it.k) ? it.k : []).map((x: unknown) => S(x, 50)).filter(Boolean).slice(0, 14),
          qa: (Array.isArray(it.qa) ? it.qa : []).map((x: any) => ({ q: S(x?.q, 260), a: S(x?.a, 320) }))
            .filter((x: any) => x.q.length >= 18 && x.a.length >= 8 && !ANAPH.test(x.q)).slice(0, 2),
        }));
        return json({ items });
      } catch (err) {
        if (!adm) await db.rpc("cn_demande_rendre", { p_user: user.id, p_nb: "index" });
        throw err;
      }
    }

    const question = String(b.question || "").trim().slice(0, 600);
    if (question.length < 3) return json({ error: "question_vide" }, 400);
    const lang = LANGS[b.lang] ? String(b.lang) : "fr";
    const hist = (Array.isArray(b.hist) ? b.hist : []).slice(-2).map((h: any) => `Question précédente : ${String(h.q || "").slice(0, 200)}\nRéponse précédente : ${String(h.a || "").slice(0, 300)}`).join("\n");
    const passages = (Array.isArray(b.passages) ? b.passages : []).slice(0, 40)
      .map((p: any) => ({ id: String(p.id || "").slice(0, 12), label: String(p.label || "").slice(0, 120), text: String(p.text || "").slice(0, 1200) }))
      .filter((p: any) => p.id && p.text.trim());
    if (!passages.length) return json({ error: "cahier_vide" }, 400);

    let n = 0;
    if (!adm) {
      const r = await db.rpc("cn_demande_prendre", { p_user: user.id, p_nb: nb, p_max: MAX_PAR_JOUR });
      if (r.error) throw r.error;
      n = r.data;
    }
    if (!adm && n === -1) return json({ error: "limite_atteinte", restant: 0, max: MAX_PAR_JOUR }, 429);

    try {
      const o = parse(await gemini({
        uid: user.id,
        system: SYS(lang, b.mode === "simple") + (b.fast ? "\n- Réponse concise : 2 à 5 phrases maximum, directement utile." : ""),
        parts: [{ text: `PASSAGES :\n${passages.map((p: any) => `[${p.id}] ${p.label}\n${p.text}`).join("\n\n")}\n\n${hist ? `CONVERSATION EN COURS (pour comprendre les questions de suivi) :\n${hist}\n\n` : ""}QUESTION : ${question}` }],
        json: true, max: b.fast ? 700 : 1500, temp: 0.2,
      }));
      const ids = new Set(passages.map((p: any) => p.id));
      const sources = (Array.isArray(o.sources) ? o.sources : []).map(String).filter((s: string) => ids.has(s));
      const answer = String(o.answer || "").trim();
      if (!answer) throw new Error("reponse_vide");
      return json(adm ? { answer, sources, restant: -1, max: -1, illimite: true } : { answer, sources, restant: Math.max(MAX_PAR_JOUR - n, 0), max: MAX_PAR_JOUR });
    } catch (err) {
      if (!adm) await db.rpc("cn_demande_rendre", { p_user: user.id, p_nb: nb });
      throw err;
    }
  } catch (e) {
    const m = String((e as any)?.message || e);
    return json({ error: m === "no_key" ? "no_key" : "erreur", detail: m.slice(0, 200) }, m === "no_key" ? 503 : 500);
  }
});
