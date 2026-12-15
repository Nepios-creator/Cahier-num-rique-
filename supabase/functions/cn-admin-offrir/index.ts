import { createClient } from "jsr:@supabase/supabase-js@2";

// Administrateur : offrir un accès gratuit au Cahier numérique (création d'un compte e-mail + mot de passe, validé d'office).
// Sécurité : réservé aux comptes est_admin = true ET validés, vérifié côté serveur. Aucun mot de passe n'est journalisé ni renvoyé.
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-device-id, *",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Max-Age": "86400",
};
const rep = (o: unknown, s = 200) =>
  new Response(JSON.stringify(o), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const txt = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    const asked = req.headers.get("Access-Control-Request-Headers");
    return new Response("ok", { headers: { ...cors, "Access-Control-Allow-Headers": (asked ? asked + ", " : "") + cors["Access-Control-Allow-Headers"] } });
  }
  if (req.method !== "POST") return rep({ error: "methode" }, 405);

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: u } = token ? await db.auth.getUser(token) : { data: null };
  const uid = u?.user?.id;
  if (!uid) return rep({ error: "non_connecte" }, 401);
  const { data: me } = await db.from("cn_profils").select("statut,est_admin").eq("user_id", uid).maybeSingle();
  if (!me?.est_admin || me.statut !== "valide") return rep({ error: "interdit" }, 403);

  let b: any = {};
  try { b = await req.json(); } catch { /* vide */ }

  async function trouverId(email: string): Promise<string | null> {
    const { data: p } = await db.from("cn_profils").select("user_id").eq("email", email).maybeSingle();
    if (p?.user_id) return p.user_id;
    for (let page = 1; page <= 10; page++) {
      const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
      if (error || !data?.users?.length) break;
      const f = data.users.find((x) => (x.email || "").toLowerCase() === email);
      if (f) return f.id;
      if (data.users.length < 1000) break;
    }
    return null;
  }

  try {
    if (b.action === "creer") {
      const email = txt(b.email, 254).toLowerCase();
      const password = String(b.password ?? "");
      const nom = txt(b.nom, 120), note = txt(b.note, 200);
      const jours = b.jours === "" || b.jours == null ? null : Math.floor(Number(b.jours));
      if (!EMAIL.test(email)) return rep({ error: "email_invalide" }, 400);
      if (jours !== null && (!Number.isFinite(jours) || jours < 1 || jours > 3650)) return rep({ error: "duree_invalide" }, 400);

      // 1) Le compte existe-t-il déjà ? Dans ce cas on offre l'accès sans toucher au mot de passe de la personne.
      let id = await trouverId(email), existait = !!id;
      if (!id) {
        if (password.length < 8 || password.length > 72) return rep({ error: "mot_de_passe_invalide" }, 400);
        const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { offert: true } });
        if (error || !data?.user) {
          const m = String(error?.message || "");
          if (/already|registered|exists/i.test(m)) { id = await trouverId(email); existait = true; }
          if (!id) { console.log("[offrir] createUser", m.slice(0, 120)); return rep({ error: "creation_impossible" }, 500); }
        } else id = data.user.id;
      }

      const { data: cible } = await db.from("cn_profils").select("est_admin").eq("user_id", id).maybeSingle();
      if (cible?.est_admin) return rep({ error: "compte_admin" }, 400);

      // 2) Profil validé (le profil est créé par un déclencheur à l'inscription ; on le crée au besoin).
      const maintenant = new Date().toISOString();
      const { data: maj, error: e1 } = await db.from("cn_profils").update({ statut: "valide", valide_le: maintenant }).eq("user_id", id).eq("est_admin", false).select("user_id");
      if (e1) throw e1;
      if (!maj?.length) {
        const { error: e2 } = await db.from("cn_profils").insert({ user_id: id, email, statut: "valide", valide_le: maintenant });
        if (e2) throw e2;
      }
      // Durée : vide = accès illimité. (Un déclencheur remet acces_jusqu à vide quand valide_le change, d'où cette 2e écriture.)
      const jusqu = jours ? new Date(Date.now() + jours * 86400000).toISOString() : null;
      const { error: e3 } = await db.from("cn_profils").update({ acces_jusqu: jusqu }).eq("user_id", id).eq("est_admin", false);
      if (e3) throw e3;
      await db.from("cn_paiements").update({ statut: "valide" }).eq("user_id", id).eq("statut", "en_attente");
      const { error: e4 } = await db.from("cn_offerts").upsert({ user_id: id, email, nom: nom || null, note: note || null, offert_par: uid, offert_le: maintenant, jusqu, retire_le: null });
      if (e4) throw e4;
      return rep({ ok: true, user_id: id, email, existait, jusqu });
    }

    if (b.action === "liste") {
      const { data: o, error } = await db.from("cn_offerts").select("*").order("offert_le", { ascending: false }).limit(500);
      if (error) throw error;
      const ids = (o || []).map((x) => x.user_id);
      const { data: ps } = ids.length ? await db.from("cn_profils").select("user_id,statut,acces_jusqu").in("user_id", ids) : { data: [] };
      const P: Record<string, any> = {};
      (ps || []).forEach((p: any) => (P[p.user_id] = p));
      return rep({ offerts: (o || []).map((x) => ({ ...x, statut: P[x.user_id]?.statut || "inconnu", acces_jusqu: P[x.user_id]?.acces_jusqu || null })) });
    }

    if (b.action === "retirer" || b.action === "mdp") {
      const id = txt(b.user_id, 64);
      const { data: o } = await db.from("cn_offerts").select("user_id").eq("user_id", id).maybeSingle();
      if (!o) return rep({ error: "non_offert" }, 404);   // limité aux comptes offerts par vous
      if (b.action === "retirer") {
        await db.from("cn_profils").update({ statut: "suspendu" }).eq("user_id", id).eq("est_admin", false);
        await db.from("cn_offerts").update({ retire_le: new Date().toISOString() }).eq("user_id", id);
        return rep({ ok: true });
      }
      const password = String(b.password ?? "");
      if (password.length < 8 || password.length > 72) return rep({ error: "mot_de_passe_invalide" }, 400);
      const { error } = await db.auth.admin.updateUserById(id, { password });
      if (error) return rep({ error: "mdp_impossible" }, 500);
      return rep({ ok: true });
    }

    return rep({ error: "action_inconnue" }, 400);
  } catch (e) {
    console.log("[offrir] erreur", String((e as Error)?.message || e).slice(0, 200));
    return rep({ error: "erreur" }, 500);
  }
});
