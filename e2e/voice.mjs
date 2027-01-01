// The voice flow in a phone-sized browser. Supabase and the phone's speech service are stand-ins: no real lead is read or written.
// Run: npm run build && node e2e/voice.mjs   (SHOTS=<folder> saves pictures)
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { preview } from "vite";
const { chromium, devices } = createRequire(import.meta.url)("playwright");

const server = await preview({ preview: { port: 4188, strictPort: true } }), APP = "http://localhost:4188";
const USER = { id: "11111111-1111-4111-8111-111111111111", aud: "authenticated", role: "authenticated", email: "t@example.test", app_metadata: {}, user_metadata: {} };
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const ago = (n) => new Date(Date.now() - n * 864e5).toISOString();
const lead = (id, x) => ({ id, owner_id: USER.id, site_name: "Site", contact_name: null, architect_name: null, contact_phone: null, status: "New", priority: "Warm", created_at: ago(9), updated_at: ago(9), ...x });
const db = {
  leads: [lead("l1", { site_name: "Gupta House", contact_name: "Vikas Gupta", contact_phone: "9123456789", status: "Quotation Sent" }), lead("l2", { site_name: "Quiet Villa", contact_name: "Mr Anil Rao", contact_phone: "98111 22334", status: "Qualified" }), lead("l3", { site_name: "Won Tower", status: "Converted" })],
  followups: [{ id: "f1", lead_id: "l1", due_date: day(-2), due_time: null, reminder_notes: "Ask about quotation", status: "Pending" }], activities: [], lead_products: [], photos: [], lead_edit_history: [], profiles: [], user_roles: [],
};
let fail = null, keep = false, n = 0; const calls = [];
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url"), exp = Math.floor(Date.now() / 1000) + 36000;
const session = { access_token: `${b64({ alg: "HS256" })}.${b64({ sub: USER.id, exp })}.x`, refresh_token: "r", token_type: "bearer", expires_in: 36000, expires_at: exp, user: USER };

const browser = await chromium.launch(), ctx = await browser.newContext({ ...devices["iPhone 13"] }), page = await ctx.newPage();
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await ctx.route(/wa\.me/, (r) => r.fulfill({ body: "WhatsApp" }));
await ctx.route(/supabase\.co/, async (r) => {
  const q = r.request(), u = new URL(q.url()), head = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "*" };
  if (q.method() === "OPTIONS") return r.fulfill({ status: 204, headers: head });
  if (u.pathname.startsWith("/auth/")) return r.fulfill({ status: 200, headers: head, json: USER });
  const t = u.pathname.split("/").pop(); if (!db[t]) return r.fulfill({ status: 404, headers: head, json: { message: `no ${t}` } });
  if (fail === `${q.method()} ${t}`) { if (!keep) fail = null; return r.fulfill({ status: 500, headers: head, json: { message: "database is resting" } }); }
  const test = (x) => [...u.searchParams].every(([k, v]) => { const m = v.match(/^(eq|lte|in|neq)\.(.*)$/); if (!m || k === "or") return true; const val = String(x[k]); return m[1] === "eq" ? val === m[2] : m[1] === "neq" ? val !== m[2] : m[1] === "lte" ? val <= m[2] : m[2].slice(1, -1).split(",").map((s) => s.replace(/"/g, "")).includes(val); });
  const or = u.searchParams.get("or"), like = or && or.slice(1, -1).split(",").map((s) => { const [k, , ...v] = s.split("."); return [k, new RegExp(v.join(".").split("%").filter(Boolean).join(".*"), "i")]; });
  let rows = db[t].filter(test).filter((x) => !like || like.some(([k, re]) => re.test(x[k] ?? "")));
  if (q.method() === "POST") { const b = [q.postDataJSON()].flat().map((x) => ({ id: `n${++n}`, created_at: new Date().toISOString(), ...(t === "followups" ? { status: "Pending" } : {}), ...x })); db[t].push(...b); calls.push([t, b]); rows = b; }
  if (q.method() === "PATCH") { rows.forEach((x) => Object.assign(x, q.postDataJSON())); calls.push([t, q.postDataJSON()]); }
  if (t === "followups") rows = rows.map((f) => ({ ...f, leads: db.leads.find((l) => l.id === f.lead_id) }));
  const one = (q.headers().accept ?? "").includes("pgrst.object");
  return r.fulfill({ status: 200, headers: { ...head, "content-range": `0-${Math.max(0, rows.length - 1)}/${rows.length}` }, json: q.method() === "HEAD" ? undefined : one ? rows[0] : rows });
});
await ctx.addInitScript(([s]) => {
  for (const ref of ["gkzjnnvgfwrfqquucdjt", "dkgjsobfljqoggalivzt"]) localStorage.setItem(`sb-${ref}-auth-token`, s);
  window.SpeechRecognition = window.webkitSpeechRecognition = class { start() { if (window.denied) { setTimeout(() => { this.onerror({ error: "service-not-allowed" }); this.onend(); }); return; } window.mic = this; } stop() { setTimeout(() => this.onend?.()); } abort() {} };
  window.say = (...parts) => window.mic.onresult({ resultIndex: parts.length - 1, results: parts.map((t) => Object.assign([{ transcript: t }], { isFinal: true })) });
}, [JSON.stringify(session)]);
const say = async (...t) => { await page.evaluate((x) => window.say(...x), t); };
const shot = async (x) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${x}.png`, fullPage: false }); };
const fits = async (w) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${w}: sideways scrolling`);
const ok = (x) => console.log("PASS", x), mic = (x) => page.getByRole("button", { name: x }), said = page.getByLabel("What you said");
page.setDefaultTimeout(8000);

try {
  await page.goto(APP); await page.getByText("Speak a lead").first().waitFor(); await page.getByText("To follow up", { exact: true }).waitFor(); await fits("home"); await shot("1-home");
  await page.getByRole("link", { name: /New visit/ }).click();

  await mic(/Speak the lead/).click(); await mic(/Listening/).waitFor();
  await say("visited Sharma Residence in Sector 45 Gurgaon met Rahul Sharma the contractor mobile 98765 43210", "they're at plaster stage needs 500 bags of white cement hot lead follow up tomorrow");
  const got = page.getByLabel("Understood"); await got.getByText("Sharma Residence").waitFor();
  for (const x of ["Rahul Sharma", "9876543210", "Plaster", "White Cement", "Hot", "500 bags of white cement"]) await got.getByText(x, { exact: true }).first().waitFor();
  await fits("add"); await shot("2-speak"); ok("speaking fills the lead while you talk");
  await mic(/Listening/).click(); await mic(/Tap to add more/).click(); await say("budget 20 lakh"); await got.getByText("₹20,00,000").waitFor(); await got.getByText("Sharma Residence").waitFor(); await mic(/Listening/).click(); ok("a second tap adds to what was said");
  const site = page.locator("label", { hasText: "Site name" }).locator("..").locator("input"); await site.fill("Sharma Villa"); await said.fill((await said.inputValue()) + " three floors"); assert.equal(await site.inputValue(), "Sharma Villa"); await got.getByText("3", { exact: true }).waitFor(); ok("a correction by hand is not overwritten by voice");
  await page.reload(); await got.getByText("Sharma Villa").waitFor(); assert.match(await said.inputValue(), /three floors/); ok("words and corrections survive a reload");
  fail = "POST leads"; await page.getByRole("button", { name: "Save Lead" }).click(); await page.getByText("database is resting").waitFor(); await got.getByText("Sharma Villa").waitFor(); assert.equal(db.leads.length, 3); ok("a failed save keeps everything on the page");
  await page.getByRole("button", { name: "Save Lead" }).click(); await page.waitForURL(/leads\/n/);
  const L = db.leads.at(-1); assert.deepEqual([L.site_name, L.contact_name, L.contractor_name, L.contact_phone, L.stage, L.priority, L.estimated_budget, L.num_floors, L.lead_type, L.site_address], ["Sharma Villa", "Rahul Sharma", "Rahul Sharma", "9876543210", "Plaster", "Hot", 2000000, 3, "Field Visit", "Sector 45 Gurgaon"]);
  assert.equal(db.lead_products.at(-1).product, "White Cement"); assert.equal(db.followups.at(-1).due_date, day(1)); assert.match(db.activities.at(-1).transcript, /budget 20 lakh/); ok("saved once, with product, follow-up date and the full words");

  await page.goto(APP + "/add"); assert.equal(await said.inputValue(), ""); await mic(/Speak the lead/).click(); await say("spoke to Vikas Gupta 9123456789 he placed the order follow up next week"); await mic(/Listening/).click();
  await page.getByRole("button", { name: /Update Gupta House/ }).click(); await page.waitForURL(/leads\/l1/);
  const ch = page.getByLabel("Changes"); await ch.getByText("Converted").waitFor(); await shot("3-update"); await fits("lead");
  assert.equal(db.leads.length, 4); fail = "POST activities"; await page.getByRole("button", { name: "Save update" }).click(); await page.getByText("Not saved: database is resting").waitFor(); assert.match(await said.inputValue(), /placed the order/);
  await page.getByRole("button", { name: "Save update" }).click(); await page.getByText("Update saved").waitFor();
  assert.equal(db.leads[0].status, "Converted"); assert.equal(db.followups.filter((f) => f.lead_id === "l1" && f.due_date === day(7)).length, 1); assert.equal(db.followups[0].status, "Completed"); ok("words about a known person become an update on that lead, the old follow-up closes, a retry adds nothing twice");
  await said.fill("quotation sent call him on Monday"); await ch.getByLabel(/Status/).uncheck(); await page.getByRole("button", { name: "Save update" }).click(); await page.getByLabel("Changes").waitFor({ state: "detached" }); assert.equal(db.leads[0].status, "Converted"); ok("an unticked change is not saved");

  db.followups.push({ id: "f2", lead_id: "l1", due_date: day(-1), due_time: null, reminder_notes: null, status: "Pending" }); db.activities = db.activities.filter((a) => a.lead_id !== "l2");
  await page.goto(APP + "/followups"); await page.getByText("1 day late").waitFor(); await fits("follow-ups"); await shot("4-followups");
  await page.getByRole("tab", { name: "Going quiet (1)" }).click(); await page.getByText("9 days since last contact").waitFor(); assert.equal(await page.getByText("Won Tower").count(), 0); ok("due and quiet lists; finished leads are left alone");
  await page.getByRole("button", { name: "WhatsApp Quiet Villa" }).click(); await page.getByRole("textbox", { name: "Message" }).fill("Hi Anil, any update?"); await shot("5-message");
  const link = page.getByRole("link", { name: "Open WhatsApp" }); assert.equal(await link.getAttribute("href"), "https://wa.me/919811122334?text=Hi%20Anil%2C%20any%20update%3F");
  const before = calls.length; const [pop] = await Promise.all([ctx.waitForEvent("page"), link.click()]); await pop.close(); await page.getByText("Did you send the message to Mr Anil Rao?").waitFor(); assert.equal(calls.length, before); await page.reload(); await page.getByRole("button", { name: "Yes, sent" }).click(); await page.getByText("Logged").waitFor();
  assert.equal(db.activities.at(-1).activity_type, "WhatsApp sent"); assert.equal(db.followups.at(-1).due_date, day(4)); await page.getByRole("tab", { name: "Going quiet (0)" }).waitFor(); ok("WhatsApp message is logged only after 'Yes, sent', and the next date is set");

  await page.goto(APP + "/add"); await page.evaluate(() => { window.denied = true; }); await mic(/Speak the lead/).click(); await page.getByRole("alert").getByText(/microphone on your keyboard/).waitFor(); await said.fill("met Suresh Kumar 9876500000"); await got.getByText("Suresh Kumar").waitFor(); ok("when the browser can't listen, the keyboard's mic fills the same fields");
  await page.goto(APP + "/leads"); await page.getByRole("link", { name: /^Quiet Villa Mr/ }).click(); await page.waitForURL(/leads\/l2/); await page.getByText("Activity Timeline").waitFor(); await page.getByRole("link", { name: "Edit Lead" }).click(); await page.waitForURL(/edit/); await page.getByRole("button", { name: /save/i }).first().waitFor(); await shot("6-edit"); ok("a lead opens from the list, and its edit page opens");
  keep = true; fail = "HEAD followups"; await page.goto(APP); await page.getByText("Couldn't load dashboard.").waitFor(); ok("home says so when it can't load, instead of showing 0");
  assert.deepEqual(errors, []); ok("no page errors");
} catch (e) { await shot("fail"); console.error("FAILED", e.message, errors); process.exitCode = 1; }
await browser.close(); await server.close();
process.exit();
