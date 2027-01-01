import { createClient } from "@supabase/supabase-js";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { compressImage } from "./image-utils";
import { COPIED, every } from "./today";

// The old FieldVoice database. This is its public browser key (it opens nothing without signing in there).
const OLD_URL = "https://gkzjnnvgfwrfqquucdjt.supabase.co", OLD_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdrempubnZnZndyZnFxdXVjZGp0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzgzMDYxNzIsImV4cCI6MjA5Mzg4MjE3Mn0.gNYD5n0kck3vxXtapfxIhmOipod31w0T7SnjkmyPI48";
/** On the timeline of every copied lead, dated when it was copied. This is what keeps them apart from new leads. */
export { COPIED };

// Nothing in this file writes to the old database: it is only signed in to and read.
const old = () => createClient(OLD_URL, OLD_KEY, { auth: { persistSession: false, autoRefreshToken: false, storageKey: "fieldvoice-old" } });
type Row = Record<string, any>;
const LEAD = ["id", "site_name", "contact_name", "contact_phone", "alternate_phone", "company_name", "architect_name", "contractor_name", "site_address", "landmark", "latitude", "longitude", "project_type", "project_size_sqft", "num_floors", "estimated_budget", "expected_completion", "stage", "status", "priority", "notes", "exact_requirement", "created_at", "updated_at"];
const only = (r: Row, keys: string[]) => Object.fromEntries(keys.filter((k) => k in r).map((k) => [k, r[k]]));
export type Old = { leads: Row[]; products: Row[]; activities: Row[]; followups: Row[]; photos: Row[] };

export async function readOld(email: string, password: string): Promise<Old> {
  const db = old(), { error } = await db.auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.status === 400 ? "FieldVoice didn't accept that email and password." : "asleep");
  const all = (t: string) => every<Row>((a, b) => db.from(t).select("*").order("id").range(a, b));
  const [leads, products, activities, followups, photos] = await Promise.all(["leads", "lead_products", "activities", "followups", "photos"].map(all));
  const ids = new Set(leads.map((l) => l.id)), mine = (r: Row[]) => r.filter((x) => ids.has(x.lead_id));
  await db.auth.signOut({ scope: "local" }).catch(() => {});
  return { leads, products: mine(products), activities: mine(activities), followups: mine(followups), photos: mine(photos) };
}

/** Old numbers are kept, so copying again only adds what is missing and never changes a lead already here. */
export function rowsFor(o: Old, user: string, copied: Set<string>, now = new Date().toISOString()) {
  return {
    leads: o.leads.map((l) => ({ ...only(l, LEAD), owner_id: user })),
    marks: o.leads.filter((l) => !copied.has(l.id)).map((l) => ({ lead_id: l.id, user_id: user, activity_type: COPIED, notes: null, transcript: null, created_at: now })),
    lead_products: o.products.map((p) => only(p, ["id", "lead_id", "product", "created_at"])),
    activities: o.activities.map((a) => ({ ...only(a, ["id", "lead_id", "activity_type", "notes", "transcript", "created_at"]), user_id: user })),
    followups: o.followups.map((f) => ({ ...only(f, ["id", "lead_id", "due_date", "due_time", "reminder_notes", "outcome", "status", "created_at", "updated_at"]), user_id: user })),
  };
}

export async function copyOld(o: Old, user: string, say: (s: string) => void): Promise<{ photosMissed: number }> {
  const db = supabase as any, r = rowsFor(o, user, new Set((await marks()).map((m) => m.lead_id)));
  const add = async (t: string, rows: Row[]) => { for (let i = 0; i < rows.length; i += 200) { const { error } = await db.from(t).upsert(rows.slice(i, i + 200), { onConflict: "id", ignoreDuplicates: true }); if (error) throw error; } };
  // Each batch of leads is marked at once, so none of them can pass for a new lead if the copy stops half way.
  say("Copying the leads…");
  for (let i = 0; i < r.leads.length; i += 100) {
    const part = r.leads.slice(i, i + 100) as Row[], ids = new Set(part.map((l) => l.id)); await add("leads", part);
    const m = r.marks.filter((x) => ids.has(x.lead_id)); if (m.length) { const { error } = await db.from("activities").insert(m); if (error) throw error; }
  }
  say("Copying notes and dates…"); await add("lead_products", r.lead_products); await add("activities", r.activities); await add("followups", r.followups);
  // Photos are copied as files: the old address stops working once that database is gone.
  const have = new Set((await every<Row>((a, b) => supabase.from("photos").select("id").order("id").range(a, b))).map((p) => p.id)), todo = o.photos.filter((p) => !have.has(p.id));
  let photosMissed = 0;
  for (const [i, p] of todo.entries()) {
    say(`Copying photo ${i + 1} of ${todo.length}…`);
    try {
      const got = await fetch(p.image_url); if (!got.ok) throw new Error(String(got.status));
      const blob = await got.blob(), type = blob.type || "image/jpeg", file = await compressImage(new File([blob], `photo.${type.split("/")[1] ?? "jpg"}`, { type })).catch(() => blob);
      const path = `${user}/${p.lead_id}/${p.id}.${file.type.split("/")[1]?.replace("jpeg", "jpg") ?? "jpg"}`, bucket = supabase.storage.from("lead-photos");
      const up = await bucket.upload(path, file, { contentType: file.type }); if (up.error && !/exist|duplicate/i.test(up.error.message)) throw up.error;
      const { error } = await db.from("photos").insert({ id: p.id, lead_id: p.lead_id, user_id: user, image_type: p.image_type, created_at: p.created_at, image_url: bucket.getPublicUrl(path).data.publicUrl }); if (error) throw error;
    } catch (e) { console.error("photo", e); photosMissed++; }
  }
  return { photosMissed };
}

const marks = () => every<{ lead_id: string; created_at: string }>((a, b) => supabase.from("activities").select("lead_id, created_at").eq("activity_type", COPIED).order("id").range(a, b));
/** The copied leads; empty until something was copied. */
export const useCopied = () => useQuery({ queryKey: ["copied-leads"], queryFn: async () => new Set((await marks()).map((m) => m.lead_id)) });
/** Limits a query on leads to one side. `select` has to include WHICH[side]. */
export const WHICH = { new: "old:activities(id)", old: "old:activities!inner(id)" } as const;
export const side = (q: any, which: keyof typeof WHICH) => { q = q.eq("old.activity_type", COPIED); return which === "new" ? q.is("old", null) : q; };
