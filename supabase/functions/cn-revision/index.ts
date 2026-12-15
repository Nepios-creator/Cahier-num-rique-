// Edge Function « cn-revision » : révision hebdomadaire par matière (résumé concis + quiz d'auto-évaluation).
// Autonome (collable dans l'éditeur Supabase). Rien n'est conservé côté serveur : le résultat est gardé sur le téléphone.
// POST { matieres: [{ id, nom, items: [{ l: étiquette, t: texte }] }] }  ->  { matieres: [{ id, nom, resume[], retenir, quiz[] }], restant, max }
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

const MAX_PAR_JOUR = 10;
const S = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);

async function profil(uid: string) {
  const db = admin();
  const { data } = await db.from("cn_profils").select("statut,est_admin").eq("user_id", uid).maybeSingle();
  const { data: e } = await db.from("cn_profil_etude").select("faculte,niveau,rdc_ok").eq("user_id", uid).maybeSingle();
  return { admin: data?.est_admin === true, valide: data?.statut === "valide", faculte: String(e?.faculte || ""), niveau: String(e?.niveau || ""), rdc: e?.rdc_ok === true };
}
async function quota(uid: string, delta: number): Promise<number> {
  const { data, error } = await admin().rpc("cn_carnet_quota", { p_user: uid, p_key: "ia", p_delta: delta, p_max: MAX_PAR_JOUR });
  if (error) return 999;
  return typeof data === "number" ? data : 999;
}

const REV_SYS = `Tu es un professeur d'université congolais, sage et très rigoureux. Tu prépares la RÉVISION HEBDOMADAIRE d'un étudiant pour UNE SEULE matière, à partir exclusivement de ses notes, de ses notes complémentaires et de ses audios transcrits de la semaine (passages numérotés). Tu ne fais appel à aucune autre matière et tu n'inventes rien : si les notes sont minces ou ambiguës, reste prudent et général.
Adapte le vocabulaire et la profondeur à la faculté et au niveau LMD indiqués, et au contexte de la RDC.
Réponds par UN objet JSON :
{"resume":["point essentiel 1","point essentiel 2", ...],"retenir":"la phrase ou formule à ne pas oublier cette semaine","quiz":[{"q":"question","choix":["A","B","C","D"],"bonne":0,"explication":"pourquoi, en une ou deux phrases"}]}
RÉSUMÉ : concis pour l'assimilation (6 à 10 points courts, chacun une idée complète et fidèle aux notes, en phrases simples ; définitions exactes, distinctions, conditions, exemples cités par l'étudiant). Pas de Markdown.
QUIZ : 5 à 8 questions à choix multiples (4 choix, une seule bonne réponse, "bonne" = indice 0 à 3), qui testent la compréhension et pas seulement la mémoire, variées (définition, application, distinction, cause/conséquence), réponses vérifiables dans les notes, mauvaises réponses plausibles. Mélange la position de la bonne réponse. Si le matériel est très court, fais moins de questions plutôt que d'en inventer.`;

type Item = { l: string; t: string };
type Mat = { id: string; nom: string; items: Item[] };

async function revoir(m: Mat, ctx: string) {
  let used = 0;
  const parts: string[] = [];
  for (const it of m.items) { if (used + it.t.length > 14000) break; parts.push(`[${it.l}]\n${it.t}`); used += it.t.length; }
  const raw = await mistral(REV_SYS, `${ctx}\nMATIÈRE : ${m.nom}\n\nMATÉRIEL DE LA SEMAINE :\n${parts.join("\n\n")}`, { json: true, max: 4500, temp: 0.3 });
  const o = parseJson(raw);
  const resume = (Array.isArray(o.resume) ? o.resume : []).map((x: unknown) => S(x, 500)).filter((x: string) => x.length > 8).slice(0, 12);
  const quiz = (Array.isArray(o.quiz) ? o.quiz : []).map((q: any) => {
    const choix = (Array.isArray(q?.choix) ? q.choix : []).map((c: unknown) => S(c, 220)).filter(Boolean).slice(0, 4);
    const bonne = Number(q?.bonne);
    return { q: S(q?.q, 400), choix, bonne, explication: S(q?.explication, 400) };
  }).filter((q: any) => q.q && q.choix.length === 4 && Number.isInteger(q.bonne) && q.bonne >= 0 && q.bonne < 4).slice(0, 8);
  if (!resume.length && !quiz.length) throw new Error("revision_vide");
  return { id: m.id, nom: m.nom, resume, retenir: S(o.retenir, 400), quiz };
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
    const mats: Mat[] = (Array.isArray(b.matieres) ? b.matieres : []).slice(0, 10).map((m: any) => ({
      id: S(m?.id, 60), nom: S(m?.nom, 120),
      items: (Array.isArray(m?.items) ? m.items : []).slice(0, 60).map((x: any) => ({ l: S(x?.l, 120), t: S(x?.t, 3000) })).filter((x: Item) => x.t.length > 20),
    })).filter((m: Mat) => m.id && m.nom && m.items.length);
    if (!mats.length) return json({ error: "semaine_vide" }, 400);
    let restant = 999;
    if (!p.admin) {
      restant = await quota(uid, 1);          // une révision hebdomadaire = 1 utilisation, quel que soit le nombre de matières
      if (restant === -1) return json({ error: "limite", restant: 0, max: MAX_PAR_JOUR }, 429);
      reserved = 1;
    }
    const ctx = `Pays : République démocratique du Congo (système LMD)\nFaculté de l'étudiant : ${p.faculte || "—"}\nNiveau : ${p.niveau || "—"}`;
    // Chaque matière est traitée dans un appel séparé : aucun mélange possible entre cours.
    const res = await Promise.all(mats.map((m) => revoir(m, ctx).catch((e) => ({ id: m.id, nom: m.nom, erreur: String((e as Error)?.message || e).slice(0, 80) }))));
    if (!res.some((r: any) => !r.erreur)) throw new Error((res[0] as any)?.erreur || "revision_vide");
    return json({ matieres: res, restant: p.admin ? null : restant, max: MAX_PAR_JOUR });
  } catch (e) {
    if (reserved) { try { await quota(uid, -1); } catch { /* ignore */ } }
    const m = String((e as Error)?.message || e);
    return json({ error: m }, m === "semaine_vide" ? 400 : 500);
  }
});
