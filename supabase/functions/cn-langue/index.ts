// Edge Function « cn-langue » : résumé ou explication d'un cours en lingala, swahili, anglais (ou français).
// POST { mode: "resume"|"simple", lang: "fr"|"ln"|"sw"|"en", titre?, texte, vocab? }  ->  { texte }
import { createClient } from "jsr:@supabase/supabase-js@2";
import { gemini } from "./cn-gemini.ts";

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
const STRICT = false;
const MAX_PAR_JOUR = 10;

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
const failJson = (e: unknown) => {
  const m = String((e as Error)?.message || e);
  if (m === "no_key") return json({ error: "no_key" }, 503);
  if (/^google_|reponse_vide/.test(m)) return json({ error: "ia_indisponible", detail: m.slice(0, 200) }, 503);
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
    const sys = `Tu aides un étudiant congolais (RDC, système LMD${pr.faculte ? `, faculté : ${pr.faculte}` : ""}${pr.niveau ? `, niveau : ${pr.niveau}` : ""}) à réviser. À partir du TEXTE du cours fourni (et de lui seul, sans rien inventer), ${simple ? "explique-le simplement, comme à un camarade, avec des mots courts et un exemple tiré du texte" : "rédige un résumé fidèle et structuré (idées clés en courts paragraphes ou tirets)"}.\nRédige en ${LANGS[lang]}. Conserve entre parenthèses les termes techniques d'origine (médicaux, juridiques) lorsque la traduction n'est pas courante.${vocab ? `\nTermes du cours à respecter tels quels : ${vocab}` : ""}\nSi tu n'es pas sûr d'une tournure en ${LANGS[lang]}, préfère une phrase simple et claire plutôt qu'une traduction approximative. Texte brut uniquement.`;
    const t = await gemini({ uid, system: sys, parts: [{ text: `TITRE : ${String(b.titre || "").slice(0, 120)}\n\nTEXTE :\n${texte}` }], max: 1800 });
    return json({ texte: t });
  } catch (e) {
    if (reserved) { try { await quota(uid, -1); } catch { /* ignore */ } }
    return failJson(e);
  }
});
