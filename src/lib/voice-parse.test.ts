import { describe, expect, it } from "vitest";
import { parseVoice, phoneIntl, spokenDate } from "./voice-parse";

const now = new Date(2027, 0, 1, 15, 0); // Friday 1 January 2027
const p = (s: string) => parseVoice(s, now);

describe("site visit, spoken naturally (no punctuation, as phones return it)", () => {
  it("fills the whole lead", () => {
    expect(p("visited Sharma Residence in Sector 45 Gurgaon met Rahul Sharma the contractor mobile 98765 43210 they're at plaster stage needs 500 bags of white cement and tiles budget 20 lakh hot lead follow up next Tuesday")).toEqual({
      site_name: "Sharma Residence", site_address: "Sector 45 Gurgaon", city: "Gurgaon", contact_name: "Rahul Sharma", contractor_name: "Rahul Sharma", contact_phone: "9876543210", stage: "Plaster",
      exact_requirement: "500 bags of white cement and tiles", products: ["White Cement", "Tiles"], estimated_budget: 2_000_000, priority: "Hot", followup_date: "2027-01-05",
    });
  });
  it("labelled, with punctuation", () => {
    expect(p("Site name Green Valley Villa, address Plot 12 DLF Phase 2, landmark City Mall. Contact person is Amit Verma, phone number is +91 91234 56789, architect is Neha Singh, contractor Mukesh. G+3, 4,500 square feet. Foundation work is going on. He needs 2 tonnes of TMT steel. Budget is 1.5 crore. Call him back in 3 days.")).toEqual({
      site_name: "Green Valley Villa", site_address: "Plot 12 DLF Phase 2", landmark: "City Mall", contact_name: "Amit Verma", contact_phone: "9123456789", architect_name: "Neha Singh", contractor_name: "Mukesh",
      num_floors: 4, project_size_sqft: 4500, stage: "Foundation", exact_requirement: "2 tonnes of TMT steel", products: ["TMT Bars"], estimated_budget: 15_000_000, followup_date: "2027-01-04", project_type: "Residential",
    });
  });
  it("architect visit", () => {
    const r = p("met architect Neha Singh from Studio Nine phone 9876543210 she wants ACP and laminates boq offered follow up tomorrow");
    expect(r).toMatchObject({ source: "Architect Visit", architect_name: "Neha Singh", company_name: "Studio Nine", contact_phone: "9876543210", products: ["Laminates", "ACP"], boq_status: "Offered", followup_date: "2027-01-02" });
  });
  it("lower case from a keyboard mic, two numbers", () => expect(p("met suresh kumar number 9876543210 alternate number 9876543211")).toMatchObject({ contact_name: "Suresh Kumar", contact_phone: "9876543210", alternate_phone: "9876543211" }));
  it("an ad lead", () => expect(p("instagram ad lead name is Pooja Jain 9812345678 looking for modular doors in Noida")).toMatchObject({ source: "Meta Ads", contact_name: "Pooja Jain", contact_phone: "9812345678", products: ["Doors"], city: "Noida" }));
});

describe("more ways people say it", () => {
  it("owner of a named site", () => expect(p("met Vikas Gupta he is the owner of Gupta Residency near Galleria Market")).toEqual({ contact_name: "Vikas Gupta", site_name: "Gupta Residency", landmark: "Galleria Market", products: [] }));
  it("short forms", () => { expect(p("contact Priya 9899988899")).toMatchObject({ contact_name: "Priya", contact_phone: "9899988899" }); expect(p("contractor L and T 24 floors")).toMatchObject({ contractor_name: "L & T", num_floors: 24 }); });
  it("an errand is not a material", () => { expect(p("client wants the quotation by tomorrow")).toEqual({ products: [] }); expect(p("he wants cement around 50 lakh budget")).toMatchObject({ exact_requirement: "Cement", estimated_budget: 5_000_000 }); });
});

describe("updates on a lead", () => {
  it("outcome and next date", () => expect(p("spoke to Rahul, quotation sent, call him on Monday")).toMatchObject({ status: "Quotation Sent", followup_date: "2027-01-04", contact_name: "Rahul" }));
  it.each([["order confirmed", "Converted"], ["he is not interested", "Lost"], ["we are negotiating on rates", "Negotiation"], ["I sent him the quotation", "Quotation Sent"]])("%s", (s, st) => expect(p(s).status).toBe(st));
  it.each(["haven't sent the quotation", "quotation not sent yet", "he will call once the order is confirmed", "need to send the quotation", "I have not sent him the quotation"])("does not take '%s' as done", (s) => expect(p(s).status).toBeUndefined());
  it("boq", () => { expect(p("boq sent").boq_status).toBe("Sent"); expect(p("boq accepted").boq_status).toBe("Accepted"); expect(p("boq not sent").boq_status).toBeUndefined(); });
});

describe("does not invent", () => {
  it.each(["", "hello hello", "I visited the site today and it was raining", "met him at the office", "will see what happens"])("%s", (s) => expect(p(s)).toEqual({ products: [] }));
  it("a quantity is not a phone, floor count or budget", () => { const r = p("needs 1200 bags of cement and 300 bricks"); expect(r).toEqual({ exact_requirement: "1200 bags of cement and 300 bricks", products: ["Cement", "Bricks & Blocks"] }); });
  it("stage words are not products, and products are not stages", () => { expect(p("plumbing work is going on")).toEqual({ stage: "Plumbing Rough-In", products: [] }); expect(p("wants plumbing and paint").stage).toBeUndefined(); });
  it("follow up without a date sets none", () => expect(p("need to follow up with the drawings").followup_date).toBeUndefined());
});

describe("dates", () => {
  it.each([["today", "2027-01-01"], ["tomorrow", "2027-01-02"], ["day after tomorrow", "2027-01-03"], ["friday", "2027-01-08"], ["in two weeks", "2027-01-15"], ["next month", "2027-02-01"], ["15 january", "2027-01-15"], ["31st december", "2027-12-31"], ["january 20", "2027-01-20"], ["5th", "2027-01-05"]])("%s", (s, d) => expect(spokenDate(s, now)).toBe(d));
  it("month ends do not spill over", () => { expect(spokenDate("next month", new Date(2027, 0, 31))).toBe("2027-02-28"); expect(spokenDate("30 february", now)).toBeUndefined(); expect(spokenDate("31st", new Date(2027, 3, 2))).toBe("2027-05-31"); });
});
it("phone for WhatsApp", () => { expect(phoneIntl("9123456789")).toBe("919123456789"); expect(phoneIntl("+91 98765 43210")).toBe("919876543210"); expect(phoneIntl("098765 43210")).toBe("919876543210"); expect(phoneIntl("12345")).toBeNull(); expect(phoneIntl(null)).toBeNull(); });
