import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { differenceInCalendarDays, format, parseISO } from "date-fns";
import { Check, MessageCircle, Mic, Phone } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { openedMessage, setOpened, type Opened } from "@/lib/draft";
import { addDays, followUpMessage, QUIET_AFTER, quietDays } from "@/lib/follow-up";
import { setNextFollowUp } from "@/lib/lead-actions";
import { isoDay, phoneIntl } from "@/lib/voice-parse";

export const Route = createFileRoute("/followups")({
  head: () => ({ meta: [{ title: "Follow-Ups — Cunstruct CRM" }] }),
  component: () => <AppShell title="Follow-Ups"><Followups /></AppShell>,
});

const LEAD = "id, site_name, contact_name, architect_name, contact_phone, status, created_at";
type Lead = { id: string; site_name: string; contact_name: string | null; architect_name: string | null; contact_phone: string | null; status: string; created_at: string };
type Row = { key: string; lead: Lead; when: string; late?: boolean; note?: string | null; followup?: string };

/** All rows, not just the first page the database returns. */
async function every<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += 1000) { const { data, error } = await page(from, from + 999); if (error) throw error; all.push(...(data ?? [])); if ((data ?? []).length < 1000) return all; }
}

function Followups() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const [writing, setWriting] = useState<Lead | null>(null);
  const [opened, setOpenedState] = useState<Opened | null>(() => openedMessage(user?.id));
  const [busy, setBusy] = useState(false);
  const today = isoDay(new Date());

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["followups"],
    queryFn: async () => {
      const items = await every<any>((a, b) => supabase.from("followups").select(`id, due_date, due_time, reminder_notes, leads(${LEAD})`).eq("status", "Pending").order("due_date").order("id").range(a, b));
      const leads = await every<Lead>((a, b) => supabase.from("leads").select(LEAD).in("status", Object.keys(QUIET_AFTER) as any).order("id").range(a, b));
      const acts = await every<{ lead_id: string; created_at: string }>((a, b) => supabase.from("activities").select("lead_id, created_at").order("created_at", { ascending: false }).order("id").range(a, b));
      const last = new Map<string, string>(); for (const a of acts) if (!last.has(a.lead_id)) last.set(a.lead_id, a.created_at);
      const planned = new Set(items.map((i) => i.leads?.id));
      const quiet = leads.filter((l) => !planned.has(l.id)).map((l) => ({ l, d: quietDays(l, last.get(l.id)) })).filter((x) => x.d !== null).sort((a, b) => b.d! - a.d!)
        .map(({ l, d }): Row => ({ key: l.id, lead: l, when: `${d} days since last contact` }));
      return { items: items.filter((i) => i.leads), quiet };
    },
  });
  const reload = () => { qc.invalidateQueries({ queryKey: ["followups"] }); qc.invalidateQueries({ queryKey: ["dashboard-counts"] }); qc.invalidateQueries({ queryKey: ["lead"] }); };

  const rows: Row[] = (data?.items ?? []).map((i) => {
    const late = differenceInCalendarDays(parseISO(today), parseISO(i.due_date));
    return { key: i.id, lead: i.leads, late: late > 0, note: i.reminder_notes === "Follow-up scheduled" ? null : i.reminder_notes, followup: i.id, when: late > 0 ? `${late} day${late > 1 ? "s" : ""} late` : late === 0 ? `Today${i.due_time ? ` · ${i.due_time.slice(0, 5)}` : ""}` : format(parseISO(i.due_date), "EEE d MMM") };
  });
  const due = rows.filter((r, n) => data!.items[n].due_date <= today), later = rows.filter((r, n) => data!.items[n].due_date > today);

  const complete = async (id: string) => {
    const { error } = await supabase.from("followups").update({ status: "Completed" }).eq("id", id);
    if (error) toast.error(error.message); else { toast.success("Marked done"); reload(); }
  };
  const remember = (o: Opened | null) => { setOpened(o); setOpenedState(o); };
  const confirmSent = async (next: string) => {
    if (!opened || !user) return;
    setBusy(true);
    try {
      if (next) await setNextFollowUp(opened.lead, user.id, next, "After WhatsApp message");
      const { error } = await supabase.from("activities").insert({ lead_id: opened.lead, user_id: user.id, activity_type: "WhatsApp sent", notes: opened.text });
      if (error) throw error;
      toast.success("Logged"); remember(null); reload();
    } catch (e: any) { toast.error(`Not saved: ${e.message ?? "please try again"}`); } finally { setBusy(false); }
  };

  if (error) return <div className="text-center py-10 space-y-3"><p role="alert" className="text-sm text-muted-foreground">Couldn't load follow-ups.</p><Button size="sm" onClick={() => refetch()}>Retry</Button></div>;
  const list = (l: Row[], none: string) => isLoading ? <p className="py-10 text-center text-sm text-muted-foreground">Loading…</p> : l.length === 0 ? <p className="py-10 text-center text-sm text-muted-foreground">{none}</p> : (
    <ul className="space-y-2">{l.map((r) => <Item key={r.key} r={r} onWrite={() => setWriting(r.lead)} onDone={r.followup ? () => complete(r.followup!) : undefined} />)}</ul>);

  return (
    <div className="space-y-4">
      {opened && <Sent key={opened.lead} o={opened} busy={busy} onSent={confirmSent} onNot={() => remember(null)} />}
      <Tabs defaultValue="due">
        <TabsList className="grid h-12 w-full grid-cols-3">
          <TabsTrigger className="h-10" value="due">Today ({due.length})</TabsTrigger>
          <TabsTrigger className="h-10" value="quiet">Going quiet ({data?.quiet.length ?? 0})</TabsTrigger>
          <TabsTrigger className="h-10" value="later">Later ({later.length})</TabsTrigger>
        </TabsList>
        <TabsContent value="due" className="mt-3">{list(due, "All done for today.")}</TabsContent>
        <TabsContent value="quiet" className="mt-3">{list(data?.quiet ?? [], "Nobody is going quiet.")}</TabsContent>
        <TabsContent value="later" className="mt-3">{list(later, "Nothing planned yet.")}</TabsContent>
      </Tabs>
      {writing && user && <Write lead={writing} onClose={() => setWriting(null)} onOpen={(text) => { remember({ user: user.id, lead: writing.id, name: writing.contact_name || writing.site_name, text, next: addDays(QUIET_AFTER[writing.status] ?? 7) }); setWriting(null); }} />}
    </div>
  );
}

function Item({ r, onWrite, onDone }: { r: Row; onWrite: () => void; onDone?: () => void }) {
  const phone = phoneIntl(r.lead.contact_phone), name = r.lead.contact_name || r.lead.architect_name;
  return (
    <li><Card className="border-2"><CardContent className="p-3 space-y-3">
      <Link to="/leads/$id" params={{ id: r.lead.id }} className="block">
        <span className="flex items-baseline justify-between gap-2"><span className="font-bold break-words">{r.lead.site_name}</span><span className={`shrink-0 text-xs font-bold ${r.late ? "text-destructive" : "text-muted-foreground"}`}>{r.when}</span></span>
        <span className="block text-sm text-muted-foreground">{[name !== r.lead.site_name && name, r.lead.status].filter(Boolean).join(" · ")}</span>
        {r.note && <span className="mt-1 block text-sm line-clamp-2">{r.note}</span>}
      </Link>
      <div className="flex gap-2">
        <Button asChild className="h-11 flex-1"><Link to="/leads/$id" params={{ id: r.lead.id }}><Mic className="h-4 w-4 mr-1" />Update</Link></Button>
        {phone && <Button variant="outline" size="icon" className="h-11 w-11" aria-label={`WhatsApp ${r.lead.site_name}`} onClick={onWrite}><MessageCircle className="h-5 w-5" /></Button>}
        {phone && <Button asChild variant="outline" size="icon" className="h-11 w-11"><a href={`tel:+${phone}`} aria-label={`Call ${r.lead.site_name}`}><Phone className="h-5 w-5" /></a></Button>}
        {onDone && <Button variant="outline" size="icon" className="h-11 w-11" aria-label={`Mark ${r.lead.site_name} done`} onClick={onDone}><Check className="h-5 w-5" /></Button>}
      </div>
    </CardContent></Card></li>
  );
}

function Write({ lead, onClose, onOpen }: { lead: Lead; onClose: () => void; onOpen: (text: string) => void }) {
  const [text, setText] = useState(() => followUpMessage(lead));
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent>
      <DialogHeader><DialogTitle>Message {lead.contact_name || lead.site_name}</DialogTitle><DialogDescription>Change anything, then send it from WhatsApp.</DialogDescription></DialogHeader>
      <Textarea aria-label="Message" rows={6} className="text-base" value={text} onChange={(e) => setText(e.target.value)} />
      <DialogFooter><Button asChild size="lg" className="w-full"><a href={`https://wa.me/${phoneIntl(lead.contact_phone)}?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" onClick={() => setTimeout(() => onOpen(text), 0)}>Open WhatsApp</a></Button></DialogFooter>
    </DialogContent></Dialog>
  );
}

function Sent({ o, busy, onSent, onNot }: { o: Opened; busy: boolean; onSent: (next: string) => void; onNot: () => void }) {
  const [next, setNext] = useState(o.next);
  return (
    <section aria-label="Did you send it?" className="space-y-3 rounded-lg border-2 border-primary bg-card p-4">
      <p className="font-bold">Did you send the message to {o.name}?</p>
      <label className="block text-sm">Follow up again on<Input type="date" className="mt-1 h-11" min={addDays(1)} value={next} onChange={(e) => setNext(e.target.value)} /></label>
      <div className="grid grid-cols-2 gap-2"><Button className="h-11" disabled={busy} onClick={() => onSent(next)}>{busy ? "Saving…" : "Yes, sent"}</Button><Button className="h-11" variant="outline" disabled={busy} onClick={onNot}>Not sent</Button></div>
    </section>
  );
}
