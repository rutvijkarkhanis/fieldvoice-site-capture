import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Mic } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { openedContact, setOpened, type Opened } from "@/lib/draft";
import { addDays } from "@/lib/follow-up";
import { log, setNextFollowUp } from "@/lib/lead-actions";
import { useCapture } from "./Capture";

/** What was started (a message or a call) and not yet answered for. Shared by every page, kept across a reload. */
export function useOpened() {
  const { user } = useAuth(), [o, set] = useState<Opened | null>(() => openedContact(user?.id));
  useEffect(() => { const f = () => set(openedContact(user?.id)); f(); addEventListener("crm-opened", f); return () => removeEventListener("crm-opened", f); }, [user?.id]);
  return o;
}

const big = "min-h-14 w-full rounded-2xl px-4 text-lg font-semibold disabled:opacity-60";
export function Outcome({ o }: { o: Opened }) {
  const qc = useQueryClient(), { open } = useCapture(), [next, setNext] = useState(o.next), [busy, setBusy] = useState(false);
  const save = async (type: string, notes: string | null, date: string) => {
    setBusy(true);
    try { if (date) await setNextFollowUp(o.lead, o.user, date, null); await log(o.lead, o.user, type, notes); setOpened(null); toast.success(`Next: ${new Date(`${date}T00:00`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" })}`); qc.invalidateQueries(); }
    catch (e: any) { toast.error(`Not saved: ${e.message ?? "please try again"}`); } finally { setBusy(false); }
  };
  return (
    <section aria-label="What happened?" className="paper rise space-y-4 rounded-3xl p-5">
      <h2 className="text-[1.7rem] leading-tight">{o.kind === "message" ? `Did it go to ${o.name}?` : `How did it go with ${o.name}?`}</h2>
      {o.kind === "message" ? (
        <>
          <label className="flex items-center justify-between gap-3"><span className="text-muted-foreground">Then speak again on</span><input type="date" min={addDays(1)} value={next} onChange={(e) => setNext(e.target.value)} className="min-h-12 rounded-xl bg-secondary px-3 text-lg font-semibold" /></label>
          <button type="button" disabled={busy || !next} onClick={() => save("WhatsApp sent", o.text, next)} className={`${big} bg-primary text-primary-foreground`}>{busy ? "Saving…" : "Yes, sent"}</button>
        </>
      ) : (
        <>
          <button type="button" onClick={() => open({ id: o.lead, name: o.name })} className={`${big} flex items-center justify-center gap-2 bg-primary text-primary-foreground`}><Mic className="h-6 w-6" />Say what happened</button>
          <button type="button" disabled={busy} onClick={() => save("Call", "No answer", addDays(1))} className={`${big} bg-secondary`}>No answer, try tomorrow</button>
        </>)}
      <button type="button" disabled={busy} onClick={() => setOpened(null)} className="min-h-11 w-full text-muted-foreground">{o.kind === "message" ? "I didn't send it" : "I didn't call"}</button>
    </section>
  );
}
