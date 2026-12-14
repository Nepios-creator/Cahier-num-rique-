// Routeur Gemini : rotation rapide entre toutes les clés (coffre Supabase + secrets existants). Comptes démo : jamais les clés du coffre.
import { createClient } from "jsr:@supabase/supabase-js@2";

const MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-flash-lite-latest"];
export type Part = { text: string } | { inlineData: { mimeType: string; data: string } };
export type Ask = { uid: string; system?: string; parts: Part[]; max?: number; temp?: number; json?: boolean };

const cache = new Map<string, { at: number; keys: string[] }>();
const cool = new Map<string, number>();
let turn = Math.floor(Math.random() * 1000);

async function keysFor(uid: string): Promise<string[]> {
  const c = cache.get(uid);
  if (c && Date.now() - c.at < 300_000) return c.keys;
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data, error } = await db.rpc("cn_gemini_cles", { p_user: uid });
  if (error) console.error("[gemini] coffre", error.message);
  const out: string[] = [];
  const add = (v: unknown) => { const k = String(v ?? "").trim(); if (k && !out.includes(k)) out.push(k); };
  (data || []).forEach(add);
  for (const b of ["GOOGLE_API_KEY", "GEMINI_API_KEY"]) {
    add(Deno.env.get(b));
    for (let i = 2; i <= 10; i++) add(Deno.env.get(`${b}_${i}`));
  }
  (Deno.env.get("GOOGLE_API_KEYS") || "").split(",").forEach(add);
  if (!error) cache.set(uid, { at: Date.now(), keys: out });
  return out;
}

function jsonOk(t: string): boolean {
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  try { JSON.parse(t.slice(a, b + 1)); return true; } catch { return false; }
}

export async function gemini(o: Ask): Promise<string> {
  const keys = await keysFor(o.uid);
  if (!keys.length) throw new Error("no_key");
  const start = turn++ % keys.length;
  const t0 = Date.now();
  const body = JSON.stringify({
    ...(o.system ? { systemInstruction: { parts: [{ text: o.system }] } } : {}),
    contents: [{ role: "user", parts: o.parts }],
    generationConfig: { temperature: o.temp ?? 0.3, maxOutputTokens: Math.min(65000, (o.max ?? 6000) + 1500), ...(o.json ? { responseMimeType: "application/json" } : {}) },
  });
  // Les requêtes avec audio ou image disposent d'un délai plus long.
  const perTry = o.parts.some((p) => "inlineData" in p) ? 90_000 : 60_000;
  let last = "reseau";
  for (const model of MODELS) {
    const order = keys.map((_, i) => keys[(start + i) % keys.length]);
    const busy = (k: string) => (cool.get(model + k) || 0) > Date.now() ? 1 : 0;
    order.sort((a, b) => busy(a) - busy(b));
    let bad = 0;
    for (const key of order) {
      const left = 130_000 - (Date.now() - t0);
      if (left < 5000) throw new Error("google_" + last);
      let r: Response;
      try {
        r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key }, body,
          signal: AbortSignal.timeout(Math.min(perTry, left)),
        });
      } catch { last = "reseau"; continue; }
      if (r.ok) {
        const j = await r.json().catch(() => null);
        const text = (j?.candidates?.[0]?.content?.parts || []).filter((p: any) => !p.thought).map((p: any) => String(p.text ?? "")).join("").trim();
        if (text && (!o.json || jsonOk(text))) return text;
        last = "vide";
        if (++bad >= 2) break;
        continue;
      }
      const msg = (await r.text().catch(() => "")).slice(0, 900);
      last = String(r.status);
      console.error("[gemini]", model, r.status, msg.slice(0, 160).replace(/\s+/g, " "));
      if (r.status === 429) cool.set(model + key, Date.now() + (/PerDay/i.test(msg) ? 3_600_000 : 45_000));
      else if (r.status === 401 || r.status === 403 || /API.?key/i.test(msg)) cool.set(model + key, Date.now() + 600_000);
      else if (r.status === 404 || r.status === 400) break;
    }
  }
  throw new Error("google_" + last);
}
