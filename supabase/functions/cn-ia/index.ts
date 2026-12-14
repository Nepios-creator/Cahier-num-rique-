import { createClient } from "jsr:@supabase/supabase-js@2";
import { gemini } from "./cn-gemini.ts";
import {
  blocContexte, briefTexte, consigneComplete, consigneLecon, contexte, paysValide, parseBrief, SYS_BRIEF, systemPrompt,
  type Ctx,
} from "./cn-ctx.ts";

const MAX_PAR_JOUR = 10;
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-device-id",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Max-Age": "86400",
};
const rep = (o: unknown, s = 200) =>
  new Response(JSON.stringify(o), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

async function ia(uid: string, system: string, user: string, max: number, temp = 0.3) {
  const t = await gemini({ uid, system, parts: [{ text: user }], max, temp });
  return t.replace(/^\s*```(?:html)?\s*/i, "").replace(/\s*```\s*$/, "");
}

async function wikipedia(q: string, limit = 3, chars = 1200) {
  try {
    const u = "https://fr.wikipedia.org/w/api.php?action=query&generator=search&gsrlimit=" + limit +
      "&prop=extracts&exintro=1&explaintext=1&exchars=" + chars + "&format=json&gsrsearch=" + encodeURIComponent(q);
    const j = await (await fetch(u, { signal: AbortSignal.timeout(6000) })).json();
    return Object.values(j.query?.pages || {}).map((p: any) => `# ${p.title}\n${p.extract || ""}`).join("\n\n");
  } catch { return ""; }
}

async function sources(c: Ctx, lecon: boolean): Promise<string> {
  const q = c.recherche;
  if (!q) return "";
  const [gen, loc] = await Promise.all([
    wikipedia(q, lecon ? 3 : 2, lecon ? 3000 : 1200),
    c.pays ? wikipedia(`${q} ${c.pays.replace(/\s*\([^)]*\)/g, "").trim()}`, lecon ? 3 : 2, lecon ? 2500 : 1200) : Promise.resolve(""),
  ]);
  const parts: string[] = [];
  if (loc) parts.push(`Résultats liés à ${c.pays} :\n${loc}`);
  if (gen) parts.push(`Résultats généraux (peuvent concerner un autre pays) :\n${gen}`);
  return parts.join("\n\n");
}

async function analyse(uid: string, user: string): Promise<string> {
  try {
    return briefTexte(parseBrief(await gemini({ uid, system: SYS_BRIEF, parts: [{ text: user }], max: 700, temp: 0.1, json: true })));
  } catch { return ""; }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    const asked = req.headers.get("Access-Control-Request-Headers");
    return new Response("ok", { headers: { ...cors, "Access-Control-Allow-Headers": (asked ? asked + ", " : "") + cors["Access-Control-Allow-Headers"] } });
  }

  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const token = (req.headers.get("Authorization") || "").replace("Bearer ", "");
  const { data: u } = await admin.auth.getUser(token);
  const uid = u?.user?.id;
  if (!uid) return rep({ error: "non_connecte" }, 401);

  const { data: prof } = await admin.from("cn_profils").select("statut,pays").eq("user_id", uid).maybeSingle();
  if (prof?.statut !== "valide") return rep({ error: "non_valide" }, 403);
  const pays = paysValide(prof?.pays);

  let b: any = {};
  try { b = await req.json(); } catch { /* vide */ }
  const cut = (s: unknown, n: number) => String(s || "").slice(0, n);
  const q = cut(b.q, 200), cours = cut(b.cours, 120), chap = cut(b.chap, 200), sujet = cut(b.sujet, 200);
  const struct = b.mode === "structure";
  const notes = cut(b.notes, struct ? 12000 : 8000), lecon = b.mode === "lecon";

  if (struct && notes.trim().length < 20) return rep({ error: "texte_trop_court" }, 400);
  if (!struct && !pays) return rep({ error: "pays_requis" }, 400);

  const { data: restant, error: eq } = await admin.rpc("cn_ia_consommer", { p_user: uid, p_max: MAX_PAR_JOUR });
  if (eq) return rep({ error: "quota_indisponible" }, 500);
  if (restant < 0) return rep({ error: "limite" }, 429);

  try {
    if (struct) {
      const sys = [
        "Tu es un assistant de mise en forme de notes de cours. On te donne des notes écrites en désordre : tu les RESTRUCTURES sans rien inventer.",
        "Règles : 1) détecte le sujet général (h3) et les parties / sous-parties (h3, h4) ; 2) regroupe les idées du même thème, même si elles sont dispersées ;",
        "3) transforme les énumérations en listes (ul pour des points, ol pour des étapes ou un ordre) ; 4) mets en gras (b) les termes clés et les définitions ;",
        "5) n'ajoute AUCUNE information, exemple ou explication absents des notes ; ne supprime aucune idée ; ne change pas le sens ;",
        "6) conserve exactement les chiffres, dates, noms, formules et citations ; corrige seulement l'orthographe et la ponctuation évidentes ;",
        "7) garde la langue des notes. Réponds uniquement en HTML simple avec les balises h3, h4, p, ul, ol, li, b, i, br. Pas de markdown, pas de commentaire, pas de bloc de code.",
      ].join("\n");
      const text = await ia(uid, sys, "NOTES EN DÉSORDRE :\n" + notes, 5000, 0.1);
      return rep({ text, web: false, restant });
    }

    const ctx = contexte({ code: pays, cours, chap, sujet, q, notes });
    const contexteTxt = blocContexte(ctx);
    const [wiki, brief] = await Promise.all([
      sources(ctx, lecon),
      analyse(uid, `${contexteTxt}\n\nNOTES DE L'ÉTUDIANT :\n${notes || "(vides)"}`),
    ]);
    const consigne = lecon ? consigneLecon(brief) : consigneComplete(brief);
    const user = `${consigne}\n\n${contexteTxt}\n\nNotes de l'étudiant :\n${notes || "(vides)"}\n\nSources Wikipédia :\n${wiki || "(aucune)"}`;
    const text = await ia(uid, systemPrompt(ctx), user, lecon ? 5500 : 1800);
    return rep({ text, web: !!wiki, restant });
  } catch (e) {
    await admin.rpc("cn_ia_rembourser", { p_user: uid });
    return rep({ error: String((e as Error).message || e) }, 502);
  }
});
