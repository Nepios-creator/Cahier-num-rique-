// Web Push (RFC 8030 + 8291 aes128gcm + VAPID RFC 8292) en WebCrypto pur.
const enc = new TextEncoder();
export const b64u = (b: Uint8Array): string => {
  let s = ''; for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
export const unb64u = (s: string): Uint8Array => {
  s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '=';
  const bin = atob(s), u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
};
const cat = (...a: Uint8Array[]): Uint8Array => {
  const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let p = 0;
  for (const x of a) { o.set(x, p); p += x.length; } return o;
};
export type Vapid = { d: string; x: string; y: string; pub: string };
export type Sub = { endpoint: string; p256dh: string; auth: string };

export async function generateVapid(): Promise<Vapid> {
  const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const j = await crypto.subtle.exportKey('jwk', (k as CryptoKeyPair).privateKey);
  return { d: j.d!, x: j.x!, y: j.y!, pub: b64u(cat(Uint8Array.of(4), unb64u(j.x!), unb64u(j.y!))) };
}

export async function vapidHeader(endpoint: string, v: Vapid, subject: string): Promise<string> {
  const aud = new URL(endpoint).origin;
  const head = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject })));
  const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', d: v.d, x: v.x, y: v.y, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(head + '.' + body)));
  return 'vapid t=' + head + '.' + body + '.' + b64u(sig) + ', k=' + v.pub;
}

const hkdf = async (salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, len: number): Promise<Uint8Array> => {
  const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, len * 8));
};

// `eph` et `salt` ne servent qu'aux tests (vecteur RFC 8291).
export async function encryptPayload(plain: Uint8Array, p256dh: string, auth: string, eph?: { priv: JsonWebKey; pub: Uint8Array }, salt?: Uint8Array): Promise<Uint8Array> {
  const ua = unb64u(p256dh), authSecret = unb64u(auth);
  if (ua.length !== 65 || ua[0] !== 4) throw new Error('clé p256dh invalide');
  let asPriv: CryptoKey, asPub: Uint8Array;
  if (eph) { asPriv = await crypto.subtle.importKey('jwk', eph.priv, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']); asPub = eph.pub; }
  else {
    const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
    asPriv = kp.privateKey; asPub = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  }
  const uaKey = await crypto.subtle.importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, asPriv, 256));
  const ikm = await hkdf(authSecret, ecdh, cat(enc.encode('WebPush: info\0'), ua, asPub), 32);
  salt = salt || crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, cat(plain, Uint8Array.of(2))));
  return cat(salt, Uint8Array.of(0, 0, 16, 0), Uint8Array.of(asPub.length), asPub, ct);
}

export async function sendPush(sub: Sub, payload: string, v: Vapid, subject: string, ttl = 86400): Promise<Response> {
  const body = await encryptPayload(enc.encode(payload), sub.p256dh, sub.auth);
  return await fetch(sub.endpoint, {
    method: 'POST',
    headers: { Authorization: await vapidHeader(sub.endpoint, v, subject), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(ttl), Urgency: 'high' },
    body,
  });
}
