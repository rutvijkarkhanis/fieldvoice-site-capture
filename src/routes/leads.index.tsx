import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { formatDistanceToNowStrict } from "date-fns";
import { Search, X } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { OldLeads } from "@/components/app/Overview";
import { ScanCard } from "@/components/app/Capture";
import { SiteDrawing } from "@/components/app/Drawing";
import { supabase } from "@/integrations/supabase/client";
import { Sides } from "@/components/app/Sides";
import { useCopied } from "@/lib/fieldvoice";
import { STATUSES } from "@/lib/constants";
import { callName, every, LEAD, type Lead } from "@/lib/today";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/leads/")({
  validateSearch: (s: Record<string, unknown>): { status?: string } => ((STATUSES as readonly unknown[]).includes(s.status) ? { status: s.status as string } : {}),
  head: () => ({ meta: [{ title: "People — Cunstruct CRM" }] }),
  component: () => <AppShell bare><People /></AppShell>,
});

const PAGE = 40;
/** Ways to narrow the list. One appears only when somebody has that detail. */
const BY: [string, string, (l: Lead) => (string | null | undefined)[]][] = [["firm", "Any firm", (l) => [l.firm_type]], ["role", "Any role", (l) => [l.person_role]], ["kind", "Any work", (l) => l.project_kinds ?? []], ["city", "Any city", (l) => [l.city]], ["met", "Met anywhere", (l) => [l.met_at]]];
function People() {
  const { data, error, refetch } = useQuery({ queryKey: ["people"], queryFn: () => every<Lead>((a, b) => supabase.from("leads").select(LEAD).order("updated_at", { ascending: false }).order("id").range(a, b)) });
  const { data: copied, isError: lost, refetch: again } = useCopied(), [which, setWhich] = useState<"new" | "old">("new");
  const [q, setQ] = useState(""), [status, setStatus] = useState<string | null>(Route.useSearch().status ?? null), [by, setBy] = useState<Record<string, string>>({}), [shown, setShown] = useState(PAGE);
  const both = useMemo(() => { const w = q.toLowerCase().trim().split(/\s+/).filter(Boolean), n = q.replace(/\D/g, ""); return (data ?? []).filter((l) => { const t = [l.site_name, l.contact_name, l.architect_name, l.site_address, l.company_name, l.firm_type, l.person_role, l.city, l.email, l.met_at, ...(l.project_kinds ?? [])].join(" ").toLowerCase(); return !w.length || w.every((x) => t.includes(x)) || (n.length >= 4 && (l.contact_phone ?? "").replace(/\D/g, "").includes(n)); }); }, [data, q]);
  const old = both.filter((l) => copied?.has(l.id)), side = which === "old" ? old : both.filter((l) => !copied?.has(l.id)), fits = (l: Lead, but?: string) => BY.every(([k, , get]) => k === but || !by[k] || get(l).includes(by[k])), found = side.filter((l) => fits(l));
  const menus = BY.map(([k, any, get]) => { const n = new Map<string, number>(); side.filter((l) => fits(l, k)).forEach((l) => get(l).forEach((v) => v && n.set(v, (n.get(v) ?? 0) + 1))); if (by[k] && !n.has(by[k])) n.set(by[k], 0); return { k, any, all: [...n].sort((a, b) => b[1] - a[1]) }; }).filter((m) => m.all.length);
  const list = found.filter((l) => !status || l.status === status), counts = STATUSES.map((s) => [s, found.filter((l) => l.status === s).length] as const).filter(([, n]) => n);
  return (
    <div className="px-4 pt-[max(env(safe-area-inset-top),1.25rem)]">
      <div className="flex items-center justify-between"><h1 className="px-1 text-[1.875rem] leading-none">People</h1><ScanCard /></div>
      <div className="sticky top-0 z-20 -mx-4 bg-background px-4 pb-2 pt-4">
        <label className="flex h-14 items-center gap-3 rounded-full bg-card px-5"><Search className="h-5 w-5 text-muted-foreground" /><span className="sr-only">Find someone</span><input value={q} onChange={(e) => { setQ(e.target.value); setShown(PAGE); }} placeholder="Name, site or number" className="min-w-0 flex-1 bg-transparent text-lg outline-none placeholder:text-muted-foreground" />{q && <button type="button" aria-label="Clear" onClick={() => setQ("")} className="-mr-3 grid h-11 w-11 place-items-center"><X className="h-5 w-5" /></button>}</label>
        <OldLeads className="mt-3" />
        {!!copied?.size && <div className="mt-3"><Sides value={which} onChange={(v) => { setWhich(v); setStatus(null); setBy({}); setShown(PAGE); }} counts={{ new: both.length - old.length, old: old.length }} /></div>}
        <div role="group" aria-label="Show" className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
          {([[null, found.length], ...counts] as [string | null, number][]).map(([s, n]) => <button key={s ?? "all"} type="button" aria-pressed={status === s} onClick={() => { setStatus(s); setShown(PAGE); }} className={cn("min-h-11 shrink-0 rounded-full px-4 font-medium", status === s ? "bg-foreground text-background" : "bg-card text-muted-foreground")}>{s ?? "Everyone"} {n}</button>)}
        </div>
        {menus.length > 0 && <div role="group" aria-label="Narrow down" className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">{menus.map(({ k, any, all }) => (
          <select key={k} aria-label={any === "Met anywhere" ? "By place met" : any.replace("Any ", "By ")} value={by[k] ?? ""} onChange={(e) => { const v = e.target.value; setBy((b) => ({ ...b, [k]: v })); setShown(PAGE); }} className={cn("min-h-11 max-w-[14rem] shrink-0 rounded-full px-4 font-medium", by[k] ? "bg-foreground text-background" : "bg-card text-muted-foreground")}><option value="">{any}</option>{all.map(([v, n]) => <option key={v} value={v}>{v} ({n})</option>)}</select>))}</div>}
      </div>
      {error || lost ? <p role="alert" className="py-16 text-center text-lg">Couldn't load people. <button className="underline" onClick={() => { refetch(); again(); }}>Try again</button></p>
        : !data || !copied ? <p className="py-16 text-center text-muted-foreground">Loading…</p>
        : !list.length ? <p className="py-16 text-center text-lg text-muted-foreground">{data.length && (q || status || Object.values(by).some(Boolean)) ? "Nobody matches." : "Nobody yet. Tap the mic to add the first."}</p>
        : <ul className="divide-y divide-border">{list.slice(0, shown).map((l) => (
          <li key={l.id}><Link to="/leads/$id" params={{ id: l.id }} className="flex min-h-20 items-center gap-4 px-1 py-3">
            <span aria-hidden className="h-14 w-12 shrink-0 overflow-hidden"><SiteDrawing small stage={l.stage} floors={l.num_floors} className="h-full w-full" /></span>
            <span className="min-w-0 flex-1"><span className="block truncate text-lg font-semibold">{callName(l)}</span><span className="block truncate text-muted-foreground">{[l.person_role, callName(l) !== l.site_name && l.site_name, l.company_name !== l.site_name && l.company_name, l.stage].filter(Boolean).join(", ") || l.site_address}</span></span>
            <span className="shrink-0 text-right text-sm"><span className={l.priority === "Hot" ? "block font-semibold text-primary" : "block"}>{l.priority === "Hot" ? "Hot" : l.status}</span><span className="block text-muted-foreground">{l.updated_at && formatDistanceToNowStrict(new Date(l.updated_at), { addSuffix: true })}</span></span>
          </Link></li>))}</ul>}
      {list.length > shown && <button type="button" onClick={() => setShown(shown + PAGE)} className="min-h-14 w-full text-lg font-semibold">Show more</button>}
      <div className="mt-8 flex flex-wrap gap-x-6 text-muted-foreground">
        <Link to="/messages" className="flex min-h-11 items-center underline underline-offset-4">Saved messages</Link>
        <Link to="/reminders" className="flex min-h-11 items-center underline underline-offset-4">Reminders</Link>
        <Link to="/map" className="flex min-h-11 items-center underline underline-offset-4">Places</Link><Link to="/table" className="flex min-h-11 items-center underline underline-offset-4">Table and filters</Link>
        <Link to="/fieldvoice" className="flex min-h-11 items-center underline underline-offset-4">Copy from FieldVoice</Link>
        <button type="button" className="min-h-11 underline underline-offset-4" onClick={() => supabase.auth.signOut()}>Sign out</button>
      </div>
    </div>
  );
}
