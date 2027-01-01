import { expect, it } from "vitest";
import { describe as what, fill, gapAfter, pick, refuse, type Saved } from "./saved-messages";
const M = (id: string, after_days: number, status: string | null = null): Saved => ({ id, title: id, body: "x", after_days, status, media: [], created_at: "" });
const all = [M("d3", 3), M("d7", 7), M("d15", 15), M("quote", 3, "Quotation Sent")];
it("picks by silence and deal stage, and never one they had", () => {
  expect(pick(all, "Qualified", 2, [])).toBeUndefined(); expect(pick(all, "Qualified", 8, [])?.id).toBe("d7"); expect(pick(all, "Qualified", 8, ["d7"])?.id).toBe("d3");
  expect(pick(all, "Quotation Sent", 20, [])?.id).toBe("quote"); expect(pick(all, "Quotation Sent", 20, ["quote"])?.id).toBe("d15"); expect(pick(all, "Qualified", 99, ["d3", "d7", "d15"])).toBeUndefined();
});
it("the next date follows the row of messages", () => {
  expect(gapAfter(all, "Qualified", [], all[0])).toBe(7); expect(gapAfter(all, "Qualified", ["d7"], all[0])).toBe(15); expect(gapAfter(all, "Qualified", [], all[2])).toBe(4); expect(gapAfter(all, "Qualified", [])).toBe(4); expect(gapAfter([], "Odd", [])).toBe(7);
});
it("fills in name and site, and closes up where one is unknown", () => {
  const b = "Hi {name}, how is the work at {site}? See {site}.";
  expect(fill(b, { status: "", contact_name: "Mr Anil Rao", site_name: "Quiet Villa" })).toBe("Hi Anil, how is the work at Quiet Villa? See Quiet Villa.");
  expect(fill(b, { status: "", site_name: "Untitled" })).toBe("Hi, how is the work? See."); expect(fill("{name}", { status: "", contact_name: "$& Co" })).toBe("$&");
});
it("says what is attached and refuses what WhatsApp can't take", () => {
  const f = (type: string) => ({ path: "", name: "", type }); expect(what([f("image/png"), f("image/png"), f("video/mp4"), f("application/pdf")])).toBe("2 photos, 1 video, 1 PDF");
  expect(refuse(new File(["x"], "a.exe", { type: "application/x-msdownload" }))).toMatch(/use a photo/); expect(refuse(new File(["x"], "a.mp4", { type: "video/mp4" }))).toBeNull();
});
it("a message uses what is known about them, and closes up where nothing is", () => {
  const body = "Hi {name}, we supply materials for your {work} in {city}. Could we help {company} this month?";
  expect(fill(body, { status: "New", contact_name: "Anita Rao", company_name: "Tara Designs", city: "Pune", project_kinds: ["Homes", "Villas and farmhouses", "Offices"] })).toBe("Hi Anita, we supply materials for your homes, villas and farmhouses and offices in Pune. Could we help Tara Designs this month?");
  expect(fill(body, { status: "New", contact_name: "Anita Rao" })).toBe("Hi Anita, we supply materials. Could we help this month?");
});
