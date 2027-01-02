import { useCopied } from "@/lib/fieldvoice";
import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { format, formatDistanceToNowStrict, parseISO } from "date-fns";
import { supabase } from "@/integrations/supabase/client";
import { STATUSES } from "@/lib/constants";
import { addDays } from "@/lib/follow-up";
import { keepDevice, myReminders } from "@/lib/push";
import { callName, COPIED, type Ahead, type Lead } from "@/lib/today";
import { cn } from "@/lib/utils";
import { SiteDrawing } from "./Drawing";

export const clock = (t: string) => format(parseISO(`2000-01-01T${t}`), "h:mm a");
const row = "flex min-h-14 items-center justify-between gap-3 px-1";

/** The next two weeks at a glance. A day with somebody on it can be tapped to see who. */
export function ComingUp({ later }: { later: Ahead[] }) {
  const [day, setDay] = useState<string | null>(null), days = useMemo(() => Array.from({ length: 14 }, (_, i) => addDays(i + 1)), []);
  const on = (d: string) => later.filter((t) => t.date === d).length, list = later.filter((t) => !day || t.date === day), beyond = later.filter((t) => t.date > days[13]).length;
  if (!later.length) return null;
  return (
    <section aria-label="Coming up"><h2 className="px-1 text-2xl">Coming up</h2>
      <div className="mt-3 grid grid-cols-7 gap-1.5 text-center">
        {days.slice(0, 7).map((d) => <span key={d} aria-hidden className="text-sm text-muted-foreground">{format(parseISO(d), "EEE")}</span>)}
        {days.map((d) => { const n = on(d); return (
          <button key={d} type="button" disabled={!n} aria-pressed={day === d} aria-label={`${format(parseISO(d), "EEEE d MMMM")}: ${n} ${n === 1 ? "person" : "people"}`} onClick={() => setDay(day === d ? null : d)} className={cn("flex h-14 flex-col items-center justify-center rounded-2xl leading-none", day === d ? "bg-foreground text-background" : n ? "bg-card" : "text-muted-foreground")}>
            <span className={cn("text-lg", n > 0 && "font-semibold")}>{format(parseISO(d), "d")}</span>
            <span aria-hidden className="mt-1.5 flex h-1.5 gap-1">{Array.from({ length: Math.min(n, 4) }, (_, i) => <span key={i} className="h-1.5 w-1.5 rounded-full bg-primary" />)}</span>
          </button>); })}
      </div>
      <ul className="mt-2 divide-y divide-border">{list.slice(0, day ? 20 : 4).map((t) => <li key={t.lead.id}><Link to="/leads/$id" params={{ id: t.lead.id }} className={row}><span className="truncate text-lg font-semibold">{callName(t.lead)}</span><span className="shrink-0 text-muted-foreground">{format(parseISO(t.date), "EEE d MMM")}{t.time ? `, ${clock(t.time)}` : ""}</span></Link></li>)}</ul>
      {!day && beyond > 0 && later.length > 4 && <p className="px-1 pt-1 text-muted-foreground">{beyond} more after that fortnight.</p>}
    </section>
  );
}

/** Everyone recorded, as a street: each person is their building, drawn as far as it is built. */
export function Street({ people, now = Date.now() }: { people: Lead[]; now?: number }) {
  const fresh = people.filter((l) => now - Date.parse(l.created_at) < 7 * 864e5).length;
  if (!people.length) return null;
  return (
    <section aria-label="Everyone so far">
      <div className="flex items-baseline justify-between px-1"><h2 className="text-2xl">{people.length} {people.length === 1 ? "person" : "people"} so far</h2>{fresh > 0 && <span className="text-muted-foreground">{fresh} new this week</span>}</div>
      <ul className="-mx-4 mt-2 flex snap-x scroll-px-4 gap-1 overflow-x-auto px-4 [scrollbar-width:none]">
        {people.slice(0, 14).map((l) => <li key={l.id} className="w-[6.4rem] shrink-0 snap-start"><Link to="/leads/$id" params={{ id: l.id }} className="block pb-1"><span aria-hidden className="block h-24 overflow-hidden border-b border-border px-2"><SiteDrawing small stage={l.stage} floors={l.num_floors} className="h-full w-full" /></span><span className="mt-2 block truncate px-1 text-center font-semibold">{callName(l)}</span><span className="block truncate px-1 text-center text-sm text-muted-foreground">{l.person_role ?? l.firm_type ?? l.stage ?? l.status}</span></Link></li>)}
        <li className="w-[6.4rem] shrink-0 snap-start"><Link to="/leads" className="grid h-24 place-items-center rounded-2xl bg-card px-2 text-center font-semibold">See everyone</Link></li>
      </ul>
    </section>
  );
}

/** How many people are at each step. One measure, one colour; the number is always written out, and a row opens those people. */
export function Standing({ people }: { people: Lead[] }) {
  const rows = STATUSES.map((s) => [s, people.filter((l) => l.status === s).length] as const).filter(([, n]) => n), most = Math.max(1, ...rows.map(([, n]) => n));
  if (people.length < 2) return null;
  return (
    <section aria-label="Where they stand"><h2 className="px-1 text-2xl">Where they stand</h2>
      <ul className="mt-1">{rows.map(([s, n]) => <li key={s}><Link to="/leads" search={{ status: s }} aria-label={`${s}: ${n}`} className="grid min-h-11 grid-cols-[8rem_1fr_2rem] items-center gap-3 px-1"><span className="truncate">{s}</span><span aria-hidden className="block h-3"><span className="block h-3 rounded-r bg-primary" style={{ width: `${(n / most) * 100}%` }} /></span><span className="text-right font-semibold tabular-nums">{n}</span></Link></li>)}</ul>
    </section>
  );
}

type Entry = { id: string; lead_id: string; created_at: string; activity_type: string; notes: string | null; transcript: string | null };
const DID: Record<string, string> = { "WhatsApp sent": "You sent: ", Call: "You called: " };
/** The last things recorded, in the words that were said. */
export function Lately({ people }: { people: Lead[] }) {
  const [all, setAll] = useState(false), by = useMemo(() => new Map(people.map((l) => [l.id, l])), [people]);
  const { data, isError } = useQuery({ queryKey: ["lately"], enabled: people.length > 0, queryFn: async () => { const { data, error } = await supabase.from("activities").select("id, lead_id, created_at, activity_type, notes, transcript").neq("activity_type", "Status change").neq("activity_type", COPIED).order("created_at", { ascending: false }).limit(60); if (error) throw error; return data as Entry[]; } });
  const list = (data ?? []).filter((e) => by.has(e.lead_id)).slice(0, all ? 20 : 4), more = (data ?? []).filter((e) => by.has(e.lead_id)).length > 4;
  if (isError) return <p className="px-1 text-muted-foreground">Couldn't load your recent notes.</p>;
  if (!list.length) return null;
  return (
    <section aria-label="Lately recorded"><h2 className="px-1 text-2xl">Lately recorded</h2>
      <ul className="divide-y divide-border">{list.map((e) => <li key={e.id}><Link to="/leads/$id" params={{ id: e.lead_id }} className="block px-1 py-3"><span className="flex items-baseline justify-between gap-3"><span className="truncate text-lg font-semibold">{callName(by.get(e.lead_id)!)}</span><span className="shrink-0 text-sm text-muted-foreground">{Date.now() - Date.parse(e.created_at) < 6e4 ? "just now" : formatDistanceToNowStrict(new Date(e.created_at), { addSuffix: true })}</span></span><span className="line-clamp-2 text-muted-foreground">{DID[e.activity_type]}{e.transcript || e.notes || e.activity_type}</span></Link></li>)}</ul>
      {more && !all && <button type="button" onClick={() => setAll(true)} className="min-h-11 px-1 underline underline-offset-4">Show more</button>}
    </section>
  );
}

/** Says so while no reminder would reach anyone. */
export function RemindersOff() {
  const { data } = useQuery({ queryKey: ["reminders-on"], retry: false, queryFn: async () => { const m = await myReminders(); await keepDevice(m).catch(() => false); return m.enabled && (m.devices.length > 0 || m.email); } });
  return data === false ? <Link to="/reminders" className="flex min-h-14 items-center justify-between gap-3 rounded-2xl bg-card px-4"><span>Reminders are off</span><span className="font-semibold text-primary">Turn on</span></Link> : null;
}

/** Stays until the leads from the old FieldVoice app have been copied here. */
export function OldLeads({ className = "" }: { className?: string }) {
  const { data } = useCopied();
  return data && !data.size ? <Link to="/fieldvoice" className={`flex min-h-14 items-center justify-between gap-3 rounded-2xl bg-card px-4 ${className}`}><span>Old FieldVoice leads</span><span className="shrink-0 font-semibold text-primary">Bring them in</span></Link> : null;
}
