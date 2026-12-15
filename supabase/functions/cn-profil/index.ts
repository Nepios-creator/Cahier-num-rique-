// Edge Function « cn-profil » : profil d'étude (faculté + niveau LMD) et règle « RDC uniquement ». Autonome (collable dans l'éditeur Supabase).
// POST { action: "geo" }            -> { pays }                 (pays déduit de l'adresse IP ; null si inconnu)
// POST { action: "get" }            -> { faculte, niveau, rdc, admin, complet, pays }
// POST { action: "set", faculte, niveau } -> idem ; refuse (403 hors_rdc) un compte non enregistré en RDC qui se trouve hors RDC.
import { createClient } from "jsr:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });
const admin = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
async function getUser(req: Request) {
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error } = await admin().auth.getUser(token);
  return error || !data.user ? null : data.user;
}
const NIVEAUX = ["L1", "L2", "L3", "M1", "M2", "D1", "D2", "D3"];

async function geo(req: Request): Promise<string | null> {
  const h = (req.headers.get("cf-ipcountry") || "").toUpperCase();
  if (/^[A-Z]{2}$/.test(h) && h !== "XX" && h !== "T1") return h;
  const ip = (req.headers.get("x-forwarded-for") || req.headers.get("x-real-ip") || "").split(",")[0].trim();
  if (!ip) return null;
  try {
    const r = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}?fields=success,country_code`, { signal: AbortSignal.timeout(3500) });
    const j = await r.json();
    return j?.success && /^[A-Z]{2}$/.test(j.country_code || "") ? j.country_code : null;
  } catch { return null; }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const b = await req.json().catch(() => ({}));
    const pays = await geo(req);
    if (b.action === "geo") return json({ pays });
    const user = await getUser(req);
    if (!user) return json({ error: "non_connecte" }, 401);
    const db = admin();
    const { data: pr } = await db.from("cn_profils").select("est_admin").eq("user_id", user.id).maybeSingle();
    const isAdmin = pr?.est_admin === true;
    const { data: row } = await db.from("cn_profil_etude").select("faculte,niveau,rdc_ok").eq("user_id", user.id).maybeSingle();
    let faculte = String(row?.faculte || ""), niveau = String(row?.niveau || ""), rdc = row?.rdc_ok === true || isAdmin;

    if (b.action === "set") {
      faculte = String(b.faculte || "").replace(/\s+/g, " ").trim().slice(0, 90);
      niveau = String(b.niveau || "").toUpperCase().trim();
      if (faculte.length < 2) return json({ error: "faculte_vide" }, 400);
      if (!NIVEAUX.includes(niveau)) return json({ error: "niveau_invalide" }, 400);
      if (!rdc && pays && pays !== "CD") return json({ error: "hors_rdc", pays }, 403);
      rdc = rdc || pays === "CD" || pays === null;      // pays inconnu (réseau, VPN) : on ne bloque pas un étudiant sur un doute
      const { error } = await db.from("cn_profil_etude").upsert({ user_id: user.id, faculte, niveau, rdc_ok: rdc, maj: new Date().toISOString() });
      if (error) throw error;
      try { await db.from("cn_profils").update({ pays: "CD" }).eq("user_id", user.id); } catch { /* compatibilité avec les anciennes fonctions qui lisent le pays */ }
    } else if (b.action !== "get") return json({ error: "action_inconnue" }, 400);

    return json({ faculte, niveau, rdc, admin: isAdmin, complet: !!(faculte && niveau), pays });
  } catch (e) {
    return json({ error: "erreur", detail: String((e as Error)?.message || e).slice(0, 160) }, 500);
  }
});
