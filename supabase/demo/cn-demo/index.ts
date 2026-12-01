// Edge Function « cn-demo » (NOUVELLE, indépendante) : IA des comptes démo avec des clés API SÉPARÉES.
// Secrets utilisés (distincts de ceux des abonnés) : DEMO_MISTRAL_API_KEY[_2.._5], DEMO_GROQ_API_KEY[_2.._5], DEMO_GOOGLE_API_KEY[_2.._5].
// Aucune dépendance aux fonctions existantes (cn-demande, cn-common, cn-llm ne sont pas touchées).
// POST { action:"statut" } -> { demo, role, expire_le, restant, max }
// POST { action:"demande", notebook_id, question, lang, passages:[{id,label,text}] } -> { answer, sources, restant, max }
import { createClient } from "jsr:@supabase/supabase-js@2";

const MAX_JOUR = 25;   // demandes IA par jour et par compte démo
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-device-id, *",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const db = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const env = (n: string) => (Deno.env.get(n) || "").trim();
const keys = (base: string) => [env(base), ...[2, 3, 4, 5].map((i) => env(`${base}_${i}`))].filter(Boolean);

const PROV = [
  { id: "mistral", url: "https://api.mistral.ai/v1/chat/completions", model: "mistral-small-latest", keys: () => keys("DEMO_MISTRAL_API_KEY") },
  { id: "groq", url: "https://api.groq.com/openai/v1/chat/completions", model: "llama-3.3-70b-versatile", keys: () => keys("DEMO_GROQ_API_KEY") },
  { id: "google", url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", model: "gemini-2.5-flash", keys: () => keys("DEMO_GOOGLE_API_KEY") },
];

async function ia(messages: { role: string; content: string }[]): Promise<string> {
  let any = false;
  for (const p of PROV) {
    for (const k of p.keys()) {
      any = true;
      try {
        const r = await fetch(p.url, {
          method: "POST",
          headers: { Authorization: `Bearer ${k}`, "Content-Type": "application/json" },
          body: JSON.stringify({ model: p.model, messages, temperature: 0.2, max_tokens: 900, response_format: { type: "json_object" } }),
          signal: AbortSignal.timeout(20000),
        });
        if (!r.ok) continue;   // clé saturée ou refusée : on essaie la suivante
        const t = (await r.json())?.choices?.[0]?.message?.content;
        if (t && String(t).trim()) return String(t);
      } catch { /* suivante */ }
    }
  }
  throw new Error(any ? "ia_saturee" : "no_key");
}

const LANGS: Record<string, string> = { fr: "français", ln: "lingala", sw: "swahili", en: "anglais" };
const SYS = (lang: string) => `Tu es l'assistant d'un cahier de cours de DÉMONSTRATION. Réponds UNIQUEMENT avec les PASSAGES fournis, sans connaissance extérieure.
Comprends l'intention de la question, rapproche les passages, reformule clairement en phrases courtes, texte brut.
Cite les passages utilisés par leur identifiant ([P1]) après l'affirmation. Si rien ne se rapporte à la question, réponds « Je ne trouve pas cela dans votre cahier. » avec "sources": [].
Rédige en ${LANGS[lang] || "français"}. Réponds par UN objet JSON : {"answer": string, "sources": [identifiants utilisés]}`;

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
      return json({ demo: true, role: row?.role, expire_le: row?.expire_le, restant: Math.max(MAX_JOUR - (us?.n || 0), 0), max: MAX_JOUR });
    }

    if (b.action === "demande") {
      const question = String(b.question || "").trim().slice(0, 600);
      if (question.length < 3) return json({ error: "question_vide" }, 400);
      const lang = LANGS[b.lang] ? String(b.lang) : "fr";
      const passages = (Array.isArray(b.passages) ? b.passages : []).slice(0, 30)
        .map((p: any) => ({ id: String(p.id || "").slice(0, 12), label: String(p.label || "").slice(0, 120), text: String(p.text || "").slice(0, 1000) }))
        .filter((p) => p.id && p.text.trim());
      if (!passages.length) return json({ error: "cahier_vide" }, 400);

      const r = await d.rpc("cn_demo_prendre", { p_user: uid, p_max: MAX_JOUR });
      if (r.error) throw r.error;
      if (r.data === -1) return json({ error: "limite_atteinte", restant: 0, max: MAX_JOUR }, 429);
      try {
        const raw = await ia([
          { role: "system", content: SYS(lang) },
          { role: "user", content: `PASSAGES :\n${passages.map((p) => `[${p.id}] ${p.label}\n${p.text}`).join("\n\n")}\n\nQUESTION : ${question}` },
        ]);
        let o: any;
        try { o = JSON.parse(raw.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim()); }
        catch { o = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)); }
        const ids = new Set(passages.map((p) => p.id));
        const sources = (Array.isArray(o.sources) ? o.sources : []).map(String).filter((s: string) => ids.has(s));
        const answer = String(o.answer || "").trim();
        if (!answer) throw new Error("reponse_vide");
        return json({ answer, sources, restant: Math.max(MAX_JOUR - r.data, 0), max: MAX_JOUR });
      } catch (e) {
        await d.rpc("cn_demo_rendre", { p_user: uid });   // échec : non décompté
        throw e;
      }
    }
    return json({ error: "action_inconnue" }, 400);
  } catch (e) {
    const m = String((e as any)?.message || e);
    return json({ error: m === "no_key" ? "no_key" : "erreur", detail: m.slice(0, 120) }, m === "no_key" ? 503 : 500);
  }
});
