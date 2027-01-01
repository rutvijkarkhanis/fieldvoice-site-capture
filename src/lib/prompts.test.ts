import { expect, it } from "vitest";
import { ideasForNew, ideasForUpdate } from "./prompts";
import { parseVoice } from "./voice-parse";
import { toForm } from "./lead-actions";
import { changesFor } from "./changes";
const keys = (x: { key: string }[]) => x.map((i) => i.key), now = new Date(2027, 0, 1, 15);
it("every idea is there at first; each goes once it is covered", () => {
  const blank = toForm({ products: [] } as any, {}, "Field Visit"); expect(keys(ideasForNew(blank, []))).toEqual(["who", "firm", "next", "need", "work", "site", "phone", "mood"]);
  const s = parseVoice("met Anita from Tara Designs call her next week at 4", now); expect(keys(ideasForNew(toForm(s, {}, "Field Visit"), s.products))).toEqual(["need", "work", "site", "phone", "mood"]);
});
it("what each new-lead idea suggests saying is understood and takes that idea away", () => {
  for (const i of ideasForNew({}, [])) { const s = parseVoice(i.key === "phone" ? "number is 9876543210" : i.say.replace(/[“”]/g, ""), now); expect(keys(ideasForNew(toForm(s, {}, "Field Visit"), s.products)), i.say).not.toContain(i.key); }
});
it("for someone known, only the gaps come up, and the examples work", () => {
  expect(keys(ideasForUpdate({}, { contact_phone: "98", firm_type: "Contractor", person_role: "Purchase", project_kinds: ["Homes"] }, ""))).toEqual(["what", "next", "status", "need", "site"]);
  for (const i of ideasForUpdate({}, {}, "x")) for (const say of i.key === "phone" ? ["number is 9876543210"] : i.say.match(/“[^”]+”/g)!) { const t = say.replace(/[“”]/g, ""), s = parseVoice(t, now); expect(keys(ideasForUpdate(s as any, {}, t)), say).not.toContain(i.key); expect(changesFor({} as any, t).length, say).toBeGreaterThan(0); }
});
