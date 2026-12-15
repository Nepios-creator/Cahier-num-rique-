// Edge Function « cn-tfc » : assistant TFC / mémoire / exposé (réservé aux abonnés), système LMD (RDC).
// POST { mode: "plan"|"reformuler"|"expose", sujet?, niveau?, texte?, ton?, lang?, passages?: [{id,label,text}] }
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
const LANGS: Record<string, string> = { fr: "français", ln: "lingala", sw: "swahili", en: "anglais" };
const parse = (raw: string) => JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
const S = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);
const arr = (v: unknown, n: number, m: number) => (Array.isArray(v) ? v : []).map((x) => S(x, m)).filter(Boolean).slice(0, n);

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
    const ai = (system: string, text: string, o: { json?: boolean; max?: number }) =>
      gemini({ uid: user.id, system, parts: [{ text }], json: o.json, max: o.max, temp: 0.2 });
    const b = await req.json();
    const mode = ["plan", "reformuler", "expose"].includes(b.mode) ? String(b.mode) : "";
    if (!mode) return json({ error: "mode_inconnu" }, 400);
    const lang = LANGS[b.lang] ? String(b.lang) : "fr";
    const sujet = S(b.sujet, 300), niveau = S(b.niveau, 80);
    const passages = (Array.isArray(b.passages) ? b.passages : []).slice(0, 26)
      .map((p: any) => ({ id: S(p.id, 12), label: S(p.label, 140), text: S(p.text, 1100) })).filter((p: any) => p.id && p.text);
    const texte = S(b.texte, 6000);
    if (mode === "reformuler" ? texte.length < 20 : (sujet.length < 4)) return json({ error: mode === "reformuler" ? "texte_trop_court" : "sujet_vide" }, 400);
    if (mode === "expose" && !passages.length) return json({ error: "cahier_vide" }, 400);

    const db = admin();
    let n = 0;
    if (!adm) {
      const r = await db.rpc("cn_demande_prendre", { p_user: user.id, p_nb: "tfc", p_max: MAX_PAR_JOUR });
      if (r.error) throw r.error;
      n = r.data;
    }
    if (!adm && n === -1) return json({ error: "limite_atteinte", max: MAX_PAR_JOUR }, 429);
    try {
      const ctx = passages.length ? `NOTES DE L'ÉTUDIANT :\n${passages.map((p: any) => `[${p.id}] ${p.label}\n${p.text}`).join("\n\n")}` : "";
      let out: unknown;
      if (mode === "plan") {
        const sys = `Tu aides un étudiant congolais à structurer son travail de fin d'études dans le système LMD (Licence-Master-Doctorat, RDC). Réponds en ${LANGS[lang]}.
Repères LMD : Licence = L1, L2, L3 (1er cycle), clôturée par le TFC (travail de fin de cycle) en L3 ; Master = M1, M2 (2e cycle), clôturé par le MÉMOIRE de master en M2 ; Doctorat = thèse. L'ancien système (graduat G3 / licence L2) correspond respectivement au TFC (≈ L3) et au mémoire (≈ M2).
Détermine le type de travail d'après le niveau donné (${niveau || "non précisé : suppose un TFC de L3"}) et adapte le plan :
- TFC (L3) : travail surtout descriptif et appliqué ; 2 à 3 chapitres (cadre théorique/conceptuel, présentation du milieu ou de la méthode, résultats et analyse simple) ; ton pédagogique.
- Mémoire de master (M1/M2) : travail de recherche rigoureux ; problématique et hypothèses solides, état de la question approfondi, cadre théorique, méthodologie détaillée (échantillon, outils, analyse), résultats, discussion, limites et perspectives.
- Thèse (doctorat) : contribution originale, revue critique, méthodologie, résultats, discussion et apport scientifique.
Structure congolaise de l'introduction (garde ces rubriques) : choix et intérêt du sujet, état de la question, problématique et hypothèses, méthodes et techniques, délimitation du sujet, subdivision du travail. Puis chapitres, conclusion générale, bibliographie, table des matières.
Appuie-toi sur les NOTES fournies quand elles existent, sans leur faire dire autre chose. N'invente AUCUNE référence, AUCUN auteur, AUCUN chiffre.
Réponds par UN objet JSON : {"plan":[{"titre":string,"sous":[string]}],"conseils":[3 à 5 conseils courts de méthode adaptés au niveau]}`;
        const o = parse(await ai(sys, `SUJET : ${sujet}\n\n${ctx}`, { json: true, max: 2600 }));
        const plan = (Array.isArray(o.plan) ? o.plan : []).slice(0, 14).map((c: any) => ({ titre: S(c.titre, 160), sous: arr(c.sous, 10, 200) })).filter((c: any) => c.titre);
        if (!plan.length) throw new Error("reponse_vide");
        out = { plan, conseils: arr(o.conseils, 6, 240) };
      } else if (mode === "reformuler") {
        const sys = `Tu reformules le texte de l'étudiant en ${LANGS[lang]}, dans un style ${S(b.ton, 30) === "simple" ? "simple et clair" : "académique, sobre et précis"}.
Règles strictes : garde exactement le même sens ; n'ajoute aucune information, aucune référence, aucune citation, aucun chiffre ; conserve les termes techniques et les noms propres ; ne fais pas plus long que l'original de plus d'un quart. Texte brut uniquement, sans commentaire.`;
        const t = S(await ai(sys, texte, { max: 1800 }), 8000);
        if (!t) throw new Error("reponse_vide");
        out = { texte: t };
      } else {
        const sys = `Tu prépares la présentation orale (exposé) d'un étudiant, en ${LANGS[lang]}, À PARTIR DES NOTES fournies et d'elles seules.
Fais 6 à 12 diapositives : titre, introduction/plan, développement (une idée par diapo), conclusion. Chaque diapo : un titre court, 2 à 4 points très courts (pas de phrases longues), et des "notes" d'orateur (2 à 3 phrases à dire à l'oral).
Cite dans "sources" les identifiants des notes réellement utilisées. N'invente rien : si les notes ne couvrent pas un point, ne le traite pas.
Réponds par UN objet JSON : {"slides":[{"titre":string,"points":[string],"notes":string,"sources":[identifiants]}]}`;
        const o = parse(await ai(sys, `SUJET DE L'EXPOSÉ : ${sujet}\n\n${ctx}`, { json: true, max: 3200 }));
        const ids = new Set(passages.map((p: any) => p.id));
        const slides = (Array.isArray(o.slides) ? o.slides : []).slice(0, 14).map((s: any) => ({
          titre: S(s.titre, 120), points: arr(s.points, 5, 180), notes: S(s.notes, 600),
          sources: (Array.isArray(s.sources) ? s.sources : []).map(String).filter((x: string) => ids.has(x)),
        })).filter((s: any) => s.titre);
        if (!slides.length) throw new Error("reponse_vide");
        out = { slides };
      }
      return json({ ...(out as object), restant: adm ? -1 : Math.max(MAX_PAR_JOUR - n, 0), max: adm ? -1 : MAX_PAR_JOUR, illimite: adm });
    } catch (err) {
      if (!adm) await db.rpc("cn_demande_rendre", { p_user: user.id, p_nb: "tfc" });
      throw err;
    }
  } catch (e) {
    const m = String((e as any)?.message || e);
    return json({ error: m === "no_key" ? "no_key" : "erreur", detail: m.slice(0, 200) }, m === "no_key" ? 503 : 500);
  }
});
