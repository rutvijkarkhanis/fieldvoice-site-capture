// Web Push written out from the standards: RFC 8291 (encryption), RFC 8188 (aes128gcm) and RFC 8292 (the sender's signature). No packages.
const enc = new TextEncoder();
export const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const join = (...p: Uint8Array[]) => { const o = new Uint8Array(p.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of p) { o.set(x, i); i += x.length; } return o; };
const P256 = { name: "ECDH", namedCurve: "P-256" } as const;
const derive = async (salt: Uint8Array, key: Uint8Array, info: Uint8Array, len: number) =>
  new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: salt as BufferSource, info: info as BufferSource }, await crypto.subtle.importKey("raw", key as BufferSource, "HKDF", false, ["deriveBits"]), len * 8));

export type Device = { id: string; endpoint: string; p256dh: string; auth: string };
export type Keys = { public: string; private: string };

/** The message, readable only by that one device. */
export async function seal(text: string, d: Pick<Device, "p256dh" | "auth">, fixed?: { pair: CryptoKeyPair; salt: Uint8Array }): Promise<Uint8Array> {
  const pair = fixed?.pair ?? (await crypto.subtle.generateKey(P256, true, ["deriveBits"])) as CryptoKeyPair, salt = fixed?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const theirs = unb64(d.p256dh), ours = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: await crypto.subtle.importKey("raw", theirs as BufferSource, P256, false, []) }, pair.privateKey, 256));
  const ikm = await derive(unb64(d.auth), shared, join(enc.encode("WebPush: info\0"), theirs, ours), 32);
  const cek = await derive(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16), nonce = await derive(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce as BufferSource }, await crypto.subtle.importKey("raw", cek as BufferSource, "AES-GCM", false, ["encrypt"]), join(enc.encode(text), new Uint8Array([2])) as BufferSource));
  return join(salt, new Uint8Array([0, 0, 16, 0, ours.length]), ours, body);
}

export async function newKeys(): Promise<Keys> {
  const p = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  return { public: b64(new Uint8Array(await crypto.subtle.exportKey("raw", p.publicKey))), private: (await crypto.subtle.exportKey("jwk", p.privateKey)).d! };
}
/** Says who is sending, to that device's push service only, for the next twelve hours. */
export async function signature(endpoint: string, k: Keys, now = Date.now()): Promise<string> {
  const pub = unb64(k.public), key = await crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", x: b64(pub.slice(1, 33)), y: b64(pub.slice(33)), d: k.private }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const part = (o: unknown) => b64(enc.encode(JSON.stringify(o))), head = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 43200, sub: "https://crm.cunstruct.com" })}`;
  return `vapid t=${head}.${b64(new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(head))))}, k=${k.public}`;
}

/** Sends to one device. `gone`: that device no longer takes notifications and can be forgotten. */
export async function send(d: Device, text: string, k: Keys, go: typeof fetch = fetch): Promise<{ gone: boolean; error: string | null }> {
  try {
    const r = await go(d.endpoint, { method: "POST", redirect: "manual", signal: AbortSignal.timeout(10_000), headers: { Authorization: await signature(d.endpoint, k), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "3600", Urgency: "high" }, body: (await seal(text, d)) as BodyInit });
    const said = r.ok ? "" : (await r.text()).slice(0, 120);
    return { gone: r.status === 404 || r.status === 410, error: r.ok ? null : `${r.status} ${said}`.trim() };
  } catch (e) { return { gone: false, error: String((e as Error).message ?? e).slice(0, 160) }; }
}
