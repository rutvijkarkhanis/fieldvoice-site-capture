import { useEffect, useMemo, useState } from "react";
import { format, parseISO } from "date-fns";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { parseVoice, type Spoken } from "@/lib/voice-parse";
import { takeHandover } from "@/lib/draft";
import { setNextFollowUp } from "@/lib/lead-actions";
import { VoiceBox } from "./VoiceBox";

type Change = { key: string; label: string; value: string; patch?: Record<string, unknown>; date?: string };
const PROGRESS = [["status", "Status"], ["boq_status", "BOQ"], ["stage", "Stage"], ["priority", "Priority"]] as const;
const FILL: [keyof Spoken, string][] = [
  ["contact_name", "Contact"], ["contact_phone", "Phone"], ["architect_name", "Architect"], ["contractor_name", "Contractor"], ["company_name", "Company"],
  ["site_address", "Address"], ["landmark", "Landmark"], ["project_type", "Type"], ["project_size_sqft", "Size (sqft)"], ["num_floors", "Floors"], ["estimated_budget", "Budget ₹"],
];

/** What the spoken words would change on this lead. Details already filled in are never overwritten by voice, only the progress ones. */
export function changesFor(lead: any, text: string, now = new Date()): Change[] {
  const s = parseVoice(text, now), out: Change[] = [];
  for (const [k, label] of PROGRESS) if (s[k] && s[k] !== lead[k]) out.push({ key: k, label, value: s[k]!, patch: { [k]: s[k] } });
  if (s.followup_date) out.push({ key: "followup", label: "Next follow-up", value: format(parseISO(s.followup_date), "EEE d MMM"), date: s.followup_date });
  if (s.exact_requirement && !(lead.exact_requirement ?? "").includes(s.exact_requirement))
    out.push({ key: "req", label: "Requirement", value: s.exact_requirement, patch: { exact_requirement: [lead.exact_requirement, s.exact_requirement].filter(Boolean).join("\n") } });
  for (const [k, label] of FILL) if (s[k] && !lead[k]) out.push({ key: k, label, value: String(s[k]), patch: { [k]: s[k] } });
  return out;
}

export function VoiceUpdate({ lead, userId, onSaved }: { lead: any; userId?: string; onSaved: () => void }) {
  const [text, setText] = useState("");
  const [off, setOff] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  useEffect(() => { const t = takeHandover(lead.id); if (t) setText(t); }, [lead.id]);
  const changes = useMemo(() => changesFor(lead, text), [lead, text]);
  const on = changes.filter((c) => !off.has(c.key));

  const save = async () => {
    if (!userId || !text.trim()) return;
    setBusy(true);
    try {
      // if anything fails, the words stay in the box and can be saved again
      const patch = Object.assign({}, ...on.map((c) => c.patch ?? {}));
      if (Object.keys(patch).length) {
        const { data, error } = await supabase.from("leads").update(patch).eq("id", lead.id).select("id");
        if (error) throw error;
        if (!data?.length) throw new Error("You can't change this lead.");
      }
      const date = on.find((c) => c.date)?.date;
      if (date) await setNextFollowUp(lead.id, userId, date, text.trim().slice(0, 300));
      const { error } = await supabase.from("activities").insert({ lead_id: lead.id, user_id: userId, activity_type: "Voice update", notes: on.map((c) => `${c.label}: ${c.value}`).join(" · ") || null, transcript: text.trim() });
      if (error) throw error;
      toast.success("Update saved");
      setText(""); setOff(new Set()); onSaved();
    } catch (e: any) { toast.error(`Not saved: ${e.message ?? "please try again"}`); }
    finally { setBusy(false); }
  };
  const toggle = (k: string) => setOff((o) => { const n = new Set(o); if (!n.delete(k)) n.add(k); return n; });

  return (
    <VoiceBox text={text} onText={setText} title="Say what happened" hint="“Spoke to him, quotation sent, follow up next Tuesday”">
      {text.trim() && (
        <>
          {changes.length > 0 ? (
            <ul aria-label="Changes">
              {changes.map((c) => (
                <li key={c.key}>
                  <label className="flex min-h-11 items-center gap-3 text-sm">
                    <input type="checkbox" className="h-5 w-5 shrink-0 accent-primary" checked={!off.has(c.key)} onChange={() => toggle(c.key)} />
                    <span><span className="text-muted-foreground">{c.label}:</span> <strong>{c.value}</strong></span>
                  </label>
                </li>))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">This will be saved as a note on the timeline.</p>}
          <Button onClick={save} disabled={busy} size="lg" className="w-full">{busy ? "Saving…" : "Save update"}</Button>
        </>)}
    </VoiceBox>
  );
}
