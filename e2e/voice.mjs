// The voice flow in a phone-sized browser. Supabase and the phone's speech service are stand-ins: no real lead is read or written.
// Run: VITE_SUPABASE_URL=https://dkgjsobfljqoggalivzt.supabase.co VITE_SUPABASE_PUBLISHABLE_KEY=test npm run build && node e2e/voice.mjs   (SHOTS=<folder> saves pictures)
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
  leads: [lead("l1", { site_name: "Gupta House", contact_name: "Vikas Gupta", contact_phone: "9123456789", status: "Quotation Sent", stage: "RCC Structure", num_floors: 4 }), lead("l2", { site_name: "Quiet Villa", contact_name: "Mr Anil Rao", contact_phone: "98111 22334", status: "Qualified" }), lead("l3", { site_name: "Won Tower", status: "Converted", stage: "Handover", num_floors: 14 })],
  followups: [{ id: "f1", lead_id: "l1", due_date: day(-2), due_time: null, reminder_notes: "Ask about quotation", status: "Pending" }], activities: [{ id: "a1", lead_id: "l1", created_at: ago(4), activity_type: "Voice update", notes: null, transcript: "Sent the quotation, he wants a free rate for tiles too" }], lead_products: [], photos: [], lead_edit_history: [], profiles: [], user_roles: [],
};
let asleep = true; const was = "2026-06-01T10:00:00+00:00", oldLead = (id, x) => ({ ...lead(id, x), owner_id: "someone-old", assigned_to: "someone-old", created_at: was, updated_at: was });
const OLD = { leads: [oldLead("o1", { site_name: "Old Mill", contact_name: "Farah Khan", contact_phone: "9800011111", priority: "Hot" }), oldLead("o2", { site_name: "Hill View", contact_name: "Dev Nair", latitude: 28.4, longitude: 77 })], lead_products: [{ id: "op1", lead_id: "o1", product: "Tiles", created_at: was }], activities: [{ id: "oa1", lead_id: "o1", user_id: "someone-old", activity_type: "Field Visit", notes: "Asked for tile rates", transcript: null, created_at: was }, { id: "oa9", lead_id: "hidden", user_id: "x", activity_type: "Call", notes: "not mine", created_at: was }], followups: [{ id: "of1", lead_id: "o1", user_id: "someone-old", due_date: "2026-06-04", due_time: null, reminder_notes: null, outcome: null, status: "Pending", created_at: was, updated_at: was }], photos: [{ id: "oph1", lead_id: "o1", user_id: "someone-old", image_url: "https://gkzjnnvgfwrfqquucdjt.supabase.co/storage/v1/object/public/lead-photos/a.png", image_type: "site", created_at: was }] };
const stored = new Set(); let PNG;
let fail = null, keep = false, n = 0; const calls = [];
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url"), exp = Math.floor(Date.now() / 1000) + 36000;
const session = { access_token: `${b64({ alg: "HS256" })}.${b64({ sub: USER.id, exp })}.x`, refresh_token: "r", token_type: "bearer", expires_in: 36000, expires_at: exp, user: USER };

const browser = await chromium.launch(), ctx = await browser.newContext({ ...devices["iPhone 13"] }), page = await ctx.newPage();
const errors = []; page.on("pageerror", (e) => errors.push(e.message));
await ctx.route(/wa\.me/, (r) => r.fulfill({ body: "WhatsApp" }));
await ctx.route(/supabase\.co/, async (r) => {
  const q = r.request(), u = new URL(q.url()), head = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "access-control-expose-headers": "*" };
  if (q.method() === "OPTIONS") return r.fulfill({ status: 204, headers: head });
  if (u.host.startsWith("gkzj")) {
    if (asleep) return r.fulfill({ status: 526, headers: head, body: "<html>" });
    if (u.pathname === "/auth/v1/token") return q.postDataJSON().password === "right" ? r.fulfill({ status: 200, headers: head, json: { ...session, user: USER } }) : r.fulfill({ status: 400, headers: head, json: { code: "invalid_credentials", msg: "Invalid login credentials" } });
    if (u.pathname.startsWith("/storage/")) return r.fulfill({ status: 200, headers: head, contentType: "image/png", body: PNG });
    if (q.method() !== "GET" && !u.pathname.startsWith("/auth/")) { errors.push(`old database written: ${q.method()} ${u.pathname}`); return r.abort(); }
    return r.fulfill({ status: 200, headers: head, json: OLD[u.pathname.split("/").pop()] ?? [] });
  }
  if (u.pathname.startsWith("/auth/")) return r.fulfill({ status: 200, headers: head, json: USER });
  if (u.pathname.startsWith("/storage/v1/object/")) {
    const rest = decodeURIComponent(u.pathname.slice("/storage/v1/object/".length));
    if (q.method() === "POST" && rest.startsWith("sign/")) return r.fulfill({ status: 200, headers: head, json: q.postDataJSON().paths.map((path) => ({ path, error: null, signedURL: `/object/sign/follow-up-media/${path}?token=x` })) });
    if (q.method() === "POST") { if (fail === "upload") { fail = null; return r.fulfill({ status: 500, headers: head, json: { message: "upload stopped" } }); } stored.add(rest.replace("follow-up-media/", "")); return r.fulfill({ status: 200, headers: head, json: { Key: rest, path: rest } }); }
    if (q.method() === "DELETE") { q.postDataJSON().prefixes.forEach((x) => stored.delete(x)); return r.fulfill({ status: 200, headers: head, json: [] }); }
    return r.fulfill({ status: 200, headers: head, contentType: "image/png", body: PNG });
  }
  const t = u.pathname.split("/").pop(); if (!db[t]) return r.fulfill({ status: 404, headers: head, json: { code: "PGRST205", message: `no ${t}` } });
  if (fail === `${q.method()} ${t}`) { if (!keep) fail = null; return r.fulfill({ status: 500, headers: head, json: { message: "database is resting" } }); }
  const test = (x) => [...u.searchParams].every(([k, v]) => { const m = v.match(/^(eq|lte|in|neq)\.(.*)$/); if (!m || k === "or" || k.startsWith("old")) return true; const val = String(x[k]); return m[1] === "eq" ? val === m[2] : m[1] === "neq" ? val !== m[2] : m[1] === "lte" ? val <= m[2] : m[2].slice(1, -1).split(",").map((s) => s.replace(/"/g, "")).includes(val); });
  const or = u.searchParams.get("or"), like = or && or.slice(1, -1).split(",").map((s) => { const [k, , ...v] = s.split("."); return [k, new RegExp(v.join(".").split("%").filter(Boolean).join(".*"), "i")]; });
  let rows = [...db[t]].filter(test).filter((x) => !like || like.some(([k, re]) => re.test(x[k] ?? "")));
  const sort = u.searchParams.get("order"); if (sort) { const [k, dir] = sort.split(",")[0].split("."); rows.sort((a, b) => String(a[k]).localeCompare(String(b[k])) * (dir === "desc" ? -1 : 1)); } if (u.searchParams.get("limit")) rows = rows.slice(0, +u.searchParams.get("limit"));
  const keep2 = (q.headers().prefer ?? "").includes("ignore-duplicates") ? (x) => !db[t].some((y) => y.id === x.id) : () => true;
  if (u.searchParams.has("old.activity_type")) { const c = (x) => db.activities.some((a) => a.lead_id === x.id && a.activity_type === "Copied from FieldVoice"); rows = rows.filter(u.searchParams.get("old") === "is.null" ? (x) => !c(x) : c); }
  if (q.method() === "POST") { const b = [q.postDataJSON()].flat().filter(keep2).map((x) => ({ id: `n${++n}`, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...(t === "followups" ? { status: "Pending" } : t === "follow_up_messages" ? { media: [] } : {}), ...x })); db[t].push(...b); calls.push([t, b]); rows = b; }
  if (q.method() === "PATCH") { rows.forEach((x) => Object.assign(x, q.postDataJSON())); calls.push([t, q.postDataJSON()]); }
  if (q.method() === "DELETE") { db[t] = db[t].filter((x) => !rows.includes(x)); calls.push([t, "delete"]); }
  if (t === "followups") rows = rows.map((f) => ({ ...f, leads: db.leads.find((l) => l.id === f.lead_id) }));
  const one = (q.headers().accept ?? "").includes("pgrst.object");
  return r.fulfill({ status: 200, headers: { ...head, "content-range": `0-${Math.max(0, rows.length - 1)}/${rows.length}` }, json: q.method() === "HEAD" ? undefined : one ? rows[0] : rows });
});
await ctx.addInitScript(([s]) => {
  for (const ref of ["gkzjnnvgfwrfqquucdjt", "dkgjsobfljqoggalivzt"]) localStorage.setItem(`sb-${ref}-auth-token`, s);
  window.SpeechRecognition = window.webkitSpeechRecognition = class { start() { if (window.denied) { setTimeout(() => { this.onerror({ error: "service-not-allowed" }); this.onend(); }); return; } window.mic = this; } stop() { setTimeout(() => this.onend?.()); } abort() {} };
  window.say = (...parts) => window.mic.onresult({ resultIndex: parts.length - 1, results: parts.map((t) => Object.assign([{ transcript: t }], { isFinal: true })) });
}, [JSON.stringify(session)]);
const say = (...t) => page.evaluate((x) => window.say(...x), t);
const shot = async (x, full) => { if (process.env.SHOTS) { await page.waitForTimeout(450); await page.screenshot({ path: `${process.env.SHOTS}/${x}.png`, fullPage: !!full, style: "[data-sonner-toaster]{visibility:hidden}" }); } };
const fits = async (w) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${w}: sideways scrolling`);
const ok = (x) => console.log("PASS", x), btn = (name, in_ = page) => in_.getByRole("button", { name, exact: typeof name === "string" }), dlg = page.getByRole("dialog"), got = page.getByLabel("Understood");
const field = (l) => dlg.getByLabel("Details").locator("label", { hasText: l }).locator("input,textarea,select").first(), words = dlg.getByLabel("What you said");
page.setDefaultTimeout(7000);

try {
  // ---- Now: one person at a time
  await page.goto(APP); await page.getByRole("heading", { name: "Two people to reach today." }).waitFor(); const card = page.getByRole("region", { name: "Vikas Gupta" }); await card.getByText("You meant to speak 2 days ago").waitFor(); await card.getByText(/free rate for tiles/).waitFor();
  await fits("now"); await shot("1-now"); globalThis.seen = async (l, top) => { const b = await l.boundingBox(); assert.ok(b.y + b.height <= top, `hidden below the first screen: ${b.y + b.height} > ${top}`); }; await globalThis.seen(card.getByRole("link", { name: "WhatsApp" }), (await page.getByRole("navigation").boundingBox()).y); assert.equal(await page.getByText("Won Tower").count(), 0); ok("home names the one person to deal with now, why, and what was last said");
  const sizes = await page.$$eval("main button, main a, main input, main textarea, nav a, nav button", (es) => es.filter((e) => e.offsetParent).map((e) => [e.getAttribute("aria-label") || e.textContent, e.getBoundingClientRect().height]).filter(([, h]) => h < 44)); assert.deepEqual(sizes, []); ok("everything is big enough to tap");
  await card.getByLabel("Message").fill("Hi Vikas, any update?"); const wa = card.getByRole("link", { name: "WhatsApp" }); assert.equal(await wa.getAttribute("href"), "https://wa.me/919123456789?text=Hi%20Vikas%2C%20any%20update%3F");
  let before = calls.length; const [pop] = await Promise.all([ctx.waitForEvent("page"), wa.click()]); await pop.close(); await page.getByRole("heading", { name: "Did it go to Vikas Gupta?" }).waitFor(); assert.equal(calls.length, before); await page.reload(); await shot("2-sent");
  fail = "POST activities"; await btn("Yes, sent").click(); await page.getByText("Not saved: database is resting").waitFor(); await btn("Yes, sent").click(); await page.getByRole("heading", { name: "1 to go." }).waitFor();
  assert.equal(db.activities.at(-1).notes, "Hi Vikas, any update?"); assert.equal(db.followups.filter((f) => f.lead_id === "l1" && f.status === "Pending" && f.due_date === day(3)).length, 1); assert.equal(db.followups[0].status, "Completed"); ok("a message counts only after 'Yes, sent'; the next date is set once even after a failed try; the next person comes up");
  const c2 = page.getByRole("region", { name: "Mr Anil Rao" }); await c2.getByText("Quiet for 9 days").waitFor(); await btn("Later", c2).click(); await shot("3-later"); await btn("In 3 days").click(); await page.getByRole("heading", { name: "That's everyone for today." }).waitFor(); assert.equal(db.followups.at(-1).due_date, day(3)); await page.getByText("Coming up").waitFor(); await shot("4-done"); ok("'Later' moves a person; the day ends");

  // ---- speak a new lead: one tap opens and listens
  await btn("Speak").click(); await dlg.getByText("Who, and where?").waitFor(); await shot("5-listen-empty");
  await say("visited Sharma Residence in Sector 45 Gurgaon met Rahul Sharma the contractor mobile 98765 43210", "they're at plaster stage needs 500 bags of white cement hot lead follow up tomorrow");
  for (const x of ["Sharma Residence", "9876543210", "Plaster", "White Cement", "Hot"]) await got.getByText(x, { exact: true }).waitFor(); await shot("6-listening"); await globalThis.seen(btn("Done"), 664); ok("one tap listens, and facts appear while you talk");
  await btn("Done").click(); await dlg.getByLabel("Details").waitFor(); assert.equal(await field("Site").inputValue(), "Sharma Residence"); assert.equal(await field("Stage").inputValue(), "Plaster"); await shot("7-check");
  await field("Site").fill("Sharma Villa"); await btn("Say more").click(); await say("budget 20 lakh three floors"); await btn("Done").click(); assert.equal(await field("Site").inputValue(), "Sharma Villa"); assert.equal(await field("Budget").inputValue(), "2000000"); ok("say more adds; a correction by hand stays");
  await page.reload(); await btn("Speak").click(); await btn("Done").click(); assert.equal(await field("Site").inputValue(), "Sharma Villa"); ok("an unsaved lead survives a reload");
  fail = "POST leads"; await btn("Save").click(); await page.getByText("database is resting").waitFor(); assert.equal(db.leads.length, 3); await btn("Save").click(); await page.waitForURL(/leads\/n/); await dlg.waitFor({ state: "detached" });
  const L = db.leads.at(-1); assert.deepEqual([L.site_name, L.contact_name, L.contractor_name, L.contact_phone, L.stage, L.priority, L.estimated_budget, L.num_floors, L.lead_type, L.site_address], ["Sharma Villa", "Rahul Sharma", "Rahul Sharma", "9876543210", "Plaster", "Hot", 2000000, 3, "Field Visit", "Sector 45 Gurgaon"]);
  assert.equal(db.lead_products.at(-1).product, "White Cement"); assert.equal(db.followups.at(-1).due_date, day(1)); assert.match(db.activities.at(-1).transcript, /budget 20 lakh/); await page.getByRole("heading", { name: "Rahul Sharma" }).waitFor(); await fits("person"); await shot("8-person"); await shot("8-person-full", true); ok("saved once, with product, next date and the full words");

  // ---- speak about someone known
  await page.goto(APP); await btn("Speak").click(); await say("spoke to Vikas Gupta he placed the order follow up next week"); await btn("Done").click(); await dlg.getByText("Who is this?").waitFor(); assert.ok(await btn("Choose who first").isDisabled()); await shot("9-who");
  await btn(/Gupta House/, dlg).click(); const ch = dlg.getByLabel("Changes"); await ch.getByText("Converted").waitFor(); await shot("10-update"); fail = "POST activities"; await btn("Save").click(); await page.getByText("Not saved: database is resting").last().waitFor(); await ch.waitFor();
  await btn("Save").click(); await dlg.waitFor({ state: "detached" }); assert.equal(db.leads.length, 4); assert.equal(db.leads[0].status, "Converted"); assert.equal(db.followups.filter((f) => f.lead_id === "l1" && f.due_date === day(7)).length, 1); ok("it asks who you mean, then updates that person; a retry adds nothing twice");

  // ---- on a person's page the mic is about them
  await page.goto(APP + "/leads"); await page.getByRole("heading", { name: "People" }).waitFor(); await fits("people"); await shot("11-people"); await page.getByPlaceholder("Name, site or number").fill("anil"); await page.getByRole("link", { name: /Anil Rao/ }).click(); await page.getByRole("heading", { name: "Mr Anil Rao" }).waitFor();
  await btn("Speak").click(); await dlg.getByText("What happened?").waitFor(); await say("quotation sent call him on Monday"); await btn("Done").click(); await dlg.getByLabel("Changes").getByLabel(/Status/).uncheck(); await btn("Save").click(); await dlg.waitFor({ state: "detached" }); assert.equal(db.leads[1].status, "Qualified"); ok("on a person's page the mic updates them; an unticked change is not saved");
  await btn("Quotation Sent").click(); await page.getByRole("button", { name: "Quotation Sent", current: "step" }).waitFor(); assert.equal(db.leads[1].status, "Quotation Sent"); await page.getByLabel("Speak next").fill(day(5)); await page.waitForTimeout(400); assert.equal(db.followups.filter((f) => f.lead_id === "l2" && f.status === "Pending").map((f) => f.due_date).join(), day(5));
  await btn("WhatsApp").click(); await btn("Free BOQ offer").click(); assert.match(await page.getByLabel("Message text").inputValue(), /free Bill of Quantities/); await shot("12-message"); ok("progress, next date and the BOQ offer from the person's page");
  await page.evaluate(() => { document.querySelector('a[aria-label="Call"]').addEventListener("click", (e) => e.preventDefault()); }); await page.getByRole("link", { name: "Call" }).click(); await page.getByText("How did it go with Mr Anil Rao?").waitFor(); await btn(/No answer/).click(); await page.getByText("How did it go").waitFor({ state: "detached" }); assert.equal(db.activities.at(-1).notes, "No answer"); ok("a call asks how it went");
  await page.getByRole("link", { name: "Edit" }).click(); await page.waitForURL(/edit/); await btn(/save/i).first().waitFor(); await shot("13-edit"); await page.goto(APP + "/table"); await page.getByText(/Showing 4 of 4/).waitFor(); await page.goto(APP + "/map"); await page.getByRole("heading", { name: "Map" }).waitFor(); ok("edit, table and places still open");

  await page.goto(APP); await page.evaluate(() => { window.denied = true; }); await btn("Speak").click(); await dlg.getByRole("alert").getByText(/keyboard/).waitFor(); await shot("14-keyboard"); await words.click(); await page.keyboard.type("met Suresh Kumar 9876500000"); await btn("Next").click(); assert.equal(await field("Person").inputValue(), "Suresh Kumar"); ok("when the browser can't listen, the keyboard's mic fills the same fields");
  await btn("More").click(); await page.waitForURL(/add/); await btn("Save").waitFor(); await shot("15-all"); assert.ok((await page.locator("input").evaluateAll((e) => e.map((x) => x.value))).includes("Suresh Kumar")); ok("'More' carries everything to the full form");
  await page.goto(APP + "/followups"); await page.getByText("Coming up").or(page.getByRole("heading", { name: /reach/ })).first().waitFor(); keep = true; fail = "GET followups"; await page.goto(APP); await page.getByText("Couldn't load your day.").waitFor(); ok("home says so when it can't load");
  fail = null; keep = false;

  // ---- saved messages: first not switched on, then on
  await page.goto(APP + "/messages"); await page.getByText("aren't switched on yet").waitFor(); ok("before the database part is there: it says so, and everything above worked without it");
  db.follow_up_messages = []; db.follow_up_sends = []; db.leads.push(lead("l9", { site_name: "Lake House", contact_name: "Meera Shah", contact_phone: "9811122233", status: "Qualified", created_at: ago(8) }));
  const art = await ctx.newPage(); await art.setContent('<body style="margin:0;height:100vh;background:linear-gradient(160deg,#d9a25f,#7a4a22 55%,#2b2018)">'); PNG = await art.screenshot(); await art.close();
  await page.reload(); await btn("Start with four ready ones").click(); await page.getByText("After 7 quiet days").waitFor(); assert.equal(db.follow_up_messages.length, 4); await fits("messages");
  await page.getByRole("link", { name: "New message" }).click(); await page.getByPlaceholder("Showroom photos").fill("Stone samples"); await btn("Speak the message").click(); await say("here are the new stone samples for"); await btn("Stop").click(); const area = page.getByRole("textbox", { name: "Message" }); await area.press("End"); await area.press("Control+End"); await btn("Their site").click(); await page.waitForTimeout(100); await page.keyboard.type(".");
  await page.getByLabel("How it reads").getByText(/^Hi Rahul, here are the new stone samples for Sharma Villa\.$/).waitFor(); await page.getByLabel("Quiet for (days)").fill("8");
  await page.locator('input[type="file"]').setInputFiles([{ name: "stone.png", mimeType: "image/png", buffer: PNG }, { name: "site.mp4", mimeType: "video/mp4", buffer: Buffer.from("x") }, { name: "a.zip", mimeType: "application/zip", buffer: Buffer.from("x") }]); await page.getByText(/a.zip: use a photo/).waitFor(); assert.equal(await btn(/^Remove/).count(), 2);
  await shot("m1-edit", true); fail = "POST follow_up_messages"; await btn("Save").click(); await page.getByText("Not saved: database is resting").waitFor(); assert.equal(stored.size, 0, "files of a failed save are cleaned up"); await btn("Save").click(); await page.waitForURL(/messages$/); assert.equal(stored.size, 2); await page.getByText("Stone samples", { exact: true }).waitFor(); await shot("m2-list", true); ok("a message can be spoken, with a photo and a video; a wrong file is refused; a failed save leaves nothing behind");
  await page.goto(APP); const c9 = page.getByRole("region", { name: "Meera Shah" }); await c9.getByText("1 photo, 1 video").waitFor(); assert.match(await c9.getByLabel("Message", { exact: true }).inputValue(), /^Hi Meera, here are the new stone samples for Lake House\.$/); await globalThis.seen(c9.getByRole("link", { name: "WhatsApp" }), (await page.getByRole("navigation").boundingBox()).y); await shot("m3-card"); ok("the right saved message is ready, with name and site filled in");
  await c9.getByLabel("Saved message").selectOption({ label: "How is the site going?" }); assert.match(await c9.getByLabel("Message", { exact: true }).inputValue(), /how is the work going at Lake House/); await c9.getByLabel("Saved message").selectOption({ label: "Stone samples" });
  await page.evaluate(() => { navigator.canShare = () => true; navigator.share = async (d) => { window.sharedFiles = d.files.map((f) => [f.name, f.type, f.size > 0]); }; });
  const [p9] = await Promise.all([ctx.waitForEvent("page"), c9.getByRole("link", { name: "WhatsApp" }).click()]); await p9.close(); await btn("Now send 1 photo, 1 video").click(); await shot("m4-send"); assert.deepEqual(await page.evaluate(() => window.sharedFiles), [["stone.jpg", "image/jpeg", true], ["site.mp4", "video/mp4", true]]);
  assert.equal(db.follow_up_sends.length, 0); await btn("Yes, sent").click(); await page.getByRole("heading", { name: "Did it go" }).waitFor({ state: "detached" }); const st = db.follow_up_messages.find((m) => m.title === "Stone samples"); assert.equal(db.follow_up_sends[0].message_id, st.id); assert.equal(db.followups.at(-1).due_date, day(21)); ok("the files go to the share sheet; sent is remembered; the next date follows the next message");
  await page.goto(APP + "/leads/l9"); await btn("WhatsApp").click(); assert.ok(await page.getByLabel("Saved message").locator("option", { hasText: "Stone samples (sent before)" }).count()); ok("a message they had is marked on their page and not offered again");
  await page.goto(APP + `/messages/${st.id}/edit`); await btn("Remove site.mp4").click(); await btn("Save").click(); await page.waitForURL(/messages$/); assert.equal(stored.size, 1); page.once("dialog", (d) => d.accept()); await page.getByText("Stone samples", { exact: true }).click(); await btn("Delete this message").click(); await page.waitForURL(/messages$/); assert.ok(!db.follow_up_messages.some((m) => m.id === st.id)); assert.equal(stored.size, 0); ok("removing a file or a message removes what was stored");

  // ---- the old FieldVoice leads
  await page.goto(APP + "/leads"); await page.getByRole("heading", { name: "People" }).waitFor(); await page.getByRole("link", { name: /Meera Shah/ }).waitFor(); assert.equal(await page.getByLabel("Which leads").count(), 0); await page.getByRole("link", { name: "Copy from FieldVoice" }).click();
  await page.getByLabel("FieldVoice password").fill("wrong"); await btn("Show my old leads").click(); await page.getByText(/goes to sleep/).waitFor({ timeout: 20000 }); asleep = false; await btn("Show my old leads").click(); await page.getByText(/didn't accept/).waitFor(); await page.getByLabel("FieldVoice password").fill("right"); await btn("Show my old leads").click();
  await page.getByRole("heading", { name: "2 leads found" }).waitFor(); await page.getByText(/With 1 notes, 1 follow-up dates and 1 photos/).waitFor(); await shot("f1-found"); const n0 = db.leads.length; fail = "POST followups"; await btn("Copy them here").click(); await page.getByText(/stopped part way/).waitFor(); await btn("Copy them here").click(); await page.waitForURL(/leads$/);
  assert.equal(db.leads.length, n0 + 2); const o1 = db.leads.find((l) => l.id === "o1"); assert.deepEqual([o1.owner_id, o1.created_at, o1.assigned_to], [USER.id, was, undefined]); assert.equal(db.activities.filter((a) => a.activity_type === "Copied from FieldVoice").length, 2); assert.equal(db.activities.filter((a) => a.id === "oa1").length, 1); assert.ok(!db.activities.some((a) => a.id === "oa9")); assert.equal(db.followups.filter((f) => f.id === "of1").length, 1); assert.match(db.photos.find((p) => p.id === "oph1").image_url, /lead-photos\/1111.*oph1/); ok("old leads are copied once, with notes, dates and photos, even after a stop; the old database is only read");
  await page.getByLabel("Which leads").waitFor(); assert.equal(await page.getByRole("link", { name: /Farah Khan/ }).count(), 0); await btn(/^FieldVoice 2/).click(); await page.getByRole("link", { name: /Farah Khan/ }).waitFor(); assert.equal(await page.getByRole("link", { name: /Meera Shah/ }).count(), 0); await fits("fieldvoice"); await shot("f2-people");
  await page.getByRole("link", { name: /Farah Khan/ }).click(); await page.getByText(/from FieldVoice/).first().waitFor(); await page.goto(APP); await page.getByText("Coming up").or(page.getByRole("region", { name: "Meera Shah" })).first().waitFor(); assert.equal(await page.getByText("Farah Khan").count(), 0);
  for (const [path, here, gone] of [["/table", "Lake House", "Old Mill"], ["/map", null, "Hill View"]]) { await page.goto(APP + path); await page.getByLabel("Which leads").waitFor(); if (here) await page.getByText(here).first().waitFor(); assert.equal(await page.getByText(gone).count(), 0); await btn("FieldVoice").click(); await page.getByText(gone).first().waitFor(); } ok("they stay apart in People, the table and places, and out of the day");
  await page.goto(APP + "/leads/o1"); await page.getByLabel("Speak next").fill(day(0)); await page.waitForTimeout(400); await page.goto(APP); await page.getByRole("region", { name: "Farah Khan" }).waitFor(); ok("an old lead joins the day once you set a date for it");
  // ---- a visit told in one breath: firm, POC, two projects and a call with a time
  await page.goto(APP); await page.getByRole("button", { name: "Speak" }).first().click(); await page.waitForTimeout(300); if (await btn("Done").count()) await btn("Done").click();
  if (await page.getByText(/^Your words/).count()) await page.getByText(/^Your words/).click();
  await page.getByLabel("What you said").fill("Tara designs Anita was the POC there and I will share I will edit her number later they had two projects one 2500 ft.² and another 3600 ft.² I believe one of them was A Jaipur base project I have already followed up with them with Anita today I am supposed to give her a call tomorrow morning at 11 AM"); if (await btn("Next").count()) await btn("Next").click();
  for (const [k, v] of [["Person", "Anita"], ["Company", "Tara Designs"], ["Projects", "2,500 sq ft and 3,600 sq ft, one probably in Jaipur"], ["At", "11:00"]]) assert.equal(await page.getByLabel(new RegExp(`^${k}`)).first().inputValue(), v); await fits("tara"); await shot("s1-tara");
  await btn("Save").click(); await page.waitForURL(/leads\/(?!o1)/); const so = db.leads.at(-1), fu = db.followups.at(-1); assert.deepEqual([so.site_name, so.contact_name, so.site_address, so.notes], ["Tara Designs", "Anita", null, "Projects: 2,500 sq ft and 3,600 sq ft, one probably in Jaipur"]); assert.deepEqual([fu.due_date, fu.due_time], [day(1), "11:00"]); await page.waitForTimeout(400); await page.getByText("Speak next, 11:00 AM").waitFor(); await page.getByText(/^Tara Designs, /).waitFor(); await shot("s2-saved"); ok("a real dictated visit fills company, person, both projects and the 11 o'clock call");
  assert.deepEqual(errors, []); ok("no page errors");
} catch (e) { await shot("fail"); console.error("FAILED", e.message.slice(0, 900), errors); process.exitCode = 1; }
await browser.close(); await server.close();
process.exit();
