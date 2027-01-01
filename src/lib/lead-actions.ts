import { supabase } from "@/integrations/supabase/client";
import { isoDay } from "./voice-parse";

/** Sets the next follow-up and closes the ones that were due. Safe to repeat after a failure: the same date is not added twice. */
export async function setNextFollowUp(leadId: string, userId: string, date: string, note: string | null) {
  const old = await supabase.from("followups").select("id,due_date").eq("lead_id", leadId).eq("status", "Pending");
  if (old.error) throw old.error;
  if (!old.data.some((f) => f.due_date === date)) {
    const { error } = await supabase.from("followups").insert({ lead_id: leadId, user_id: userId, due_date: date, reminder_notes: note });
    if (error) throw error;
  }
  const done = old.data.filter((f) => f.due_date <= isoDay(new Date()) && f.due_date !== date).map((f) => f.id);
  if (done.length) { const { error } = await supabase.from("followups").update({ status: "Completed" }).in("id", done); if (error) throw error; }
}
