// Edge Function « cn-claude » : « Demande à ton cahier » avec Claude, pour les abonnés payants à partir de janvier 2027.
// Secret requis : ANTHROPIC_API_KEY. Règles (éligibilité, 10 appels/jour, remise à 6 h) : migration cn_claude.
// Autonome : ne dépend d'aucun autre fichier. Laisser « Verify JWT » activé.
import { createClient } from "jsr:@supabase/supabase-js@2";

const MODEL = "claude-haiku-5-5";
const MAX_JOUR = 10;
const BUDGET_CARACTERES = 12000; // plafonne le coût de chaque appel
const MAX_REPONSE = 700;         // tokens

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-device-id, *",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
const LANGS: Record<string, string> = { fr: "français", ln: "lingala", sw: "swahili", en: "anglais" };

const SYS = (lang: string, simple: boolean) => `Tu es l'assistant d'un cahier de cours (étudiant congolais, système LMD). Tu réponds UNIQUEMENT à partir des PASSAGES fournis (notes et transcriptions audio), sans aucune connaissance extérieure ni ajout inventé.
Comprends l'intention même si la question est mal écrite. Si les passages ne répondent qu'en partie, dis ce qui manque. Si rien ne s'y rapporte, réponds "Je ne trouve pas cela dans votre cahier." avec "sources": [].
Cite les passages utilisés par leur identifiant, par exemple [P1] ou [A2]. Texte brut, phrases courtes, réponse concise.
${simple ? "Explique avec des mots simples et un exemple tiré du cahier si possible." : "Reste fidèle aux termes du cours."}
Rédige en ${LANGS[lang] || "français"}.
Réponds par UN objet JSON : {"answer": string, "sources": [identifiants utilisés]}`;

type P = { id: string; label: string; text: string };

/** Garde les passages les plus proches de la question, dans la limite du budget, puis les remet dans l'ordre du cahier. */
function choisir(ps: P[], question: string): P[] {
  const total = ps.reduce((n, p) => n + p.text.length + p.label.length, 0);
  if (total <= BUDGET_CARACTERES) return ps;
  const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const mots = [...new Set(norm(question).match(/[a-z0-9]{4,}/g) || [])];
  const notes = ps.map((p, i) => ({ i, s: mots.filter((m) => norm(p.text + " " + p.label).includes(m.slice(0, 5))).length }));
  const pas = Math.max(1, Math.ceil(total / BUDGET_CARACTERES));
  // Question large (aucun mot commun) : on prend des extraits répartis sur tout le cahier.
  const ordre = notes.some((x) => x.s > 0)
    ? notes.sort((a, b) => b.s - a.s || a.i - b.i)
    : [...notes.filter((x) => x.i % pas === 0), ...notes.filter((x) => x.i % pas !== 0)];
  const pris: number[] = [];
  let used = 0;
  for (const { i } of ordre) {
    const l = ps[i].text.length + ps[i].label.length;
    if (used + l > BUDGET_CARACTERES) continue;
    pris.push(i);
    used += l;
  }
  return pris.sort((a, b) => a - b).map((i) => ps[i]);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const key = Deno.env.get("ANTHROPIC_API_KEY");
    if (!key) return json({ error: "claude_inactif" }, 503);
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: u } = await db.auth.getUser(token);
    const uid = u?.user?.id;
    if (!uid) return json({ error: "non_connecte" }, 401);
    const { data: prof } = await db.from("cn_profils").select("statut").eq("user_id", uid).maybeSingle();
    if (prof?.statut !== "valide") return json({ error: "non_eligible" }, 403);

    const b = await req.json();
    if (b.peek) {
      const r = await db.rpc("cn_claude_restant", { p_user: uid });
      if (r.error) throw r.error;
      return r.data === -2 ? json({ error: "non_eligible" }, 403) : json({ restant: r.data, max: MAX_JOUR, claude: true });
    }
    if (b.action) return json({ error: "non_eligible" }, 403); // l'indexation reste sur l'IA actuelle

    const question = String(b.question || "").trim().slice(0, 600);
    const tous: P[] = (Array.isArray(b.passages) ? b.passages : []).slice(0, 40)
      .map((p: any) => ({ id: String(p.id || "").slice(0, 12), label: String(p.label || "").slice(0, 120), text: String(p.text || "").slice(0, 1200) }))
      .filter((p: P) => p.id && p.text.trim());
    if (question.length < 3 || !tous.length) return json({ error: "non_eligible" }, 400); // l'IA actuelle renvoie le bon message

    const pris = await db.rpc("cn_claude_prendre", { p_user: uid });
    if (pris.error) throw pris.error;
    if (pris.data === -2) return json({ error: "non_eligible" }, 403);
    if (pris.data === -1) return json({ error: "limite_claude", restant: 0, max: MAX_JOUR, claude: true }, 429);

    const passages = choisir(tous, question);
    const hist = (Array.isArray(b.hist) ? b.hist : []).slice(-2)
      .map((h: any) => `Question précédente : ${String(h.q || "").slice(0, 200)}\nRéponse précédente : ${String(h.a || "").slice(0, 300)}`).join("\n");
    const contenu = `PASSAGES :\n${passages.map((p) => `[${p.id}] ${p.label}\n${p.text}`).join("\n\n")}\n\n${hist ? hist + "\n\n" : ""}QUESTION : ${question}`;

    let r: Response;
    try {
      r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({
          model: MODEL,
          max_tokens: MAX_REPONSE,
          thinking: { type: "disabled" },
          system: SYS(LANGS[b.lang] ? b.lang : "fr", b.mode === "simple"),
          messages: [{ role: "user", content: contenu }],
        }),
        signal: AbortSignal.timeout(60_000),
      });
    } catch (e) {
      await db.rpc("cn_claude_rendre", { p_user: uid });
      console.error("[claude] reseau", String(e));
      return json({ error: "claude_erreur", claude: true }, 502);
    }
    if (!r.ok) { // appel refusé par l'API : on rend le crédit du jour
      await db.rpc("cn_claude_rendre", { p_user: uid });
      console.error("[claude]", r.status, (await r.text()).slice(0, 300));
      return json({ error: "claude_erreur", claude: true }, 502);
    }
    const j = await r.json();
    const texte = (j.content || []).filter((c: any) => c.type === "text").map((c: any) => c.text).join("").trim();
    if (!texte) return json({ error: "claude_erreur", claude: true }, 502);
    let answer = texte, sources: string[] = [];
    try {
      const o = JSON.parse(texte.slice(texte.indexOf("{"), texte.lastIndexOf("}") + 1));
      answer = String(o.answer || "").trim() || texte;
      sources = Array.isArray(o.sources) ? o.sources.map(String) : [];
    } catch { sources = [...texte.matchAll(/\[([PA]\d+)\]/g)].map((m) => m[1]); }
    const ids = new Set(passages.map((p) => p.id));
    return json({ answer, sources: sources.filter((s) => ids.has(s)), restant: Math.max(MAX_JOUR - pris.data, 0), max: MAX_JOUR, claude: true });
  } catch (e) {
    console.error("[claude]", String((e as any)?.message || e));
    return json({ error: "claude_inactif" }, 500);
  }
});
