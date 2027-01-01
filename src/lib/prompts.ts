import type { LeadForm } from "./lead-actions";

/** Things worth mentioning while you talk. Ideas only: nothing here is asked for, checked or needed to save. */
export type Idea = { key: string; about: string; say: string };
type Known = Partial<Record<keyof LeadForm, unknown>>;
const has = (...v: unknown[]) => v.some((x) => (Array.isArray(x) ? x.length > 0 : !!x));

/** What could still be said about someone new, the most useful first. An idea goes away once it has been covered. */
export function ideasForNew(f: Known, products: string[]): Idea[] {
  const all: [Idea, boolean][] = [
    [{ key: "who", about: "Who you met", say: "“Met Anita, she's the project manager”" }, has(f.contact_name, f.architect_name)],
    [{ key: "firm", about: "Their firm", say: "“From Tara Designs, a design and build firm”" }, has(f.company_name, f.firm_type)],
    [{ key: "next", about: "When to speak again", say: "“Call her next week at 4”" }, has(f.followup_date)],
    [{ key: "need", about: "What they need", say: "“Wants tiles, and a free BOQ”" }, has(f.exact_requirement) || products.length > 0],
    [{ key: "work", about: "The work they take", say: "“They mostly do villas in Pune”" }, has(f.project_kinds, f.projects_handled, f.live_projects)],
    [{ key: "site", about: "The site", say: "“4,000 sq ft, at plaster stage”" }, has(f.stage, f.project_size_sqft, f.num_floors, f.site_address)],
    [{ key: "phone", about: "Their number", say: "“Number is 98…”" }, has(f.contact_phone)],
    [{ key: "mood", about: "How keen they are", say: "“Hot lead, budget 20 lakh, she decides”" }, has(f.estimated_budget, f.decides) || (!!f.priority && f.priority !== "Warm")],
  ];
  return all.filter(([, done]) => !done).map(([i]) => i);
}

/** For someone already known: what happened and what's next, then only the gaps in what we know about them. */
export function ideasForUpdate(s: Known, lead: Known | undefined, text: string): Idea[] {
  const l = lead ?? {}, all: [Idea, boolean][] = [
    [{ key: "what", about: "What happened", say: "“Showed her the samples, she liked two”" }, !!text.trim()],
    [{ key: "next", about: "When to speak again", say: "“Follow up after a month's time”" }, has(s.followup_date)],
    [{ key: "status", about: "Where it stands", say: "“Quotation sent”, “order confirmed”" }, has(s.status, s.boq_status)],
    [{ key: "need", about: "Anything new they need", say: "“Now wants plywood too”" }, has(s.exact_requirement)],
    [{ key: "site", about: "How far the site is", say: "“They're at flooring stage”" }, has(s.stage)],
  ];
  if (lead) all.push(
    [{ key: "phone", about: "Their number", say: "“Number is 98…”" }, has(l.contact_phone, s.contact_phone)],
    [{ key: "firm", about: "What kind of firm", say: "“It's a design and build firm”" }, has(l.firm_type, s.firm_type)],
    [{ key: "role", about: "What they do there", say: "“He's the purchase manager”" }, has(l.person_role, s.person_role)],
    [{ key: "work", about: "The work they take", say: "“They mostly do villas”" }, has(l.project_kinds, s.project_kinds)]);
  return all.filter(([, done]) => !done).map(([i]) => i);
}
