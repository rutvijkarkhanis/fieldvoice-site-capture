import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { ChevronRight, Clock, MessageCircle, Phone } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/AppShell";
import { ScanCard, useCapture } from "@/components/app/Capture";
import { DayDrawing } from "@/components/app/Drawing";
import { Outcome, useOpened } from "@/components/app/Outcome";
import { ComingUp, Lately, OldLeads, RemindersOff, Standing, Street } from "@/components/app/Overview";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { setOpened } from "@/lib/draft";
import { addDays } from "@/lib/follow-up";
import { MessagePicker } from "@/components/app/MessagePicker";
import { fill, gapAfter, useMessageFor } from "@/lib/saved-messages";
import { moveFollowUp, patchLead, setNextFollowUp } from "@/lib/lead-actions";
import { callName, loadDay, type Turn } from "@/lib/today";
import { phoneIntl } from "@/lib/voice-parse";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [{ title: "Now — Cunstruct CRM" }] }),
  component: () => <AppShell bare><Now /></AppShell>,
});

const COUNT = ["No one", "One person", "Two people", "Three people", "Four people", "Five people", "Six people", "Seven people", "Eight people"];

function Now() {
  const { data, error, refetch } = useQuery({ queryKey: ["day"], queryFn: loadDay, retry: 1, refetchOnWindowFocus: true });
  const opened = useOpened();
  const front = opened?.lead ?? data?.turns[0]?.lead.id ?? "";
  useEffect(() => { scrollTo({ top: 0 }); }, [front]);
  if (error) return <div className="sheet-bg grid min-h-screen place-content-center gap-4 px-6 text-center"><p role="alert" className="text-xl">Couldn't load your day.</p><button onClick={() => refetch()} className="min-h-14 rounded-full bg-primary px-8 text-lg font-semibold text-primary-foreground">Try again</button></div>;
  const turns = (data?.turns ?? []).filter((t) => t.lead.id !== opened?.lead), left = turns.length + (opened ? 1 : 0), done = data?.done ?? 0, current = opened ? undefined : turns[0], rest = opened ? turns : turns.slice(1);
  const title = !data ? "" : data.total === 0 ? "Who did you meet last?" : left === 0 ? (done ? "That's everyone for today." : "Nobody is waiting today.") : done ? `${left} to go.` : `${COUNT[left] ?? `${left} people`} to reach today.`;
  return (
    <>
      <header className="sheet-bg relative overflow-hidden pt-[env(safe-area-inset-top)]">
        <div className="relative z-10 px-5 pt-4"><div className="flex items-center justify-between"><p className="text-base text-muted-foreground">{format(new Date(), "EEEE, d MMMM")}</p><ScanCard /></div><h1 className={data?.total ? "mt-3 h-[6.2rem] max-w-[11.5ch] text-[1.625rem] leading-[1.06]" : "mt-1 min-h-[2.2em] max-w-[11ch] text-[1.875rem] leading-[1.05]"}>{title}</h1></div>
        {data && <DayDrawing done={done} total={done + left} className={data.total ? "absolute bottom-1 right-[-3rem] h-[6.9rem] w-[13.2rem]" : "mx-auto -mt-4 h-[24rem] w-full"} />}
      </header>
      <div className={left ? "relative z-10 space-y-9 px-4" : "space-y-9 px-4 pt-4"}>
        {opened && <Outcome key={opened.lead + opened.kind} o={opened} />}
        {current && <Person key={current.lead.id} t={current} />}
        {data?.total === 0 && <p className="px-1 text-xl text-muted-foreground">Tap the mic and tell it like you'd tell a colleague. It fills in the rest.</p>}
        {rest.length > 0 && (
          <section><h2 className="px-1 pb-1 text-lg">After that</h2>
            <ul className="divide-y divide-border">{rest.map((t) => <li key={t.lead.id}><Link to="/leads/$id" params={{ id: t.lead.id }} className="flex min-h-16 items-center gap-3 px-1 py-2"><span className="min-w-0 flex-1"><span className="block truncate text-lg font-semibold">{callName(t.lead)}</span><span className="block truncate text-muted-foreground">{t.why}</span></span><ChevronRight className="h-5 w-5 text-muted-foreground" /></Link></li>)}</ul></section>)}
        {!!data?.waiting && <p className="px-1 text-muted-foreground">{data.waiting} more {data.waiting === 1 ? "has" : "have"} gone quiet. They can wait until tomorrow.</p>}
        {data && <><RemindersOff /><OldLeads /><ComingUp later={data.later} /><Street people={data.people} /><Standing people={data.people} /><Lately people={data.people} /></>}
      </div>
    </>
  );
}

/** The one person to deal with now: why them, what was last said, and words ready to send. */
function Person({ t }: { t: Turn }) {
  const { user } = useAuth(), qc = useQueryClient(), { open } = useCapture(), l = t.lead, name = callName(l), phone = phoneIntl(l.contact_phone);
  const m = useMessageFor(l, t.days), [chosen, setChosen] = useState<string | null>(null), [typed, setTyped] = useState<string | null>(null);
  const saved = chosen === null ? m.best : m.all.find((x) => x.id === chosen), text = typed ?? (saved ? fill(saved.body, l) : m.usual);
  const [later, setLater] = useState(false), [on, setOn] = useState(addDays(1)), [at, setAt] = useState(""), [busy, setBusy] = useState(false);
  const { data: last } = useQuery({ queryKey: ["last-words", l.id], queryFn: async () => { const { data, error } = await supabase.from("activities").select("notes, transcript, created_at").eq("lead_id", l.id).order("created_at", { ascending: false }).limit(5); if (error) throw error; return data.find((a) => a.transcript || a.notes) ?? null; } });
  const start = (kind: "message" | "call") => user && setTimeout(() => setOpened({ user: user.id, lead: l.id, name, kind, text, next: addDays(gapAfter(m.all, l.status, m.had, kind === "message" ? saved : undefined)), ...(kind === "message" && saved ? { saved: { id: saved.id, media: saved.media } } : {}) }), 0); // after the link itself has opened
  const act = async (f: () => Promise<void>, said: string) => { setBusy(true); try { await f(); toast.success(said); qc.invalidateQueries(); } catch (e: any) { toast.error(`Not saved: ${e.message ?? "please try again"}`); setBusy(false); } };
  const words = last?.transcript || last?.notes;
  return (
    <section aria-label={name} className="paper rise rounded-3xl p-4 shadow-2xl shadow-black/50">
      <p className={t.late ? "font-semibold text-destructive" : "font-medium text-muted-foreground"}>{t.why}</p>
      <Link to="/leads/$id" params={{ id: l.id }} className="block"><h2 className="break-words text-[1.5rem] leading-[1.1]">{name}</h2>
        <p className="text-muted-foreground">{[name !== l.site_name && l.site_name, l.status === "New" ? null : l.status].filter(Boolean).join(", ")}</p></Link>
      {words && <p className="mt-2.5 line-clamp-2 leading-snug"><span className="text-muted-foreground">{format(new Date(last!.created_at), "d MMM")}: </span>{words}</p>}
      {phone && !m.ready ? <p className="mt-3 min-h-40 text-muted-foreground">Choosing the message…</p> : phone ? (
        <>
          <MessagePicker all={m.all} saved={saved} had={m.had} onPick={(id) => { setChosen(id); setTyped(null); }} />
          <textarea aria-label="Message" value={text} onChange={(e) => setTyped(e.target.value)} rows={Math.min(7, Math.ceil(text.length / 36))} className="field-sizing-content mt-3 block w-full resize-none rounded-2xl rounded-br-md bg-[#dcf5e3] px-3.5 py-2.5 text-base leading-snug text-[#10261a]" />
          <div className="mt-3 flex gap-2">
            <a href={`https://wa.me/${phone}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" onClick={() => start("message")} className="flex min-h-14 flex-1 items-center justify-center gap-2 rounded-full bg-primary text-lg font-semibold text-primary-foreground"><MessageCircle className="h-6 w-6" />WhatsApp</a>
            <a href={`tel:+${phone}`} onClick={() => start("call")} aria-label={`Call ${name}`} className="grid h-14 w-14 place-items-center rounded-full bg-secondary"><Phone className="h-6 w-6" /></a>
            <button type="button" aria-label="Later" aria-expanded={later} onClick={() => setLater(!later)} className="grid h-14 w-14 place-items-center rounded-full bg-secondary"><Clock className="h-6 w-6" /></button>
          </div>
        </>
      ) : (
        <div className="mt-4 grid grid-cols-2 gap-2"><button type="button" onClick={() => open({ id: l.id, name })} className="min-h-14 rounded-full bg-primary text-lg font-semibold text-primary-foreground">Say their number</button><button type="button" aria-expanded={later} onClick={() => setLater(!later)} className="min-h-14 rounded-full bg-secondary text-lg font-semibold">Later</button></div>)}
      {later && user && (
        <div role="group" aria-label="Move to" className="rise mt-3 grid grid-cols-2 gap-2 text-base font-semibold">
          {([["Tomorrow", 1], ["In 3 days", 3], ["Next week", 7]] as const).map(([w, n]) => <button key={w} type="button" disabled={busy} onClick={() => act(() => moveFollowUp(l.id, user.id, addDays(n), null), `${name}: ${w.toLowerCase()}`)} className="min-h-12 rounded-full bg-secondary">{w}</button>)}
          <button type="button" disabled={busy} onClick={() => act(() => moveFollowUp(l.id, user.id, addDays(30), null), `${name}: in a month`)} className="min-h-12 rounded-full bg-secondary">In a month</button>
          <input type="date" aria-label="Day" min={addDays(0)} value={on} onChange={(e) => setOn(e.target.value)} className="min-h-12 min-w-0 rounded-2xl border border-input px-3" /><input type="time" aria-label="Time" value={at} onChange={(e) => setAt(e.target.value)} className="min-h-12 min-w-0 rounded-2xl border border-input px-3" /><button type="button" disabled={busy || !on} onClick={() => act(() => moveFollowUp(l.id, user.id, on, at || null), `${name}: ${format(parseISO(on), "EEEE d MMM")}`)} className="min-h-12 rounded-full bg-primary text-primary-foreground">Set this day</button>
          <button type="button" disabled={busy} onClick={() => confirm(`Stop following up with ${name}? They stay in People.`) && act(async () => { await patchLead(l.id, { status: "Dormant" }); await setNextFollowUp(l.id, user.id, null, null); }, "Stopped")} className="min-h-12 rounded-full text-destructive">Stop asking</button>
        </div>)}
    </section>
  );
}
