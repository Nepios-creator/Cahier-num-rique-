import { createClient } from "jsr:@supabase/supabase-js@2";
import { gemini } from "./cn-gemini.ts";

// Transcription d'un enregistrement (par parties) et résumé fidèle. L'audio n'est JAMAIS stocké.
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-device-id, *",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Max-Age": "86400",
};
const rep = (o: unknown, s = 200) =>
  new Response(JSON.stringify(o), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

const MAX_OCTETS = 40 * 1024 * 1024;

function toBase64(buf: Uint8Array): string {
  let s = "";
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(s);
}
function mimeOf(f: File): string {
  const t = (f.type || "").split(";")[0].toLowerCase();
  const ext = (f.name || "").split(".").pop()?.toLowerCase() || "";
  if (t === "audio/x-m4a" || t === "audio/m4a" || ext === "m4a") return "audio/mp4";
  if (t === "video/webm") return "audio/webm";
  if (t.startsWith("audio/") || t.startsWith("video/")) return t;
  return ({ mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", mp4: "audio/mp4", aac: "audio/aac", flac: "audio/flac" } as Record<string, string>)[ext] || "audio/webm";
}

const SYSTEME = [
  "Tu résumes fidèlement la transcription d'un cours ou d'un enregistrement oral, en français.",
  "Règles strictes : n'ajoute AUCUNE information absente de la transcription ; n'invente ni article de loi, ni chiffre, ni date, ni nom, ni exemple ; ne corrige pas le fond ; ne donne pas ton avis.",
  "Conserve l'ordre des idées, les définitions, les distinctions, les exemples, les noms propres et les chiffres exactement comme dits.",
  "Si un passage est confus, incohérent ou semble mal transcrit, écris-le tel quel avec la mention [passage peu clair] au lieu de le deviner.",
  "Réponds uniquement en HTML simple avec les balises h3, h4, p, ul, ol, li, b, i, br. Pas de markdown, pas de bloc de code.",
  "Structure : un titre h3 par grande idée, puis des puces courtes ; termine par un h3 « Points essentiels » avec les idées clés dites dans l'enregistrement.",
].join("\n");

async function resumer(uid: string, texte: string, titre: string) {
  const PART = 90000;
  const llm = async (contenu: string, max: number) =>
    (await gemini({ uid, system: SYSTEME, parts: [{ text: contenu }], max, temp: 0.1 })).replace(/^\s*```(?:html)?\s*/i, "").replace(/\s*```\s*$/, "");
  const demande = (t: string, note: string) => `${note}\nTitre : ${titre}\n\nTranscription :\n${t}`;
  if (texte.length <= PART) return await llm(demande(texte, "Résume cette transcription."), 3500);
  const parts: string[] = [];
  for (let i = 0; i < texte.length; i += PART) parts.push(texte.slice(i, i + PART));
  const rs = await Promise.all(parts.map((p, i) => llm(demande(p, `Résume cette partie ${i + 1}/${parts.length} de la transcription.`), 3000)));
  return await llm(`Voici les résumés successifs des parties d'un même enregistrement (titre : ${titre}). Fusionne-les en un seul résumé fidèle, dans l'ordre, sans rien ajouter ni retirer d'important :\n\n${rs.join("\n\n")}`, 3500);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    const asked = req.headers.get("Access-Control-Request-Headers");
    return new Response("ok", { headers: { ...cors, "Access-Control-Allow-Headers": (asked ? asked + ", " : "") + cors["Access-Control-Allow-Headers"] } });
  }

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const token = (req.headers.get("Authorization") || "").replace("Bearer ", "");
  const { data: u } = await admin.auth.getUser(token);
  const uid = u?.user?.id;
  if (!uid) return rep({ error: "non_connecte" }, 401);

  const { data: prof } = await admin.from("cn_profils").select("statut").eq("user_id", uid).maybeSingle();
  if (prof?.statut !== "valide") return rep({ error: "non_valide" }, 403);

  try {
    const ct = req.headers.get("content-type") || "";
    if (ct.includes("multipart/form-data")) {
      const fd = await req.formData();
      const f = fd.get("file");
      if (!(f instanceof File) || f.size === 0) return rep({ error: "fichier_absent" }, 400);
      if (f.size > MAX_OCTETS) return rep({ error: "fichier_trop_gros" }, 413);
      const langue = String(fd.get("lang") || "fr").slice(0, 5);
      const data = toBase64(new Uint8Array(await f.arrayBuffer()));
      const text = await gemini({
        uid, max: 16000, temp: 0,
        parts: [
          { inlineData: { mimeType: mimeOf(f), data } },
          { text: `Transcris mot pour mot cet enregistrement (langue principale : ${langue}). Donne uniquement le texte prononcé, avec la ponctuation, sans commentaire, sans horodatage, sans titre. N'invente rien ; un passage inaudible est noté [inaudible].` },
        ],
      });
      return rep({ text });
    }
    const b = await req.json();
    if (b.mode === "resume") {
      const texte = String(b.texte || "").slice(0, 600000);
      if (texte.trim().length < 40) return rep({ error: "texte_trop_court" }, 400);
      const html = await resumer(uid, texte, String(b.titre || "Enregistrement").slice(0, 150));
      return rep({ html });
    }
    return rep({ error: "requete_invalide" }, 400);
  } catch (e) {
    return rep({ error: String((e as Error).message || e) }, 502);
  }
});
