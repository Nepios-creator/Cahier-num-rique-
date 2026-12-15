import { generateVapid, sendPush, type Vapid } from './webpush.ts';

const SB = Deno.env.get('SUPABASE_URL')!, KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const SUBJECT = 'https://nepios-creator.github.io/Cahier-num-rique-/';
const H = { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' };
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'content-type, authorization, apikey, x-client-info', 'Access-Control-Allow-Methods': 'POST, GET, OPTIONS' };
const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, 'Content-Type': 'application/json' } });

async function rest(path: string, init: RequestInit = {}) {
  const r = await fetch(SB + '/rest/v1/' + path, { ...init, headers: { ...H, ...((init.headers as Record<string, string>) || {}) } });
  const t = await r.text();
  if (!r.ok) throw new Error(path.split('?')[0] + ' ' + r.status + ' ' + t.slice(0, 200));
  return t ? JSON.parse(t) : null;
}

async function cfg(): Promise<{ cron_secret: string; vapid: Vapid }> {
  const r = (await rest('cn_push_cfg?id=eq.1&select=cron_secret,vapid'))[0];
  if (!r) throw new Error('configuration absente');
  if (!r.vapid) {
    const v = await generateVapid();
    // n'écrit que si personne n'a généré entre-temps
    const up = await rest('cn_push_cfg?id=eq.1&vapid=is.null', { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ vapid: v }) });
    if (up && up.length) r.vapid = v; else return await cfg();
  }
  return r;
}

async function tick() {
  const c = await cfg(), now = Date.now();
  const iso = (t: number) => new Date(t).toISOString();
  // ménage : rappels envoyés > 2 jours, ou jamais envoyés et périmés > 1 jour
  await rest('cn_push_rappels?sent_at=lt.' + iso(now - 2 * 864e5), { method: 'DELETE' }).catch(() => {});
  await rest('cn_push_rappels?sent_at=is.null&send_at=lt.' + iso(now - 864e5), { method: 'DELETE' }).catch(() => {});
  const due = await rest('cn_push_rappels?sent_at=is.null&send_at=lte.' + iso(now) + '&send_at=gt.' + iso(now - 864e5) + '&order=send_at.asc&limit=100&select=user_id,rid,titre,corps');
  let sent = 0, failed = 0, gone = 0;
  const subsBy: Record<string, { endpoint: string; p256dh: string; auth: string }[]> = {};
  for (const d of due || []) {
    // réserve le rappel (évite un double envoi si deux passages se chevauchent)
    const claim = await rest('cn_push_rappels?user_id=eq.' + d.user_id + '&rid=eq.' + encodeURIComponent(d.rid) + '&sent_at=is.null', { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ sent_at: iso(Date.now()) }) });
    if (!claim || !claim.length) continue;
    if (!subsBy[d.user_id]) subsBy[d.user_id] = await rest('cn_push_subs?user_id=eq.' + d.user_id + '&select=endpoint,p256dh,auth');
    const payload = JSON.stringify({ t: d.titre, b: d.corps || '', id: d.rid });
    await Promise.all(subsBy[d.user_id].map(async (s) => {
      try {
        const r = await sendPush(s, payload, c.vapid, SUBJECT);
        if (r.status === 404 || r.status === 410) { gone++; await rest('cn_push_subs?endpoint=eq.' + encodeURIComponent(s.endpoint), { method: 'DELETE' }).catch(() => {}); }
        else if (r.ok) sent++; else { failed++; console.log('push refusé', r.status, (await r.text()).slice(0, 120)); }
      } catch (e) { failed++; console.log('push erreur', String(e).slice(0, 160)); }
    }));
  }
  return { due: (due || []).length, sent, failed, gone };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  try {
    const a = new URL(req.url).searchParams.get('a') || (req.method === 'POST' ? (await req.json().catch(() => ({}))).a : '');
    if (a === 'pubkey') return json({ pub: (await cfg()).vapid.pub });
    if (a === 'tick') {
      const c = await cfg();
      if (req.headers.get('x-cron') !== c.cron_secret) return json({ error: 'non autorisé' }, 401);
      return json(await tick());
    }
    return json({ error: 'action inconnue' }, 400);
  } catch (e) { console.log(String(e)); return json({ error: 'erreur serveur' }, 500); }
});
