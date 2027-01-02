import { describe, expect, it } from "vitest";
import { applyCard, compareCard, someoneElse, whose } from "./card-compare";

const card = { contact_name: "Ar. Meera Joshi", person_role: "Principal architect", company_name: "Studio Kadamb", firm_type: "Architecture firm", contact_phone: "+919731024680", alternate_phone: "+911129989766", email: "meera@studiokadamb.in", city: "Noida", notes: "www.studiokadamb.in" };
const row = (p: Record<string, unknown>, k: string, c = card) => compareCard(p, c).find((r) => r.key === k);

describe("a card beside what was said", () => {
  it("fills what is missing and leaves alone what is the same", () => {
    const r = compareCard({ contact_name: "meera joshi", contact_phone: "97310 24680", company_name: "Studio Kadamb Pvt Ltd", notes: "wants tiles" }, card);
    expect(r.map((x) => x.key)).toEqual(["person_role", "firm_type", "alternate_phone", "email", "city", "notes"]); expect(r.every((x) => x.use && !x.now)).toBe(true);
  });
  it("offers the card's spelling and a mistaken digit as corrections", () => {
    expect(row({ contact_name: "Mira Joshi" }, "contact_name")).toEqual({ key: "contact_name", now: "Mira Joshi", value: "Ar. Meera Joshi", use: true });
    expect(row({ contact_name: "Meera", contact_phone: "9731024688" }, "contact_phone")).toMatchObject({ now: "9731024688", use: true });
    expect(row({ company_name: "Studio Kadam" }, "company_name")).toMatchObject({ now: "Studio Kadam", use: true });
  });
  it("keeps a different number as a second one, not over the first", () => { const r = compareCard({ contact_name: "Meera Joshi", contact_phone: "9000012345" }, card); expect(r.find((x) => x.key === "contact_phone")).toBeUndefined(); expect(r.find((x) => x.key === "alternate_phone")).toMatchObject({ value: "+919731024680", now: "", use: true }); });
  it("doesn't tick what is only our reading, or what was hard to read", () => { expect(row({ firm_type: "Design and build firm", city: "Pune" }, "firm_type")).toMatchObject({ use: false }); expect(row({ city: "Pune" }, "city")).toMatchObject({ use: false }); expect(compareCard({ contact_name: "Meera Joshi", contact_phone: "9731024688" }, card, "", true).find((x) => x.key === "contact_phone")).toMatchObject({ use: false }); });
  it("ticks nothing when the card is somebody else's", () => { const p = { contact_name: "Vikas Gupta" }; expect(someoneElse(p, card)).toBe(true); expect(compareCard(p, card).some((r) => r.use)).toBe(false); });
  it("writes the changes, keeps old notes, and says what it was before", () => {
    const p = { site_name: "Mira Joshi", contact_name: "Mira Joshi", architect_name: "Mira Joshi", notes: "wants tiles" }, a = applyCard(p, compareCard(p, card).filter((r) => r.use), (k) => k);
    expect(a.patch).toMatchObject({ contact_name: "Ar. Meera Joshi", site_name: "Ar. Meera Joshi", architect_name: "Ar. Meera Joshi", notes: "wants tiles\nwww.studiokadamb.in" }); expect(a.said).toContain("was Mira Joshi");
  });
});
describe("whose card it is", () => {
  const people = [{ id: "a", contact_name: "Mira Joshi" }, { id: "b", contact_name: "Rahul", company_name: "Tara Designs" }, { id: "c", site_name: "Studio Kadam", company_name: "Studio Kadam" }, { id: "d", contact_name: "Old Name", contact_phone: "97310-24680" }, { id: "e", contact_name: "Meera Shah", company_name: "Other Co" }];
  it("finds them by number, by how the name sounds, or by the firm", () => expect(whose(people, card).map((p) => p.id)).toEqual(["d", "a", "c"]));
  it("doesn't take every Rahul for the same one", () => expect(whose(people, { contact_name: "Rahul Verma", company_name: "Brightwall" })).toEqual([]));
});
