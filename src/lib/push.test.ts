import { expect, it } from "vitest";
import { b64, newKeys, seal, send, signature, unb64 } from "../../supabase/functions/crm-push/push";
const P = { name: "ECDH", namedCurve: "P-256" };
it("encrypts exactly as the example in RFC 8291", async () => {
  const pub = "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8", q = unb64(pub), jwk = { kty: "EC", crv: "P-256", x: b64(q.slice(1, 33)), y: b64(q.slice(33)) };
  const pair = { publicKey: await crypto.subtle.importKey("jwk", jwk, P, true, []), privateKey: await crypto.subtle.importKey("jwk", { ...jwk, d: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw" }, P, true, ["deriveBits"]) } as CryptoKeyPair;
  const out = await seal("When I grow up, I want to be a watermelon", { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" }, { pair, salt: unb64("DGv6ra1nlYgDCS1FRnbzlw") });
  expect(b64(out)).toBe("DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
});
it("the signature names the push service and checks out against the public key", async () => {
  const k = await newKeys(), s = await signature("https://web.push.apple.com/abc", k, 1e12), [, t, key] = s.match(/^vapid t=(.+), k=(.+)$/)!, [h, c, sig] = t.split("."); expect(key).toBe(k.public);
  expect(JSON.parse(new TextDecoder().decode(unb64(c)))).toEqual({ aud: "https://web.push.apple.com", exp: 1e9 + 43200, sub: "https://crm.cunstruct.com" });
  const pub = await crypto.subtle.importKey("raw", unb64(k.public) as BufferSource, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  expect(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pub, unb64(sig) as BufferSource, new TextEncoder().encode(`${h}.${c}`))).toBe(true);
});
it("a phone that has gone is told apart from a passing failure", async () => {
  const k = await newKeys(), d = { id: "1", endpoint: "https://web.push.apple.com/abc", p256dh: (await newKeys()).public, auth: "BTBZMqHH6r4Tts7J_aSIgg" }, as = (r: Response | Error) => send(d, "x", k, (async () => { if (r instanceof Error) throw r; return r; }) as any);
  expect(await as(new Response(null, { status: 201 }))).toEqual({ gone: false, error: null }); expect(await as(new Response("gone", { status: 410 }))).toMatchObject({ gone: true }); expect(await as(new Response("busy", { status: 503 }))).toEqual({ gone: false, error: "503 busy" }); expect(await as(new Error("no network"))).toEqual({ gone: false, error: "no network" });
});
