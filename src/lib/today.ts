import { differenceInCalendarDays, parseISO } from "date-fns";
import { supabase } from "@/integrations/supabase/client";
import { QUIET_AFTER, quietDays } from "./follow-up";
import { isoDay } from "./voice-parse";

export const LEAD = "id, site_name, contact_name, architect_name, contact_phone, site_address, status, priority, stage, num_floors, company_name, person_role, firm_type, project_kinds, city, email, met_at, created_at, updated_at";
export type Lead = { id: string; site_name: string; contact_name: string | null; architect_name: string | null; contact_phone: string | null; site_address: string | null; status: string; priority: string; stage: string | null; num_floors: number | null; company_name?: string | null; person_role?: string | null; firm_type?: string | null; project_kinds?: string[] | null; city?: string | null; email?: string | null; met_at?: string | null; created_at: string; updated_at: string };
export type Turn = { lead: Lead; why: string; late: boolean; note: string | null; days: number };
export type Ahead = { lead: Lead; date: string; time: string | null };
/** A day you can finish: everything promised for today, then the quietest people up to this many. */
export const DAY = 8;

/** All rows, not just the first page the database returns. */
export async function every<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += 1000) { const { data, error } = await page(from, from + 999); if (error) throw error; const d = (data ?? []) as T[]; all.push(...d); if (d.length < 1000) return all; }
}

type Fu = { lead_id: string; due_date: string; due_time: string | null; reminder_notes: string | null; created_at?: string };
type Act = { lead_id: string; created_at: string; activity_type: string };
export const COPIED = "Copied from FieldVoice";
export function planDay(everyone: Lead[], dates: Fu[], log: Act[], now = new Date()) {
  // Leads copied from FieldVoice stay out of the day until a date is set for them here.
  const copied = new Map(log.filter((a) => a.activity_type === COPIED).map((a) => [a.lead_id, a.created_at])), acts = log.filter((a) => a.activity_type !== COPIED);
  const followups = dates.filter((f) => !copied.has(f.lead_id) || Date.parse(f.created_at ?? "") > Date.parse(copied.get(f.lead_id)!)), dated = new Set(followups.map((f) => f.lead_id));
  const leads = everyone.filter((l) => !copied.has(l.id) || dated.has(l.id));
  const today = isoDay(now), by = new Map(leads.map((l) => [l.id, l])), last = new Map<string, string>(), reached = new Set<string>();
  for (const a of acts) { if (!last.has(a.lead_id) || a.created_at > last.get(a.lead_id)!) last.set(a.lead_id, a.created_at); if (isoDay(new Date(a.created_at)) === today && a.activity_type !== "Status change") reached.add(a.lead_id); }
  const next = new Map<string, Fu>(); for (const f of [...followups].sort((a, b) => (a.due_date + (a.due_time ?? "")).localeCompare(b.due_date + (b.due_time ?? "")))) if (by.has(f.lead_id) && !next.has(f.lead_id)) next.set(f.lead_id, f);
  const since = (l: Lead) => Math.max(0, Math.floor((now.getTime() - new Date(last.get(l.id) ?? l.created_at).getTime()) / 864e5));
  const due: Turn[] = [], quiet: (Turn & { d: number })[] = [];
  for (const [id, f] of next) if (f.due_date <= today) {
    const late = differenceInCalendarDays(parseISO(today), parseISO(f.due_date));
    due.push({ lead: by.get(id)!, days: since(by.get(id)!), late: late > 0, note: f.reminder_notes, why: late > 1 ? `You meant to speak ${late} days ago` : late === 1 ? "You meant to speak yesterday" : f.due_time ? `Today at ${f.due_time.slice(0, 5)}` : "You planned this for today" });
  }
  for (const l of leads) if (!next.has(l.id) && !reached.has(l.id)) { const d = quietDays(l, last.get(l.id), now); if (d !== null) quiet.push({ lead: l, d, days: d, late: false, note: null, why: `Quiet for ${d} days` }); }
  const heat = (l: Lead) => (l.priority === "Hot" ? 0 : l.priority === "Cold" ? 2 : 1);
  quiet.sort((a, b) => heat(a.lead) - heat(b.lead) || b.d - a.d);
  const room = Math.max(0, DAY - due.length), later = [...next].filter(([, f]) => f.due_date > today).map(([id, f]): Ahead => ({ lead: by.get(id)!, date: f.due_date, time: f.due_time }));
  const dueIds = new Set(due.map((t) => t.lead.id));
  return { turns: [...due, ...quiet.slice(0, room)], waiting: Math.max(0, quiet.length - room), done: [...reached].filter((id) => !dueIds.has(id)).length, later, total: everyone.length, people: everyone.filter((l) => !copied.has(l.id)).sort((a, b) => b.created_at.localeCompare(a.created_at)) };
}

export async function loadDay() {
  const [leads, followups, acts] = await Promise.all([
    every<Lead>((a, b) => supabase.from("leads").select(LEAD).order("id").range(a, b)),
    every<Fu>((a, b) => supabase.from("followups").select("id, lead_id, due_date, due_time, reminder_notes, created_at").eq("status", "Pending").order("due_date").order("id").range(a, b)),
    every<Act>((a, b) => supabase.from("activities").select("id, lead_id, created_at, activity_type").order("created_at", { ascending: false }).order("id").range(a, b)),
  ]);
  return planDay(leads, followups, acts);
}
export const callName = (l: Pick<Lead, "contact_name" | "architect_name" | "site_name">) => l.contact_name || l.architect_name || l.site_name;
export const isOpen = (s: string) => s in QUIET_AFTER;
