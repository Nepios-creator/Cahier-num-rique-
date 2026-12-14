// cn-ctx.ts — Contexte pédagogique de « compléter les notes » et « leçon complète » :
// pays d'étude (obligatoire), nom du cours, chapitre / sous-titre (seulement s'ils sont parlants), consignes adaptatives.
// Fonctions pures (aucune dépendance Deno) pour pouvoir les tester.

const PAYS_FIX: Record<string, string> = {
  CD: "République démocratique du Congo (RDC)",
  CG: "Congo-Brazzaville (République du Congo)",
  CI: "Côte d’Ivoire",
  MM: "Myanmar (Birmanie)",
  XK: "Kosovo",
};

/** Code pays valide (2 lettres majuscules) ou chaîne vide. */
export function paysValide(c: unknown): string {
  const s = String(c ?? "").trim().toUpperCase();
  return /^[A-Z]{2}$/.test(s) ? s : "";
}

/** Nom français du pays à partir du code ISO. */
export function paysNom(code: string): string {
  const c = paysValide(code);
  if (!c) return "";
  if (PAYS_FIX[c]) return PAYS_FIX[c];
  try {
    const n = new Intl.DisplayNames(["fr"], { type: "region" }).of(c);
    if (n && n !== c) return n;
  } catch { /* ignore */ }
  return c;
}

const MOTS = new Set([
  "chapitre", "chapitres", "chap", "chapter", "cours", "partie", "part", "section", "lecon", "lecons", "unite", "unites",
  "theme", "themes", "module", "seance", "page", "pages", "titre", "sujet", "note", "notes", "cahier", "matiere", "classe",
  "semestre", "trimestre", "td", "tp", "cm", "exercice", "exercices", "mon", "ma", "nouveau", "nouvelle", "sans", "untitled",
  "new", "de", "du", "n", "no", "num", "numero",
]);
function estNum(t: string): boolean {
  return /^\d{1,3}$/.test(t) ||
    /^(?=[ivxlcdm]+$)m{0,3}(cm|cd|d?c{0,3})(xc|xl|l?x{0,3})(ix|iv|v?i{0,3})$/.test(t) ||
    /^[a-z]$/.test(t);
}

/** Renvoie le texte s'il est parlant ; chaîne vide s'il est vide ou générique (« Chapitre 1 », « Partie II », « Notes »…). */
export function utile(s: unknown): string {
  const t = String(s ?? "").replace(/\s+/g, " ").trim();
  if (t.length < 3) return "";
  const toks = t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/).filter(Boolean);
  if (!toks.length) return "";
  if (toks.every((w) => MOTS.has(w) || estNum(w))) return "";
  return t;
}

export interface Ctx {
  code: string;
  pays: string;
  cours: string;
  chap: string;
  sujet: string;
  /** Sujet lisible pour le prompt */
  sujetTxt: string;
  /** Requête de recherche (Wikipédia) */
  recherche: string;
}

const premiereLigne = (notes: string) =>
  String(notes || "").split(/\n|\.\s/).map((x) => x.trim()).find((x) => x.length >= 8)?.slice(0, 100) || "";

export function contexte(a: { code: unknown; cours: unknown; chap: unknown; sujet: unknown; q: unknown; notes: string }): Ctx {
  const code = paysValide(a.code);
  const cours = utile(a.cours), chap = utile(a.chap), sujet = utile(a.sujet);
  const q = String(a.q ?? "").replace(/\s+/g, " ").trim();
  const titre = [chap, sujet].filter(Boolean).join(" — ");
  const sujetTxt = q || titre || cours || premiereLigne(a.notes);
  const recherche = q || [chap, sujet].filter(Boolean).join(" ") || cours || premiereLigne(a.notes);
  return { code, pays: paysNom(code), cours, chap, sujet, sujetTxt, recherche };
}

/** Consignes communes (système) : le pays oriente le FOND (discrètement), exactitude, HTML simple. */
export function systemPrompt(c: Ctx): string {
  const P = c.pays;
  return [
    "Tu es un enseignant expérimenté et un assistant pédagogique pour étudiants. Tu écris en français, uniquement en HTML simple avec les balises h3, h4, p, ul, ol, li, b, i, br. Pas de markdown, pas de bloc de code, pas de phrase d'annonce (« Voici… »), pas de formule de politesse finale.",
    "",
    `CONTEXTE IMPÉRATIF — PAYS D'ÉTUDE : ${P}. Ce pays détermine le CONTENU de ce que tu écris, jamais une formule répétée.`,
    "1) Contenu : tout doit correspondre à ce qui est enseigné et en vigueur dans ce pays pour cette matière : droit et institutions, organisation administrative et judiciaire, textes et codes, histoire, géographie, économie et monnaie, santé, programmes, noms d'institutions, exemples, cas pratiques, unités, usages professionnels. Utilise directement les textes, institutions, termes et exemples de ce pays, comme le ferait le cours d'un enseignant de ce pays.",
    "2) Ne te base JAMAIS par défaut sur la France ni sur un autre pays, et ne présente jamais comme valable pour l'étudiant la règle d'un autre système. Si une notion diffère d'un pays à l'autre (droit, procédure, fiscalité, organisation de l'État…), expose celle du pays de l'étudiant.",
    `3) NATUREL — IMPÉRATIF : n'écris pas « en ${P} », « dans ce pays », « selon le droit de ${P} », « chez nous » à chaque phrase, à chaque partie ou à chaque exemple. Le pays se ressent dans le fond (textes, institutions, exemples, vocabulaire), pas dans des formules qui se répètent. Nomme le pays seulement quand cela apporte quelque chose : distinguer clairement de ce qui se fait ailleurs, faire une comparaison utile, préciser qu'un point est propre à ce pays ou à son programme. Au total : une mention, deux au plus, pour une note ; trois à cinq pour une longue leçon, et seulement là où elles servent.`,
    "4) Matières à contenu universel (mathématiques, physique, chimie, biologie, informatique, langues, comptabilité générale…) : traite-les librement, en adaptant exemples, unités et cadres normatifs au pays, sans le répéter et sans jamais contredire ce qui y est enseigné.",
    "5) Si un programme officiel national ou un référentiel de ce pays existe pour ce cours et ce niveau et que tu le connais avec certitude, appuie-toi dessus (découpage, notions au programme, terminologie) sans le citer à chaque paragraphe. Sinon, n'en invente pas.",
    "6) N'invente jamais un article de loi, un numéro de texte, une date, un chiffre, un nom ou une citation. Si tu n'es pas certain d'un point précis, signale-le brièvement, une seule fois et là où c'est nécessaire (« à vérifier dans le texte officiel »), au lieu de le répéter.",
    "7) Les sources Wikipédia fournies peuvent décrire un autre pays (souvent la France) : n'en retiens que ce qui est universel ou valable pour le pays de l'étudiant, et ignore le reste sans le mentionner.",
    "",
    "Reste dans le cadre du cours et du chapitre indiqués quand ils sont fournis. Ne répète jamais telles quelles les informations de ce prompt dans ta réponse.",
  ].join("\n");
}

/** Bloc de contexte (message utilisateur). Le chapitre et le sous-titre ne sont cités que s'ils sont parlants. */
export function blocContexte(c: Ctx): string {
  const l = [
    "CONTEXTE DE L'ÉTUDIANT",
    `Pays d'étude : ${c.pays}`,
    `Nom du cours (nom du cahier) : ${c.cours || "non précisé (déduis la matière à partir des notes)"}`,
  ];
  if (c.chap) l.push(`Titre du chapitre : ${c.chap}`);
  if (c.sujet) l.push(`Sous-titre : ${c.sujet}`);
  if (!c.chap && !c.sujet) l.push("Chapitre / sous-titre : non renseignés ou non informatifs : déduis le sujet exact à partir des notes et du nom du cours.");
  l.push(`Sujet à traiter : ${c.sujetTxt || "à déduire des notes"}`);
  return l.join("\n");
}

export const SYS_BRIEF = [
  "Tu es un directeur d'études qui analyse des notes de cours pour décider comment les compléter.",
  "Réponds par UN objet JSON, sans autre texte :",
  '{"sujet":string (le vrai sujet traité),"type_contenu":string (cours théorique, définitions, procédure, cas pratique, calculs, chronologie, comparaison, vocabulaire, plan, brouillon…),',
  '"niveau":string (lycée, licence, master, professionnel… ou "indéterminé"),"deja_couvert":[string],"manque":[string] (ce qui manque réellement, par ordre d\'importance, 0 à 8 éléments ; liste vide si les notes sont déjà complètes),',
  '"erreurs":[string] (erreurs ou imprécisions dans les notes, éventuellement vide),"portee":"courte"|"moyenne"|"large" (étendue du développement que mérite ce sujet),',
  '"forme_recommandee":string (structure et éléments les plus utiles pour CE contenu, en une ou deux phrases),',
  '"specificites_pays":[string] (points qui dépendent du pays de l\'étudiant et doivent suivre son système national)}.',
  "Ne rien inventer : appuie-toi sur les notes, le nom du cours, le chapitre (s'ils sont fournis) et le pays.",
].join("\n");

export function parseBrief(t: string): Record<string, unknown> | null {
  const s = String(t || "").replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "").trim();
  const essais = [s];
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a >= 0 && b > a) essais.push(s.slice(a, b + 1));
  for (const x of essais) {
    try {
      const o = JSON.parse(x);
      if (o && typeof o === "object" && !Array.isArray(o)) return o as Record<string, unknown>;
    } catch { /* suivant */ }
  }
  return null;
}

const liste = (v: unknown, n = 8) =>
  (Array.isArray(v) ? v : []).map((x) => String(x ?? "").trim().slice(0, 240)).filter(Boolean).slice(0, n);

/** Texte de l'analyse préalable à injecter dans le prompt (ou chaîne vide). */
export function briefTexte(b: Record<string, unknown> | null): string {
  if (!b) return "";
  const l: string[] = [];
  const s = (k: string) => String(b[k] ?? "").trim().slice(0, 300);
  if (s("sujet")) l.push(`Sujet réel : ${s("sujet")}`);
  if (s("type_contenu")) l.push(`Type de contenu : ${s("type_contenu")}`);
  if (s("niveau")) l.push(`Niveau estimé : ${s("niveau")}`);
  const dc = liste(b.deja_couvert), mq = liste(b.manque), er = liste(b.erreurs), sp = liste(b.specificites_pays);
  if (dc.length) l.push("Déjà couvert par l'étudiant : " + dc.join(" ; "));
  l.push(mq.length ? "Ce qui manque réellement : " + mq.join(" ; ") : "Ce qui manque réellement : peu de choses (notes déjà assez complètes) : reste bref et ciblé.");
  if (er.length) l.push("Erreurs ou imprécisions à corriger : " + er.join(" ; "));
  if (["courte", "moyenne", "large"].includes(s("portee"))) l.push(`Étendue du développement qu'il mérite : ${s("portee")}`);
  if (s("forme_recommandee")) l.push(`Forme recommandée : ${s("forme_recommandee")}`);
  if (sp.length) l.push(`Points dépendant du pays : ${sp.join(" ; ")}`);
  return l.join("\n");
}

export function consigneComplete(brief: string): string {
  return [
    "MISSION : compléter les notes de l'étudiant avec ce qui leur manque réellement, sans répéter ce qu'elles contiennent déjà.",
    "Lis d'abord ces notes comme un bon professeur : de quel type de contenu s'agit-il (définitions, énumération, cours théorique, procédure, cas pratique, calculs, chronologie, comparaison, vocabulaire…) ? Qu'a-t-il déjà couvert et à quel niveau ? Qu'est-ce qui est survolé, incomplet, ambigu ou faux ? Quelle forme servira le mieux CE contenu-là ?",
    "FORME : aucun plan fixe ni modèle imposé. Choisis la structure et la longueur que ce contenu exige : quelques lignes ciblées si les notes sont presque complètes ; un développement plus long si une notion centrale est à peine abordée. Utilise seulement les éléments utiles ici : définition précise, conditions, étapes numérotées, liste de points, distinction entre notions voisines, exemple concret ou chiffré, formule, cas pratique, mise en garde, lien avec le reste du chapitre. Varie le style selon le besoin ; pas de titres décoratifs, pas d'introduction générique, pas de remplissage.",
    "Si les notes contiennent une erreur ou une imprécision, corrige-la clairement (« Précision : … »). Si une notion est incomplète dans les notes, complète-la à sa place logique.",
    "Le pays de l'étudiant oriente le contenu en silence : ne le nomme que lorsque c'est réellement utile (précision, comparaison), jamais comme formule répétée.",
    "Longueur indicative : de quelques phrases à environ 700 mots, selon le besoin réel.",
    brief ? "\nANALYSE PRÉALABLE DES NOTES (à exploiter, sans la recopier) :\n" + brief : "",
  ].filter(Boolean).join("\n");
}

export function consigneLecon(brief: string): string {
  return [
    "MISSION : rédiger la leçon complète que méritent ces notes, comme un enseignant qui prépare un cours que l'étudiant pourra réviser seul.",
    "Commence par décider : quel est le vrai sujet, quelle étendue il mérite (courte si la notion est simple, plusieurs parties et davantage de pages si le sujet est vaste ou central dans le cours), quels prérequis, quelle progression pédagogique convient, quels exemples, cas ou exercices sont pertinents pour cette matière et pour le pays de l'étudiant.",
    "Pars des notes : reprends ses idées, corrige-les si besoin, puis développe et enrichis avec ce qui manque.",
    "FORME : aucun plan imposé ; le plan découle du contenu. Tu peux utiliser, selon l'utilité et seulement si cela sert ce sujet : mise en situation ou enjeux, définitions précises (termes clés en gras), développement en parties et sous-parties (h3, h4), conditions, étapes ou procédures, classifications, exemples et cas pratiques expliqués, comparaisons et distinctions, erreurs fréquentes, résumé des points à retenir, quelques questions d'auto-évaluation avec réponses courtes. Ne mets pas ces rubriques par réflexe : une leçon de calcul, de droit, d'histoire ou de médecine n'a pas la même ossature.",
    "Le pays de l'étudiant oriente le contenu en silence : ne le nomme que lorsque c'est réellement utile (précision, comparaison), jamais comme formule répétée.",
    "Longueur : proportionnelle au sujet, en général entre 600 et 2200 mots. Chaque paragraphe doit apporter une information utile : pas de généralités vagues, pas de remplissage.",
    brief ? "\nANALYSE PRÉALABLE DES NOTES (à exploiter, sans la recopier) :\n" + brief : "",
  ].filter(Boolean).join("\n");
}
