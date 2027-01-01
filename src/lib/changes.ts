import { format, parseISO } from "date-fns";
import { parseVoice, type Spoken } from "./voice-parse";

export type Change = { key: string; label: string; value: string; patch?: Record<string, unknown>; date?: string; time?: string };
const PROGRESS = [["status", "Status"], ["boq_status", "BOQ"], ["stage", "Stage"], ["priority", "Priority"]] as const;
const FILL: [keyof Spoken, string][] = [
  ["contact_name", "Contact"], ["contact_phone", "Phone"], ["architect_name", "Architect"], ["contractor_name", "Contractor"], ["person_role", "Role"], ["company_name", "Company"], ["firm_type", "Kind of firm"], ["city", "City"], ["live_projects", "Running now"], ["decides", "Decides buying"],
  ["site_address", "Address"], ["landmark", "Landmark"], ["project_type", "Type"], ["project_size_sqft", "Sq ft"], ["num_floors", "Floors"], ["estimated_budget", "Budget ₹"],
];

/** What the spoken words would change on this lead. Details already filled in are never overwritten by voice, only the progress ones. */
export function changesFor(lead: any, text: string, now = new Date()): Change[] {
  const s = parseVoice(text, now), out: Change[] = [];
  for (const [k, label] of PROGRESS) if (s[k] && s[k] !== lead[k]) out.push({ key: k, label, value: s[k]!, patch: { [k]: s[k] } });
  if (s.followup_date) out.push({ key: "followup", label: "Next", value: format(parseISO(`${s.followup_date}T${s.followup_time ?? "00:00"}`), s.followup_time ? "EEEE d MMM, h:mm a" : "EEEE d MMM"), date: s.followup_date, time: s.followup_time });
  if (s.exact_requirement && !(lead.exact_requirement ?? "").includes(s.exact_requirement))
    out.push({ key: "req", label: "Needs", value: s.exact_requirement, patch: { exact_requirement: [lead.exact_requirement, s.exact_requirement].filter(Boolean).join("\n") } });
  for (const [k, label] of FILL) if (s[k] && !lead[k]) out.push({ key: k, label, value: String(s[k]), patch: { [k]: s[k] } });
  const more = (s.project_kinds ?? []).filter((k) => !(lead.project_kinds ?? []).includes(k));
  if (more.length) out.push({ key: "kinds", label: "Takes on", value: more.join(", "), patch: { project_kinds: [...(lead.project_kinds ?? []), ...more] } });
  if (s.projects_handled && !(lead.notes ?? "").includes(s.projects_handled)) out.push({ key: "projects", label: "Projects", value: s.projects_handled, patch: { notes: [lead.notes, `Projects: ${s.projects_handled}`].filter(Boolean).join("\n") } });
  return out;
}
