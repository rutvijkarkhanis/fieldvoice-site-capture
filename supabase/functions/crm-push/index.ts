// Phone notifications for crm.cunstruct.com. GET: the public key a phone needs to sign up. POST: called only by the database's own
// reminder timer, which proves itself with a secret kept in Vault. Deployed with verify_jwt off for that reason.
import { newKeys, send, type Device, type Keys } from "./push.ts";

const url = Deno.env.get("SUPABASE_URL")!, service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const head = { "Access-Control-Allow-Origin": "https://crm.cunstruct.com", "Access-Control-Allow-Headers": "apikey, authorization, content-type", "Content-Type": "application/json", Vary: "Origin" };
const say = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: head });
async function db(fn: string, args: object) {
  const r = await fetch(`${url}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: service, Authorization: `Bearer ${service}`, "Content-Type": "application/json" }, body: JSON.stringify(args) });
  if (!r.ok) throw new Error(`${fn}: ${r.status}`);
  const t = await r.text(); return t ? JSON.parse(t) : null;
}

Deno.serve(async (q) => {
  if (q.method === "OPTIONS") return new Response(null, { status: 204, headers: head });
  try {
    if (q.method === "GET") return say({ key: (await db("push_public", {})) ?? (await db("push_public", { fresh: await newKeys() })) });
    if (q.method !== "POST") return say({ error: "no" }, 405);
    const b = await q.json().catch(() => null);
    const job = b?.who ? ((await db("push_job", { secret: q.headers.get("x-crm-push") ?? "", who: b.who })) as { keys: Keys | null; devices: Device[] } | null) : null;
    if (!job) return say({ error: "no" }, 404);
    if (!job.keys) return say({ error: "no keys yet" }, 409);
    const text = JSON.stringify({ title: String(b.title ?? "").slice(0, 120), body: String(b.body ?? "").slice(0, 600), path: String(b.path ?? "/"), tag: String(b.tag ?? "crm") });
    const done = await Promise.all(job.devices.map(async (d) => { const r = await send(d, text, job.keys!); await db("push_done", { device: d.id, gone: r.gone, error: r.error }); return r.error; }));
    return say({ sent: done.filter((x) => !x).length, failed: done.filter(Boolean).length });
  } catch (e) { console.error(String((e as Error).message)); return say({ error: "something went wrong" }, 500); }
});
