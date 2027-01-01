import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Mic } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { openedContact, setOpened, type Opened } from "@/lib/draft";
import { addDays } from "@/lib/follow-up";
import { log, setNextFollowUp } from "@/lib/lead-actions";
import { describe, recordSent, useMediaFiles } from "@/lib/saved-messages";
import { useCapture } from "./Capture";

/** What was started (a message or a call) and not yet answered for. Shared by every page, kept across a reload. */
export function useOpened() {
  const { user } = useAuth(), [o, set] = useState<Opened | null>(() => openedContact(user?.id));
  useEffect(() => { const f = () => set(openedContact(user?.id)); f(); addEventListener("crm-opened", f); return () => removeEventListener("crm-opened", f); }, [user?.id]);
  return o;
}

const big = "min-h-14 w-full rounded-2xl px-4 text-lg font-semibold disabled:opacity-60";
export function Outcome({ o }: { o: Opened }) {
  const qc = useQueryClient(), { open } = useCapture(), [next, setNext] = useState(o.next), [busy, setBusy] = useState(false), [shared, setShared] = useState(false);
  const media = o.saved?.media ?? [], { data: files, isError, refetch } = useMediaFiles(media), what = describe(media), sharable = !!files && !!navigator.canShare?.({ files });
  const share = async () => { try { await navigator.share({ files }); setShared(true); } catch (e: any) { if (e?.name !== "AbortError") toast.error("The phone couldn't open sharing. Try again."); } };
  const save = async (type: string, notes: string | null, date: string) => {
    setBusy(true);
    try { if (date) await setNextFollowUp(o.lead, o.user, date, null); if (type === "WhatsApp sent" && o.saved) await recordSent(o.saved.id, o.lead, o.user); await log(o.lead, o.user, type, notes); setOpened(null); toast.success(`Next: ${new Date(`${date}T00:00`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" })}`); qc.invalidateQueries(); }
    catch (e: any) { toast.error(`Not saved: ${e.message ?? "please try again"}`); } finally { setBusy(false); }
  };
  return (
    <section aria-label="What happened?" className="paper rise space-y-4 rounded-3xl p-5">
      <h2 className="text-[1.375rem] leading-tight">{o.kind === "message" ? `Did it go to ${o.name}?` : `How did it go with ${o.name}?`}</h2>
      {o.kind === "message" ? (
        <>
          {media.length > 0 && (isError ? <button type="button" onClick={() => refetch()} className={`${big} bg-secondary`}>Couldn't load {what}. Try again</button>
            : files && !sharable ? <div className="space-y-2"><p className="text-muted-foreground">This browser can't share files. Save them and attach them in WhatsApp.</p>{files.map((f, i) => <SaveFile key={i} f={f} />)}</div>
            : <div><button type="button" disabled={!files} onClick={share} className={`${big} ${shared ? "bg-secondary" : "bg-primary text-primary-foreground"}`}>{!files ? `Getting ${what} ready…` : shared ? `Send ${what} again` : `Now send ${what}`}</button>{!shared && <p className="mt-2 text-muted-foreground">Choose WhatsApp, then {o.name}.</p>}</div>)}
          <label className="flex items-center justify-between gap-3"><span className="text-muted-foreground">Then speak again on</span><input type="date" min={addDays(1)} value={next} onChange={(e) => setNext(e.target.value)} className="min-h-12 rounded-xl bg-secondary px-3 text-lg font-semibold" /></label>
          <button type="button" disabled={busy || !next} onClick={() => save("WhatsApp sent", o.text, next)} className={`${big} ${media.length && sharable && !shared ? "bg-secondary" : "bg-primary text-primary-foreground"}`}>{busy ? "Saving…" : "Yes, sent"}</button>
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

function SaveFile({ f }: { f: File }) {
  const [url, setUrl] = useState(""); useEffect(() => { const u = URL.createObjectURL(f); setUrl(u); return () => URL.revokeObjectURL(u); }, [f]);
  return <a href={url} download={f.name} className="flex min-h-12 items-center rounded-2xl bg-secondary px-4 font-semibold"><span className="truncate">Save {f.name}</span></a>;
}
