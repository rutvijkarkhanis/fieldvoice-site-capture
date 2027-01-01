import { expect, it } from "vitest";
import { DAY, planDay, type Lead } from "./today";
import { site, towers } from "./drawing";
const now = new Date(2027, 0, 5, 12), ago = (d: number) => new Date(+now - d * 864e5).toISOString();
const L = (id: string, x: Partial<Lead> = {}): Lead => ({ id, site_name: id, contact_name: null, architect_name: null, contact_phone: null, site_address: null, status: "Qualified", priority: "Warm", stage: null, num_floors: null, created_at: ago(30), updated_at: ago(1), ...x });
const F = (lead_id: string, due_date: string) => ({ lead_id, due_date, due_time: null, reminder_notes: null });
it("promised people first (oldest first), then quiet ones (hot first); finished and planned ones are left out", () => {
  const p = planDay([L("quiet"), L("hot", { priority: "Hot" }), L("late"), L("today"), L("later"), L("won", { status: "Converted" })], [F("today", "2027-01-05"), F("late", "2027-01-02"), F("later", "2027-01-09")], [], now);
  expect(p.turns.map((t) => t.lead.id)).toEqual(["late", "today", "hot", "quiet"]);
  expect(p.turns[0]).toMatchObject({ late: true, why: "You meant to speak 3 days ago" }); expect(p.later.map((x) => x.lead.id)).toEqual(["later"]);
});
it("someone reached today counts as done and does not come back; a status tap does not count", () => {
  const p = planDay([L("a"), L("b"), L("c")], [], [{ lead_id: "a", created_at: ago(0), activity_type: "WhatsApp sent" }, { lead_id: "b", created_at: ago(0), activity_type: "Status change" }], now);
  expect(p.done).toBe(1); expect(p.turns.map((t) => t.lead.id)).toEqual(["c"]);
});
it("a day has an end: quiet people fill it up to the limit, promises are never hidden", () => {
  const many = Array.from({ length: 20 }, (_, i) => L(`q${i}`)); expect(planDay(many, [], [], now)).toMatchObject({ waiting: 20 - DAY }); expect(planDay(many, [], [], now).turns).toHaveLength(DAY);
  expect(planDay(many, many.slice(0, 12).map((l) => F(l.id, "2027-01-04")), [], now).turns).toHaveLength(12);
});
it("the drawing: no one reached, dark; stage decides how much is built", () => {
  const n = (s: ReturnType<typeof towers>) => s.faces.reduce((a, f) => a + (f.lit + f.warm).split("Z").length - 1, 0);
  expect(n(towers(0))).toBe(0); expect(n(towers(0.5))).toBeGreaterThan(50); expect(n(towers(1))).toBeGreaterThan(n(towers(0.5)));
  expect(site(null, null).faces.every((f) => !f.glass && f.plan)).toBe(true); expect(site("Handover", 4).faces.every((f) => f.glass && !f.plan)).toBe(true); expect(JSON.stringify(site("RCC Structure", 400))).not.toMatch(/NaN|Infinity/);
});
it("leads copied from FieldVoice stay out of the day until a date is set here", () => {
  const mark = { lead_id: "old", created_at: ago(1), activity_type: "Copied from FieldVoice" }, was = { ...F("old", "2026-06-01"), created_at: ago(200) };
  expect(planDay([L("old", { priority: "Hot" })], [was], [mark], now)).toMatchObject({ turns: [], waiting: 0, done: 0, later: [], total: 1 });
  const p = planDay([L("old")], [was, { ...F("old", "2027-01-05"), created_at: ago(0) }], [mark], now); expect(p.turns.map((t) => t.why)).toEqual(["You planned this for today"]);
});
