// Edge Function « cn-langue » : résumé ou explication d'un cours en lingala, swahili, anglais (ou français). Autonome.
// POST { mode: "resume"|"simple", lang: "fr"|"ln"|"sw"|"en", titre?, texte, vocab? }  ->  { texte }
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
  const mm = env("MISTRAL_MODEL") || "mistral-small-latest";
  keyList("MISTRAL_API_KEY", ["MISTRAL_API_KEYS"]).forEach((k) => tries.push({ id: "m:" + k, run: () => oai("https://api.mistral.ai/v1/chat/completions", mm, !!o.json)(k) }));
  const size = sys.length + user.length;      // les petits fournisseurs refusent (413) les très longs textes : on ne les sollicite pas pour rien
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

// STRICT = false : correctif IA seul (secours des fournisseurs, messages calmes). Passer à true quand le SQL « profil + quota commun » est exécuté
// et que la nouvelle version de l'application est en ligne : active alors la règle RDC, la faculté/niveau obligatoires et le plafond de 10 par jour.
const STRICT = false;
const MAX_PAR_JOUR = 10;   // plafond commun à toutes les fonctions IA (compté en base, reset à 5h30 heure de Kinshasa)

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
async function hasPremium(uid: string): Promise<boolean> {
  const { data } = await admin().rpc("cn_has_premium_access", { uid });
  return data === true;
}
// Erreurs du fournisseur d'IA : l'étudiant reçoit un message calme (le détail technique n'est visible que par l'administrateur, côté application).
const isIaErr = (m: string) => /^(mistral|groq|google|cloudflare)_|ia_indisponible|reponse_vide|json_invalide/.test(m);
const failJson = (e: unknown) => {
  const m = String((e as Error)?.message || e);
  if (m === "no_key") return json({ error: "no_key" }, 503);
  if (isIaErr(m)) return json({ error: "ia_indisponible", detail: m.slice(0, 200) }, 503);
  return json({ error: "erreur", detail: m.slice(0, 200) }, 500);
};

const LANGS: Record<string, string> = { fr: "français", ln: "lingala", sw: "swahili", en: "anglais" };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  let reserved = 0, uid = "";
  try {
    const user = await getUser(req);
    if (!user) return json({ error: "non_connecte" }, 401);
    uid = user.id;
    const pr = await profil(uid);
    if (!pr.admin && !pr.valide) return json({ error: "non_valide" }, 403);
    if (STRICT && !pr.admin && !pr.rdc) return json({ error: "hors_rdc" }, 403);
    if (STRICT && !pr.admin && (!pr.faculte || !pr.niveau)) return json({ error: "profil_requis" }, 403);
    if (!pr.admin && !(await hasPremium(uid))) return json({ error: "premium_required" }, 402);
    const b = await req.json();
    const lang = LANGS[b.lang] ? String(b.lang) : "fr";
    const texte = String(b.texte || "").trim().slice(0, 14000);
    if (texte.length < 80) return json({ error: "texte_trop_court" }, 400);
    const vocab = String(b.vocab || "").slice(0, 800);
    const simple = b.mode === "simple";
    if (STRICT && !pr.admin) {
      if ((await quota(uid, 1)) === -1) return json({ error: "limite", restant: 0, max: MAX_PAR_JOUR }, 429);
      reserved = 1;
    }
    const sys = `Tu aides un étudiant congolais (RDC, système LMD${pr.faculte ? `, faculté : ${pr.faculte}` : ""}${pr.niveau ? `, niveau : ${pr.niveau}` : ""}) à réviser. À partir du TEXTE du cours fourni (et de lui seul, sans rien inventer), ${simple ? "explique-le simplement, comme à un camarade, avec des mots courts et un exemple tiré du texte" : "rédige un résumé fidèle et structuré (idées clés en courts paragraphes ou tirets)"}.
Rédige en ${LANGS[lang]}. Conserve entre parenthèses les termes techniques d'origine (médicaux, juridiques) lorsque la traduction n'est pas courante.${vocab ? `\nTermes du cours à respecter tels quels : ${vocab}` : ""}
Si tu n'es pas sûr d'une tournure en ${LANGS[lang]}, préfère une phrase simple et claire plutôt qu'une traduction approximative. Texte brut uniquement.`;
    const out = await mistral(sys, `TITRE : ${String(b.titre || "").slice(0, 120)}\n\nTEXTE :\n${texte}`, { max: 1800 });
    const t = String(out || "").trim();
    if (!t) throw new Error("reponse_vide");
    return json({ texte: t });
  } catch (e) {
    if (reserved) { try { await quota(uid, -1); } catch { /* ignore */ } }
    return failJson(e);
  }
});
