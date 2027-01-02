import { describe, expect, it } from "vitest";
import { phones, readCard, tidy, type Line } from "./card-parse";

// Made-up cards. Each row: text, left, top, height.
const card = (...rows: [string, number, number, number][]): Line[] => rows.map(([text, x, y, h]) => ({ text, x0: x, y0: y, x1: x + text.length * h * 0.5, y1: y + h, sure: 0.98 }));

describe("reading a card's text", () => {
  it("fills in an architect's card", () => {
    const c = readCard(card(["STUDIO KADAMB", 60, 40, 60], ["Architecture | Interiors | Landscape", 60, 110, 24], ["Ar. Meera Joshi", 60, 220, 40], ["Principal Architect", 60, 270, 26], ["+91 98765 43210", 60, 340, 26], ["meera@studiokadamb.in", 60, 380, 26], ["www.studiokadamb.in", 60, 420, 26], ["B-12, Second Floor, Sector 63, Noida 201301", 60, 470, 24]));
    expect(c).toMatchObject({ contact_name: "Ar. Meera Joshi", person_role: "Principal architect", company_name: "Studio Kadamb", firm_type: "Architecture firm", contact_phone: "+919876543210", email: "meera@studiokadamb.in", city: "Noida", site_address: "B-12, Second Floor, Sector 63, Noida 201301", notes: "www.studiokadamb.in" });
  });
  it("keeps a supplier apart and remembers the title", () => {
    const c = readCard(card(["Rohan Verma", 60, 60, 40], ["Regional Sales Manager", 60, 110, 26], ["BRIGHTWALL TILES PVT. LTD.", 60, 200, 44], ["M: 9812345670 / 9812345671", 60, 300, 26], ["rohan.verma@brightwalltiles.com", 60, 340, 26]));
    expect(c).toMatchObject({ contact_name: "Rohan Verma", person_role: "Other", firm_type: "Supplier or dealer", contact_phone: "+919812345670", alternate_phone: "+919812345671" }); expect(c.company_name).toMatch(/brightwall tiles/i); expect(c.notes).toContain("Regional Sales Manager");
  });
  it("reads numbers the many ways they are printed, mobiles first, and skips fax, GST and PIN", () => {
    expect(phones("+91-98765-43210, 98111 22334")).toEqual(["+919876543210", "+919811122334"]); expect(phones("Fax: 011 2345 6789")).toEqual([]); expect(phones("GSTIN 07ABCDE1234F1Z5")).toEqual([]); expect(phones("New Delhi 110 016")).toEqual([]);
    expect(readCard(card(["T: 011-29989766", 0, 0, 20], ["M: +91 9876543210", 0, 30, 20]))).toMatchObject({ contact_phone: "+919876543210", alternate_phone: "+911129989766" });
  });
  it("leaves out what it can't tell", () => { const c = readCard(card(["~ 3 .", 0, 0, 20], ["Follow us", 0, 30, 20])); expect(c).toEqual({}); });
  it("closes letter-spaced names", () => expect(tidy("K A D A M B  S T U D I O")).toBe("KADAMBSTUDIO"));
});
