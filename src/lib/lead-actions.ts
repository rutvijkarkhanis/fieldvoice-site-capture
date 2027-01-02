import { supabase } from "@/integrations/supabase/client";
import type { Change } from "./changes";
import { compressImage } from "./image-utils";
import { isoDay, type Source } from "./voice-parse";

/** Sets the next follow-up and closes the ones that were due. Safe to repeat after a failure: the same date is not added twice. */
export async function setNextFollowUp(leadId: string, userId: string, date: string | null, note: string | null, time: string | null = null) {
  const old = await supabase.from("followups").select("id,due_date").eq("lead_id", leadId).eq("status", "Pending");
  if (old.error) throw old.error;
  if (date && !old.data.some((f) => f.due_date === date)) {
    const { error } = await supabase.from("followups").insert({ lead_id: leadId, user_id: userId, due_date: date, due_time: time, reminder_notes: note });
    if (error) throw error;
  } else if (date && time) {
    const { error } = await supabase.from("followups").update({ due_time: time }).eq("lead_id", leadId).eq("status", "Pending").eq("due_date", date);
    if (error) throw error;
  }
  const done = old.data.filter((f) => !date || (f.due_date <= isoDay(new Date()) && f.due_date !== date)).map((f) => f.id);
  if (done.length) { const { error } = await supabase.from("followups").update({ status: "Completed" }).in("id", done); if (error) throw error; }
}

/** One date per lead: moving it replaces every pending one. A time of `null` clears it; left out, a time already on that day stays. */
export async function moveFollowUp(leadId: string, userId: string, date: string, time?: string | null, note: string | null = null) {
  const old = await supabase.from("followups").select("id,due_date").eq("lead_id", leadId).eq("status", "Pending");
  if (old.error) throw old.error;
  if (!old.data.some((f) => f.due_date === date)) { const { error } = await supabase.from("followups").insert({ lead_id: leadId, user_id: userId, due_date: date, due_time: time ?? null, reminder_notes: note }); if (error) throw error; }
  else if (time !== undefined) { const { error } = await supabase.from("followups").update({ due_time: time }).eq("lead_id", leadId).eq("status", "Pending").eq("due_date", date); if (error) throw error; }
  const rest = old.data.filter((f) => f.due_date !== date).map((f) => f.id);
  if (rest.length) { const { error } = await supabase.from("followups").update({ status: "Completed" }).in("id", rest); if (error) throw error; }
}

export async function patchLead(leadId: string, patch: Record<string, unknown>) {
  const { data, error } = await supabase.from("leads").update(patch as any).eq("id", leadId).select("id");
  if (error) throw error;
  if (!data?.length) throw new Error("You can't change this lead.");
}

export async function log(leadId: string, userId: string, activity_type: string, notes: string | null, transcript: string | null = null) {
  const { error } = await supabase.from("activities").insert({ lead_id: leadId, user_id: userId, activity_type, notes, transcript });
  if (error) throw error;
}

/** Throws before anything is logged if a part fails, so the words can be kept and saved again. */
export async function saveUpdate(leadId: string, userId: string, text: string, changes: Change[]) {
  const patch = Object.assign({}, ...changes.map((c) => c.patch ?? {}));
  if (Object.keys(patch).length) await patchLead(leadId, patch);
  const next = changes.find((c) => c.date);
  if (next?.date) await moveFollowUp(leadId, userId, next.date, next.time, text.trim().slice(0, 300)); // what was just said replaces any earlier plan
  await log(leadId, userId, "Voice update", changes.map((c) => `${c.label}: ${c.value}`).join(" · ") || null, text.trim());
}

export async function addPhotos(leadId: string, userId: string, files: File[], kind: "site" | "card" = "site"): Promise<number> {
  let failed = 0;
  for (const file of files) {
    const small = await compressImage(file).catch(() => file);
    const path = `${userId}/${leadId}/${Date.now()}-${Math.random().toString(36).slice(2)}.${small.name.split(".").pop() ?? "jpg"}`;
    const up = await supabase.storage.from("lead-photos").upload(path, small, { contentType: small.type });
    const { error } = up.error ? up : await supabase.from("photos").insert({ lead_id: leadId, user_id: userId, image_url: supabase.storage.from("lead-photos").getPublicUrl(path).data.publicUrl, image_type: kind });
    if (error) { console.error("photo", error); failed++; }
  }
  return failed;
}

export type LeadForm = Record<"site_name" | "contact_name" | "contact_phone" | "alternate_phone" | "company_name" | "architect_name" | "contractor_name" | "boq_status" | "site_address" | "landmark" | "latitude" | "longitude" | "project_type" | "project_size_sqft" | "num_floors" | "estimated_budget" | "expected_completion" | "stage" | "status" | "priority" | "notes" | "exact_requirement" | "followup_date" | "followup_time" | "city" | "projects_handled" | "person_role" | "firm_type" | "project_kinds" | "live_projects" | "decides" | "email" | "met_at", string>;
export const emptyLead: LeadForm = {
  site_name: "", contact_name: "", contact_phone: "", alternate_phone: "", company_name: "", architect_name: "", contractor_name: "", boq_status: "Not Offered", site_address: "", landmark: "", latitude: "", longitude: "",
  project_type: "", project_size_sqft: "", num_floors: "", estimated_budget: "", expected_completion: "", stage: "", status: "New", priority: "Warm", notes: "", exact_requirement: "", followup_date: "", followup_time: "", city: "", projects_handled: "", person_role: "", firm_type: "", project_kinds: "", live_projects: "", decides: "", email: "", met_at: "",
};
/** Who they are, as the database keeps it. */
export const whoPatch = (f: LeadForm) => { const k = f.project_kinds.split(",").map((x) => x.trim()).filter(Boolean), n = Math.round(Number(f.live_projects)); return { person_role: f.person_role || null, firm_type: f.firm_type || null, project_kinds: k.length ? k : null, city: f.city.trim() || null, live_projects: f.live_projects && Number.isFinite(n) ? n : null, decides: f.decides || null, email: f.email.trim() || null, met_at: f.met_at.trim() || null }; };
/** Spoken values, then anything corrected by hand on top. */
export function toForm(spoken: object, typed: Partial<LeadForm>, source: Source): LeadForm {
  const said: Record<string, string> = {};
  for (const [k, v] of Object.entries(spoken)) if (k in emptyLead) said[k] = Array.isArray(v) ? v.join(", ") : String(v);
  if (source === "Architect Visit" && !said.architect_name && said.contact_name) said.architect_name = said.contact_name;
  if (source === "Meta Ads" && !said.contact_name && said.architect_name) said.contact_name = said.architect_name;
  return { ...emptyLead, ...said, ...typed };
}

/** Saves a new lead. Once the lead itself exists, parts that fail are returned by name: saving again would make a second lead. */
export async function saveLead(f: LeadForm, source: Source, products: string[], photos: File[], transcript: string, userId: string, cards: File[] = []): Promise<{ id: string; missed: string[] }> {
  const num = (s: string) => (s && Number.isFinite(Number(s)) ? Number(s) : null), txt = (s: string) => s.trim() || null;
  const payload: any = {
    owner_id: userId, site_name: txt(f.site_name) ?? txt(f.company_name) ?? txt(f.contact_name) ?? txt(f.architect_name) ?? "Untitled", contact_name: txt(f.contact_name) ?? (source === "Architect Visit" ? txt(f.architect_name) : null),
    contact_phone: txt(f.contact_phone), alternate_phone: txt(f.alternate_phone), company_name: txt(f.company_name), architect_name: txt(f.architect_name), contractor_name: txt(f.contractor_name), lead_type: source, boq_status: f.boq_status || null,
    site_address: txt(f.site_address), landmark: txt(f.landmark), latitude: num(f.latitude), longitude: num(f.longitude), project_type: f.project_type || null, project_size_sqft: num(f.project_size_sqft), num_floors: num(f.num_floors),
    estimated_budget: num(f.estimated_budget), expected_completion: f.expected_completion || null, stage: f.stage || null, status: f.status, priority: f.priority, exact_requirement: txt(f.exact_requirement),
    ...whoPatch(f),
    notes: [f.notes.trim(), f.projects_handled ? `Projects: ${f.projects_handled}` : ""].filter(Boolean).join("\n") || null,
  };
  const { data: lead, error } = await supabase.from("leads").insert(payload).select("id").single();
  if (error) throw error;
  const missed: string[] = [], check = (what: string, e: unknown) => { if (e) { console.error(what, e); missed.push(what); } };
  if (products.length) check("the products", (await supabase.from("lead_products").insert(products.map((product) => ({ lead_id: lead.id, product })))).error);
  if (photos.length) { const n = await addPhotos(lead.id, userId, photos); check(`${n} photo${n > 1 ? "s" : ""}`, n || null); }
  if (cards.length) check("the photo of the card", (await addPhotos(lead.id, userId, cards, "card")) || null);
  const scanned = source === "Business card"; check(scanned ? "the timeline entry" : "your spoken words", (await supabase.from("activities").insert({ lead_id: lead.id, user_id: userId, activity_type: scanned ? "Card scanned" : source, notes: scanned ? (txt(f.met_at) ? `Met at ${f.met_at.trim()}` : null) : txt(f.notes), transcript: txt(transcript) })).error);
  if (f.followup_date) check("the follow-up date", (await supabase.from("followups").insert({ lead_id: lead.id, user_id: userId, due_date: f.followup_date, due_time: f.followup_time || null, reminder_notes: null })).error);
  return { id: lead.id, missed };
}

/** The card of somebody already here: kept with them, and used only for what is still empty. */
export async function addCard(leadId: string, userId: string, lead: Record<string, unknown>, card: Record<string, string | undefined>, met: string, files: File[]) {
  const keys = ["contact_name", "contact_phone", "alternate_phone", "company_name", "person_role", "firm_type", "city", "email", "site_address"], same = (v: unknown) => String(v ?? "").replace(/\D/g, "").slice(-10);
  const patch: Record<string, string> = Object.fromEntries(keys.filter((k) => card[k] && !lead[k] && !(k === "alternate_phone" && same(lead.contact_phone) === same(card[k]))).map((k) => [k, card[k]!])); if (met && !lead.met_at) patch.met_at = met;
  if (Object.keys(patch).length) await patchLead(leadId, patch);
  await log(leadId, userId, "Card scanned", met ? `Met at ${met}` : null); return addPhotos(leadId, userId, files, "card");
}
