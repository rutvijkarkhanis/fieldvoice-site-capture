import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { ArrowLeft, Camera, Contact, MapPin, MessageCircle, Phone } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/AppShell";
import { useCapture } from "@/components/app/Capture";
import { SiteDrawing } from "@/components/app/Drawing";
import { Outcome, useOpened } from "@/components/app/Outcome";
import { EditHistoryList } from "@/components/leads/EditHistoryList";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { BOQ_STATUSES, STATUSES } from "@/lib/constants";
import { setOpened } from "@/lib/draft";
import { addDays, boqOffer, followUpMessage } from "@/lib/follow-up";
import { MessagePicker } from "@/components/app/MessagePicker";
import { fill, gapAfter, useMessageFor, type Saved } from "@/lib/saved-messages";
import { addPhotos, log, moveFollowUp, patchLead } from "@/lib/lead-actions";
import { callName, COPIED } from "@/lib/today";
import { phoneIntl } from "@/lib/voice-parse";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/leads/$id/")({
  head: () => ({ meta: [{ title: "Person — Cunstruct CRM" }] }),
  component: () => <AppShell bare><Detail /></AppShell>,
});

const PATH = ["New", "Qualified", "Quotation Sent", "Negotiation", "Converted"] as const, SHORT: Record<string, string> = { "Quotation Sent": "Quoted", Negotiation: "Talking", Converted: "Won" };
const round = "grid h-16 flex-1 place-items-center rounded-full bg-secondary";

function Detail() {
  const { id } = Route.useParams(), { user } = useAuth(), qc = useQueryClient(), router = useRouter(), { here, scan } = useCapture(), opened = useOpened();
  const [write, setWrite] = useState<string | null>(null), [busy, setBusy] = useState(false), [saved, setSaved] = useState<Saved | undefined>();
  const { data, error, refetch } = useQuery({
    queryKey: ["lead", id],
    queryFn: async () => {
      const [l, p, ph, a, f] = await Promise.all([
        supabase.from("leads").select("*").eq("id", id).single(), supabase.from("lead_products").select("product").eq("lead_id", id), supabase.from("photos").select("id, image_url").eq("lead_id", id).order("created_at", { ascending: false }),
        supabase.from("activities").select("*").eq("lead_id", id).order("created_at", { ascending: false }), supabase.from("followups").select("due_date, due_time").eq("lead_id", id).eq("status", "Pending").order("due_date").limit(1)]);
      for (const r of [l, p, ph, a, f]) if (r.error) throw r.error;
      return { lead: l.data as any, products: p.data!.map((x) => x.product), photos: ph.data!, acts: a.data!, next: f.data![0]?.due_date ?? "", nextAt: f.data![0]?.due_time ?? null };
    },
  });
  const l = data?.lead, name = l ? callName(l) : "";
  const m = useMessageFor(l ?? { id, status: "" }, data ? Math.floor((Date.now() - new Date(data.acts.find((a) => a.activity_type !== COPIED)?.created_at ?? l.created_at).getTime()) / 864e5) : 0);
  const use = (x?: Saved) => { setSaved(x); setWrite(x ? fill(x.body, l) : followUpMessage(l)); };
  useEffect(() => { if (name) here({ id, name }); return () => here(null); }, [id, name, here]);
  if (!data) return <div className="grid min-h-screen place-content-center gap-3 text-center">{error ? <><p role="alert" className="text-xl">Couldn't open this person.</p><button className="min-h-12 underline" onClick={() => refetch()}>Try again</button></> : <p className="text-muted-foreground">Opening…</p>}</div>;

  const act = async (f: () => Promise<unknown>, said: string) => { setBusy(true); try { await f(); toast.success(said); await qc.invalidateQueries(); } catch (e: any) { toast.error(`Not saved: ${e.message ?? "please try again"}`); } finally { setBusy(false); } };
  const setStatus = (s: string) => user && s !== l.status && act(async () => { await patchLead(id, { status: s }); await log(id, user.id, "Status change", `Status set to ${s}`); }, s);
  const phone = phoneIntl(l.contact_phone), where = l.latitude && l.longitude ? `${l.latitude},${l.longitude}` : l.site_address, at = PATH.indexOf(l.status);
  const start = (kind: "message" | "call", text = "") => user && setTimeout(() => { setOpened({ user: user.id, lead: id, name, kind, text, next: addDays(gapAfter(m.all, l.status, m.had, kind === "message" ? saved : undefined)), ...(kind === "message" && saved ? { saved: { id: saved.id, media: saved.media } } : {}) }); setWrite(null); scrollTo({ top: 0 }); }, 0);
  const facts = [["Site", name !== l.site_name && l.site_name], ["Architect", l.architect_name !== name && l.architect_name], ["Contractor", l.contractor_name], ["Role", l.person_role], ["Company", l.company_name], ["Kind of firm", l.firm_type], ["Takes on", l.project_kinds?.join(", ")], ["City", l.city], ["Running now", l.live_projects && `${l.live_projects} projects`], ["Decides buying", l.decides], ["Phone", l.contact_phone], ["Other phone", l.alternate_phone], ["Email", l.email && <a key="e" href={`mailto:${l.email}`} className="underline underline-offset-4">{l.email}</a>], ["Met at", l.met_at], ["Address", [l.site_address, l.landmark].filter(Boolean).join(", ")], ["Project", [l.project_type, l.num_floors && `${l.num_floors} floors`, l.project_size_sqft && `${Number(l.project_size_sqft).toLocaleString("en-IN")} sq ft`].filter(Boolean).join(", ")], ["Budget", l.estimated_budget && `₹${Number(l.estimated_budget).toLocaleString("en-IN")}`], ["Notes", l.notes]].filter(([, v]) => v);
  return (
    <>
      <header className="sheet-bg relative overflow-hidden px-5 pb-6 pt-[max(env(safe-area-inset-top),0.5rem)]">
        <button type="button" aria-label="Back" onClick={() => (window.history.length > 1 ? router.history.back() : router.navigate({ to: "/leads" }))} className="-ml-3 grid h-12 w-12 place-items-center rounded-full"><ArrowLeft className="h-6 w-6" /></button>
        <div className="mx-auto h-52 w-full"><SiteDrawing stage={l.stage} floors={l.num_floors} className="h-full w-full" /></div>
        <h1 className="relative mt-3 break-words text-[1.875rem] leading-[1.03]">{name}</h1>
        <p className="mt-2 text-lg text-muted-foreground">{[l.person_role, l.company_name !== name && l.company_name, l.firm_type !== l.person_role && l.firm_type, l.stage ?? (l.firm_type || l.person_role ? null : "Stage not known yet"), l.priority === "Hot" && "Hot", data.acts.some((a) => a.activity_type === COPIED) && "from FieldVoice"].filter(Boolean).join(", ")}</p>
      </header>
      <div className="space-y-8 px-4">
        {opened && opened.lead === id ? <Outcome key={opened.kind} o={opened} /> : (
          <div className="flex gap-2">
            {phone && <button type="button" onClick={() => (write === null ? use(m.best) : setWrite(null))} aria-expanded={write !== null} aria-label="WhatsApp" className={cn(round, "bg-primary text-primary-foreground")}><MessageCircle className="h-6 w-6" /></button>}
            {phone && <a href={`tel:+${phone}`} onClick={() => start("call")} aria-label="Call" className={round}><Phone className="h-6 w-6" /></a>}
            {where && <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(where)}`} target="_blank" rel="noreferrer" aria-label="Map" className={round}><MapPin className="h-6 w-6" /></a>}
            <label aria-label="Add photos" className={`${round} cursor-pointer`}><Camera className="h-6 w-6" /><input type="file" accept="image/*" multiple className="sr-only" disabled={busy} onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ""; if (fs.length && user) act(async () => { const n = await addPhotos(id, user.id, fs); if (n) throw new Error(`${n} of ${fs.length} photos failed`); }, "Photos added"); }} /></label>
          </div>)}
        {write !== null && phone && (
          <section aria-label="Message" className="paper rise space-y-3 rounded-3xl p-5">
            <div role="group" aria-label="Start from" className="flex gap-2">{([["Follow up", followUpMessage(l)], ["Free BOQ offer", boqOffer(l, data.products)]] as const).map(([w, t]) => <button key={w} type="button" aria-pressed={write === t} onClick={() => { setSaved(undefined); setWrite(t); }} className={cn("min-h-11 rounded-full px-4 font-medium", write === t ? "bg-foreground text-background" : "bg-secondary")}>{w}</button>)}</div>
            <MessagePicker all={m.all} saved={saved} had={m.had} onPick={(x) => use(m.all.find((y) => y.id === x))} />
            <textarea aria-label="Message text" value={write} onChange={(e) => setWrite(e.target.value)} rows={Math.min(12, write.split("\n").length + Math.ceil(write.length / 40))} className="block w-full resize-none rounded-2xl rounded-br-md bg-[#dcf5e3] p-4 text-lg leading-snug text-[#10261a]" />
            <a href={`https://wa.me/${phone}?text=${encodeURIComponent(write)}`} target="_blank" rel="noreferrer" onClick={() => start("message", write)} className="flex min-h-14 items-center justify-center rounded-full bg-primary text-lg font-semibold text-primary-foreground">Open WhatsApp</a>
          </section>)}

        <section aria-label="Progress">
          <ol className="flex gap-1.5">{PATH.map((s, i) => <li key={s} className="flex-1"><button type="button" disabled={busy} aria-current={l.status === s ? "step" : undefined} aria-label={s} onClick={() => setStatus(s)} className="w-full pb-1 pt-3 text-left"><span className={cn("block h-2.5 rounded-full", at >= i ? "bg-primary" : "bg-secondary")} /><span className={cn("mt-2 block text-sm", l.status === s ? "font-semibold" : "text-muted-foreground")}>{SHORT[s] ?? s}</span></button></li>)}</ol>
          <dl className="mt-3 divide-y divide-border text-lg">
            {at < 0 && <div className="flex min-h-14 items-center justify-between"><dt className="text-muted-foreground">Now</dt><dd className="font-semibold">{l.status}</dd></div>}
            <div className="flex min-h-14 items-center justify-between gap-2"><span className="shrink-0 text-muted-foreground">Next</span><span className="flex min-w-0 items-center gap-2"><input type="date" aria-label="Speak next" disabled={busy} value={data.next} onChange={(e) => { const d = e.target.value; if (d && user) act(() => moveFollowUp(id, user.id, d, data.nextAt), format(parseISO(d), "EEEE d MMM")); }} className="min-h-11 min-w-0 bg-transparent text-right font-semibold" />
              {data.next && <input type="time" aria-label="At what time" disabled={busy} defaultValue={data.nextAt?.slice(0, 5) ?? ""} key={data.next + (data.nextAt ?? "")} onBlur={(e) => { const t = e.target.value; if (user && t !== (data.nextAt?.slice(0, 5) ?? "")) act(() => moveFollowUp(id, user.id, data.next, t || null), t ? `${format(parseISO(data.next), "EEEE d MMM")}, ${format(parseISO(`2000-01-01T${t}`), "h:mm a")}` : "No set time"); }} className="min-h-11 bg-transparent font-semibold" />}</span></div>
            <label className="flex min-h-14 items-center justify-between gap-3"><span className="text-muted-foreground">BOQ</span><select aria-label="BOQ" disabled={busy} value={l.boq_status ?? "Not Offered"} onChange={(e) => { const v = e.target.value; act(() => patchLead(id, { boq_status: v }), `BOQ: ${v}`); }} className="min-h-11 bg-transparent text-right font-semibold">{BOQ_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></label>
            <label className="flex min-h-14 items-center justify-between gap-3"><span className="text-muted-foreground">Not going ahead?</span><select aria-label="Other status" disabled={busy} value={at < 0 ? l.status : ""} onChange={(e) => e.target.value && setStatus(e.target.value)} className="min-h-11 bg-transparent text-right font-semibold"><option value="">No change</option>{STATUSES.filter((s) => !(PATH as readonly string[]).includes(s)).map((s) => <option key={s}>{s}</option>)}</select></label>
          </dl>
        </section>

        <button type="button" onClick={() => scan({ id, name })} className="flex min-h-14 w-full items-center gap-3 rounded-2xl bg-card px-4 text-left"><Contact className="h-5 w-5 shrink-0" /><span><span className="block font-semibold">Scan their card</span><span className="block text-base text-muted-foreground">Adds and corrects details</span></span></button>

        {(l.exact_requirement || data.products.length > 0) && <section><h2 className="text-2xl">What they need</h2>{l.exact_requirement && <p className="mt-2 whitespace-pre-wrap text-xl leading-snug">{l.exact_requirement}</p>}{data.products.length > 0 && <p className="mt-2 text-lg text-muted-foreground">{data.products.join(", ")}</p>}</section>}
        {data.photos.length > 0 && <section aria-label="Photos" className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 [scrollbar-width:none]">{data.photos.map((p) => <a key={p.id} href={p.image_url} target="_blank" rel="noreferrer" className="h-52 w-40 shrink-0 snap-start overflow-hidden rounded-2xl bg-card"><img src={p.image_url} alt="Site" loading="lazy" className="h-full w-full object-cover" /></a>)}</section>}
        <section><h2 className="text-2xl">So far</h2>
          {data.acts.length === 0 ? <p className="mt-2 text-lg text-muted-foreground">Nothing yet.</p> : <ol className="mt-1 divide-y divide-border">{data.acts.map((a) => <li key={a.id} className="py-4"><p className="text-muted-foreground">{format(new Date(a.created_at), "d MMM, h:mm a")}, {(a.activity_type === COPIED ? "copied from FieldVoice" : a.activity_type.toLowerCase())}</p>{a.transcript && <p className="mt-1 text-lg leading-snug">{a.transcript}</p>}{a.notes && <p className={cn("mt-1 whitespace-pre-wrap", a.transcript ? "text-muted-foreground" : "text-lg leading-snug")}>{a.notes}</p>}</li>)}</ol>}
        </section>
        <section><div className="flex items-center justify-between"><h2 className="text-2xl">Details</h2><Link to="/leads/$id/edit" params={{ id }} className="flex min-h-11 items-center underline underline-offset-4">Edit</Link></div>
          <dl className="divide-y divide-border">{facts.map(([k, v]) => <div key={k as string} className="grid grid-cols-[7rem_1fr] py-3 text-lg"><dt className="text-muted-foreground">{k}</dt><dd className="whitespace-pre-wrap break-words">{v}</dd></div>)}</dl>
          <details className="mt-2"><summary className="min-h-11 cursor-pointer py-2 text-muted-foreground">What was changed, and when</summary><EditHistoryList leadId={id} /></details></section>
      </div>
    </>
  );
}
