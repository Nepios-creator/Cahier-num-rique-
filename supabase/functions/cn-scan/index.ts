import { createClient } from "jsr:@supabase/supabase-js@2";
import { gemini } from "./cn-gemini.ts";

// Lecture fidèle d'un document photographié : transcription par vision, consigne stricte (rien d'ajouté).
const MAX_PAGES_JOUR = 30, MAX_PAR_APPEL = 6, MAX_IMG = 4_500_000;
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-device-id, *",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Max-Age": "86400",
};
const rep = (o: unknown, s = 200) =>
  new Response(JSON.stringify(o), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

const VISION = `Transcris fidèlement ce document imprimé en Markdown.
Règles : reproduis EXACTEMENT le texte visible, mot pour mot, dans l'ordre de lecture ; ne résume pas, n'ajoute rien, ne complète pas, ne corrige pas le contenu.
Titres : # pour le grand titre, ## pour un titre de section, ### pour un sous-titre, selon leur taille réelle dans le document.
Listes à puces ou numérotées comme dans le document ; gras et italique seulement s'ils sont visibles. Joins les lignes d'un même paragraphe.
Mot illisible : [illisible]. Aucun commentaire, aucun bloc de code, aucun astérisque décoratif.`;

const tidy = (s: string) => s
  .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
  .replace(/^```[a-z]*\s*|```\s*$/gim, "")
  .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    const asked = req.headers.get("Access-Control-Request-Headers");
    return new Response("ok", { headers: { ...cors, "Access-Control-Allow-Headers": (asked ? asked + ", " : "") + cors["Access-Control-Allow-Headers"] } });
  }
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: u } = await admin.auth.getUser(token);
  const uid = u?.user?.id;
  if (!uid) return rep({ error: "non_connecte" }, 401);
  const { data: prof } = await admin.from("cn_profils").select("statut").eq("user_id", uid).maybeSingle();
  if (prof?.statut !== "valide") return rep({ error: "non_valide" }, 403);

  let b: any = {};
  try { b = await req.json(); } catch { /* vide */ }
  const imgs: string[] = Array.isArray(b.images) ? b.images.map(String) : [];
  if (!imgs.length) return rep({ error: "image_manquante" }, 400);
  if (imgs.length > MAX_PAR_APPEL) return rep({ error: "trop_de_pages" }, 400);
  if (imgs.some((s) => !/^data:image\/(jpeg|png|webp);base64,/.test(s) || s.length > MAX_IMG)) return rep({ error: "image_invalide" }, 400);

  const { data: restant, error: eq } = await admin.rpc("cn_scan_consommer", { p_user: uid, p_max: MAX_PAGES_JOUR, p_n: imgs.length });
  if (eq) return rep({ error: "quota_indisponible" }, 500);
  if (restant < 0) return rep({ error: "limite", max: MAX_PAGES_JOUR }, 429);

  try {
    const pages = await Promise.all(imgs.map(async (img) => {
      const comma = img.indexOf(",");
      const mimeType = img.slice(5, img.indexOf(";"));
      return tidy(await gemini({ uid, max: 6000, temp: 0, parts: [{ text: VISION }, { inlineData: { mimeType, data: img.slice(comma + 1) } }] }));
    }));
    return rep({ pages, restant, max: MAX_PAGES_JOUR });
  } catch (e) {
    await admin.rpc("cn_scan_rembourser", { p_user: uid, p_n: imgs.length });
    return rep({ error: String((e as Error).message || e).slice(0, 160) }, 502);
  }
});
