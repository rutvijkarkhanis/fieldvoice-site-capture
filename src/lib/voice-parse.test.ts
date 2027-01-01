import { describe, expect, it } from "vitest";
import { parseVoice, phoneIntl, spokenDate } from "./voice-parse";

const now = new Date(2027, 0, 1, 15, 0); // Friday 1 January 2027
const p = (s: string) => parseVoice(s, now);

describe("site visit, spoken naturally (no punctuation, as phones return it)", () => {
  it("fills the whole lead", () => {
    expect(p("visited Sharma Residence in Sector 45 Gurgaon met Rahul Sharma the contractor mobile 98765 43210 they're at plaster stage needs 500 bags of white cement and tiles budget 20 lakh hot lead follow up next Tuesday")).toEqual({
      site_name: "Sharma Residence", site_address: "Sector 45 Gurgaon", city: "Gurgaon", contact_name: "Rahul Sharma", contractor_name: "Rahul Sharma", person_role: "Contractor", contact_phone: "9876543210", stage: "Plaster",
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
  it("owner of a named site", () => expect(p("met Vikas Gupta he is the owner of Gupta Residency near Galleria Market")).toEqual({ contact_name: "Vikas Gupta", person_role: "Owner or partner", site_name: "Gupta Residency", landmark: "Galleria Market", products: [] }));
  it("short forms", () => { expect(p("contact Priya 9899988899")).toMatchObject({ contact_name: "Priya", contact_phone: "9899988899" }); expect(p("contractor L and T 24 floors")).toMatchObject({ contractor_name: "L & T", num_floors: 24 }); });
  it("an errand is not a material", () => { expect(p("client wants the quotation by tomorrow")).toEqual({ products: [] }); expect(p("he wants cement around 50 lakh budget")).toMatchObject({ exact_requirement: "Cement", estimated_budget: 5_000_000 }); });
});

describe("the way a visit is really told", () => {
  it("firm first, POC, two projects, a call with a time", () => expect(p("Tara designs Anita was the POC there and I will share I will edit her number later they had two projects one 2500 ft.² and another 3600 ft.² I believe one of them was A Jaipur base project I have already followed up with them with Anita today I am supposed to give her a call tomorrow morning at 11 AM")).toEqual({
    company_name: "Tara Designs", contact_name: "Anita", projects_handled: "2,500 sq ft and 3,600 sq ft, one probably in Jaipur", followup_date: "2027-01-02", followup_time: "11:00", products: [],
  }));
  it.each([
    ["Mehta Associates POC is Karan Mehta call him on Monday at 4:30 pm", { company_name: "Mehta Associates", contact_name: "Karan Mehta", followup_date: "2027-01-04", followup_time: "16:30" }],
    ["Followed up with Ritu today tomorrow evening at 5 I have to call her", { contact_name: "Ritu", followup_date: "2027-01-02", followup_time: "17:00" }],
    ["Aarav Interiors Nikhil is the owner they have 3 projects in Noida meet him at 11 am tomorrow", { company_name: "Aarav Interiors", contact_name: "Nikhil", person_role: "Owner or partner", firm_type: "Interior design firm", live_projects: 3, city: "Noida", followup_date: "2027-01-02", followup_time: "11:00" }],
    ["Spoke to Sharma Builders point of contact is Deepak give him a call next Tuesday", { company_name: "Sharma Builders", contact_name: "Deepak", followup_date: "2027-01-05" }],
    ["Priya is the architect for a 3500 sq ft villa in Gurgaon call Priya on Wednesday", { architect_name: "Priya", person_role: "Architect", project_size_sqft: 3500, city: "Gurgaon", followup_date: "2027-01-06" }],
    ["sona designs the poc was meera one project is 2000 and another 3000 square feet", { company_name: "Sona Designs", contact_name: "Meera", projects_handled: "2,000 sq ft and 3,000 sq ft" }],
    ["visited Lotus Homes in Sector 50 Noida spoke to Arjun I need to call him tomorrow at 10", { site_name: "Lotus Homes", contact_name: "Arjun", followup_date: "2027-01-02", followup_time: "10:00" }],
    ["The contact person was Rohit his number is 9876512345 site is at brickwork stage in Sector 62 Noida", { contact_name: "Rohit", contact_phone: "9876512345", stage: "Brickwork" }],
    ["Blue Arch Architects Simran is handling this project 2500 square feet in Pune please remind me on Friday at 10:30 am", { company_name: "Blue Arch Architects", contact_name: "Simran", project_size_sqft: 2500, followup_time: "10:30" }],
    ["Divya from Urban Nest called tomorrow I need to send her the catalogue", { contact_name: "Divya", company_name: "Urban Nest", followup_date: "2027-01-02" }],
    ["Client is Mr Arora his house is in Jaipur meeting on 15 January at 4 pm", { contact_name: "Mr Arora", city: "Jaipur", followup_date: "2027-01-15", followup_time: "16:00" }],
    ["Sent WhatsApp to Neeraj Bhatia of Skyline Developers no reply follow up in 3 days", { contact_name: "Neeraj Bhatia", company_name: "Skyline Developers", followup_date: "2027-01-04" }],
    ["Meera said two sites are running one is 1800 sq ft and the other is 2200 sq ft both in Gurgaon", { contact_name: "Meera", projects_handled: "1,800 sq ft and 2,200 sq ft", city: "Gurgaon" }],
  ])("%s", (s, want) => expect(p(s)).toMatchObject(want));
  it.each(["They had interiors going on and two sites", "We do designs", "Call dropped today"])("no firm or date is made up: %s", (s) => { const r = p(s); expect(r.company_name).toBeUndefined(); expect(r.contact_name).toBeUndefined(); expect(r.followup_date).toBeUndefined(); });
  it("plot and built-up size of one project are not two projects", () => expect(p("plot is 5000 sq ft built up 4000 sq ft").projects_handled).toBeUndefined());
});

describe("who they are, and what the firm does", () => {
  it.each([
    ["Tara Designs is a design and build firm met Anita she is the project manager they mostly do villas and offices in Pune they have 6 projects running he is not the decision maker", { company_name: "Tara Designs", firm_type: "Design and build firm", contact_name: "Anita", person_role: "Project manager", project_kinds: ["Villas and farmhouses", "Offices"], live_projects: 6, city: "Pune", decides: "Someone else" }],
    ["Spoke to the purchase manager Ramesh from Kaveri Constructions they are a contractor they take on hospitals and schools", { contact_name: "Ramesh", person_role: "Purchase", firm_type: "Contractor", project_kinds: ["Schools and hospitals"] }],
    ["Met Farah she is the founder it's an architecture firm in Jaipur they specialise in hotels and she takes all the decisions", { contact_name: "Farah", person_role: "Owner or partner", firm_type: "Architecture firm", project_kinds: ["Hotels and restaurants"], city: "Jaipur", decides: "Yes" }],
    ["Dev is a structural consultant number 9876543210", { contact_name: "Dev", person_role: "Consultant", contact_phone: "9876543210" }],
    ["Met Ravi he is building his own house in Noida needs cement", { contact_name: "Ravi", firm_type: "Direct client", city: "Noida" }],
    ["It is a turnkey company the site supervisor is Imran", { firm_type: "Design and build firm" }],
  ])("%s", (s, want) => expect(p(s)).toMatchObject(want));
  it.each(["met him at the office he needs cement for the house", "the architect will decide later", "construction is going on they have shops nearby"])("guesses nothing: %s", (s) => { const r = p(s); expect([r.person_role, r.firm_type, r.project_kinds, r.live_projects]).toEqual([undefined, undefined, undefined, undefined]); });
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
