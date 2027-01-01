import { expect, it } from "vitest";
import { addDays, followUpMessage, quietDays } from "./follow-up";
import { changesFor } from "@/components/voice/VoiceUpdate";
const now = new Date(2027, 0, 1, 12);
it("going quiet", () => {
  const at = (d: number) => new Date(+now - d * 864e5).toISOString();
  expect(quietDays({ status: "Quotation Sent", created_at: at(20) }, at(3), now)).toBe(3);
  expect(quietDays({ status: "Quotation Sent", created_at: at(20) }, at(2), now)).toBeNull();
  expect(quietDays({ status: "New", created_at: at(5) }, undefined, now)).toBe(5);
  for (const status of ["Converted", "Lost", "Dormant"]) expect(quietDays({ status, created_at: at(99) }, undefined, now)).toBeNull();
  expect(addDays(3, new Date(2027, 0, 30))).toBe("2027-02-02");
});
it("message", () => {
  expect(followUpMessage({ status: "Quotation Sent", contact_name: "Mr Rahul Sharma", site_name: "Sharma Residence" })).toContain("Hi Rahul, did you get a chance to look at the quotation for Sharma Residence?");
  expect(followUpMessage({ status: "New", contact_name: null, site_name: "Untitled" })).not.toMatch(/Untitled|null|undefined/);
  expect(followUpMessage({ status: "New", contact_name: "Rahul", site_name: "Rahul" })).not.toContain("for Rahul");
});
it("a spoken update changes progress, fills gaps, never overwrites details", () => {
  const lead = { status: "New", priority: "Warm", contact_phone: "9000000000", contact_name: "Rahul", exact_requirement: "Cement" };
  const c = changesFor(lead, "spoke to Amit number 9876543210 quotation sent budget 20 lakh needs 10 doors follow up tomorrow", now);
  expect(c.map((x) => x.key)).toEqual(["status", "followup", "req", "estimated_budget"]);
  expect(c[2].patch).toEqual({ exact_requirement: "Cement\n10 doors" });
  expect(changesFor(lead, "no answer", now)).toEqual([]);
});
