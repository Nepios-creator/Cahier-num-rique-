// Edge Function « cn-fondeka-checkout » : lance un paiement mobile money Fondeka (franc congolais ou dollars).
// Déployée avec verify_jwt=true.
// Formules : m = mensuel (1 mois), t = trimestriel (3 mois), a = annuel (12 mois).
// Secrets : FONDEKA_API_KEY, FONDEKA_BUSINESS_ID.
// Tarifs : base en francs congolais, taux fixe 1 $ = 2250 FC pour le paiement en dollars.
//   Nouveaux clients : 6000 FC / 15000 FC / 52000 FC (1 mois / 3 mois / 1 an).
//   Clients ayant déjà payé avant le 1er décembre 2026 (table cn_tarif_ancien) : anciens prix (4000 FC / 10000 FC / 14 $ = 31500 FC)
//   pour leurs 2 prochains paiements (réabonnements) ; dès le 3e, tarif normal.
// Le montant est fixé ICI : le navigateur ne peut jamais le modifier.
import { admin, cors, getUser, json } from "../_shared/cn-common.ts";

const METHODS_CDF = new Set(["AIRTEL_MONEY_DRC_CDF", "MPESA_DRC_CDF", "ORANGE_MONEY_DRC_CDF"]);
const METHODS_USD = new Set(["AIRTEL_MONEY_DRC", "MPESA_DRC", "ORANGE_MONEY_DRC"]);
const PLANS: Record<string, { months: number }> = {
  m: { months: 1 },
  t: { months: 3 },
  a: { months: 12 },
};

const RATE = 2250; // FC pour 1 $ (fixe)
const PRIX_NOUVEAU: Record<string, number> = { m: 6000, t: 15000, a: 52000 };
const PRIX_ANCIEN: Record<string, number> = { m: 4000, t: 10000, a: 14 * RATE };
const ANCIEN_MAX = 2; // nombre de paiements à l'ancien prix

function amounts(p: string, ancien: boolean): { cdf: number; usd: number } {
  const cdf = (ancien ? PRIX_ANCIEN : PRIX_NOUVEAU)[p];
  return { cdf, usd: Math.ceil((cdf / RATE) * 100) / 100 };
}

/** Ancien client avec encore des paiements à l'ancien prix ? `restant` = nombre d'ancien prix qu'il lui reste. */
async function estAncien(db: ReturnType<typeof admin>, userId: string): Promise<{ ancien: boolean; restant: number }> {
  const { data } = await db.from("cn_tarif_ancien").select("user_id").eq("user_id", userId).maybeSingle();
  if (!data) return { ancien: false, restant: 0 };
  const recent = new Date(Date.now() - 15 * 60_000).toISOString();
  const { count: done } = await db.from("cn_fondeka_payments").select("id", { count: "exact", head: true })
    .eq("user_id", userId).eq("tarif", "ancien").eq("status", "completed");
  const { count: wait } = await db.from("cn_fondeka_payments").select("id", { count: "exact", head: true })
    .eq("user_id", userId).eq("tarif", "ancien").eq("status", "pending").gte("created_at", recent);
  const restant = Math.max(0, ANCIEN_MAX - (done ?? 0) - (wait ?? 0));
  return { ancien: restant > 0, restant };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const user = await getUser(req);
    if (!user) return json({ error: "non_connecte" }, 401);

    const b = await req.json().catch(() => ({}));
    const db = admin();
    const { ancien, restant } = await estAncien(db, user.id);

    // Simple affichage des prix (aucun paiement) : { quote: true }
    if (b.quote === true) {
      const plans: Record<string, unknown> = {};
      for (const k of Object.keys(PLANS)) plans[k] = { months: PLANS[k].months, ...amounts(k, ancien) };
      return json({ rate: RATE, plans, ancien, ancien_restant: restant });
    }

    const key = Deno.env.get("FONDEKA_API_KEY"), biz = Deno.env.get("FONDEKA_BUSINESS_ID");
    const manque: string[] = [];
    if (!key) manque.push("FONDEKA_API_KEY absent");
    if (!biz) manque.push("FONDEKA_BUSINESS_ID absent");
    else if (!/^[1-9][0-9]*$/.test(biz)) manque.push("FONDEKA_BUSINESS_ID invalide (chiffres uniquement attendus)");
    if (manque.length) { console.error("fondeka_non_configure :", manque.join(" ; ")); return json({ error: "fondeka_non_configure" }, 503); }

    const phone = String(b.phone || "").replace(/[\s-]/g, "");   // format international : +243...
    const method = String(b.method || "");                       // nom exact du catalogue Fondeka
    const planKey = String(b.plan || "m");
    const code = String(b.ref_code || "").trim().toUpperCase();   // code ambassadeur, facultatif
    if (!/^\+[1-9][0-9]{7,14}$/.test(phone)) return json({ error: "telephone_invalide" }, 400);
    if (!METHODS_CDF.has(method) && !METHODS_USD.has(method)) return json({ error: "moyen_invalide" }, 400);
    if (!PLANS[planKey]) return json({ error: "formule_invalide" }, 400);
    if (code && !/^[A-Z0-9_-]{2,30}$/.test(code)) return json({ error: "code_invalide" }, 400);

    // Devise et montant déduits du moyen et de la formule, jamais envoyés par le navigateur.
    const cur = METHODS_USD.has(method) ? "USD" : "CDF";
    const am = amounts(planKey, ancien);
    const price = cur === "USD" ? am.usd : am.cdf;
    if (!price) return json({ error: "erreur", detail: "montant" }, 500);

    const since = new Date(Date.now() - 60_000).toISOString();
    const { count } = await db.from("cn_fondeka_payments").select("id", { count: "exact", head: true })
      .eq("user_id", user.id).gte("created_at", since);
    if ((count ?? 0) >= 3) return json({ error: "trop_de_demandes" }, 429);

    const order = "cn-" + crypto.randomUUID().replaceAll("-", "");
    const { data: row, error: e1 } = await db.from("cn_fondeka_payments")
      .insert({
        user_id: user.id, order_reference: order, amount: price, currency: cur,
        months: PLANS[planKey].months, ambassador_code: code || null, phone,
        tarif: ancien ? "ancien" : "nouveau",
      }).select("id").single();
    if (e1 || !row) return json({ error: "erreur", detail: "enregistrement" }, 500);

    const r = await fetch(`https://api.fondeka.com/business-api/v1/businesses/${biz}/collections`, {
      method: "POST",
      headers: { "X-API-Key": key!, "Idempotency-Key": order + ":collection", "Content-Type": "application/json" },
      body: JSON.stringify({
        amount: price, currency: cur, paymentMethodName: method, accountRef: phone,
        orderReference: order, feeApplicationMode: "EXCLUSIVE",
      }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      console.error("fondeka refus", r.status, JSON.stringify(j).slice(0, 300));
      await db.from("cn_fondeka_payments").update({ status: "failed" }).eq("id", row.id).eq("status", "pending");
      return json({ error: "fondeka", http: r.status, detail: String(j?.message || j?.error || "").slice(0, 200) }, 502);
    }
    if (typeof j.fondekaReference === "string") {
      await db.from("cn_fondeka_payments").update({ fondeka_reference: j.fondekaReference }).eq("id", row.id).is("fondeka_reference", null);
    }
    // Le client approuve la demande sur son téléphone ; l'activation vient du webhook.
    return json({ order_reference: order, status: j.status ?? "ACCEPTED", amount: price, currency: cur });
  } catch (e) {
    console.error("checkout erreur", String((e as any)?.message || e).slice(0, 200));
    return json({ error: "erreur", detail: String((e as any)?.message || e).slice(0, 200) }, 500);
  }
});
