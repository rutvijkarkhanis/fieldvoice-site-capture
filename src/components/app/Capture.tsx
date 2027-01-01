import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Camera, Check, Loader2, MapPin, Mic, Plus, Square, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { changesFor } from "@/lib/changes";
import { PRIORITIES, PRODUCTS, PROJECT_TYPES, STAGES } from "@/lib/constants";
import { carried, loadDraft, openedContact, saveDraft, setOpened } from "@/lib/draft";
import { saveLead, saveUpdate, toForm, type LeadForm } from "@/lib/lead-actions";
import { useSpeech } from "@/lib/use-speech";
import { parseVoice, type Source } from "@/lib/voice-parse";
import { cn } from "@/lib/utils";
import { SiteDrawing } from "./Drawing";

type Target = { id: string; name: string };
const Ctx = createContext<{ open: (t?: Target) => void; here: (t: Target | null) => void }>({ open: () => {}, here: () => {} });
/** `open()` starts listening in the same tap. On a person's page (`here`) the words are about that person. */
export const useCapture = () => useContext(Ctx);

const FIELDS: [keyof LeadForm, string, (readonly string[])?][] = [
  ["site_name", "Site"], ["contact_name", "Person"], ["contact_phone", "Phone"], ["alternate_phone", "Other phone"], ["architect_name", "Architect"], ["contractor_name", "Contractor"], ["company_name", "Company"], ["site_address", "Address"], ["landmark", "Landmark"],
  ["stage", "Stage", STAGES], ["num_floors", "Floors"], ["project_type", "Type", PROJECT_TYPES], ["project_size_sqft", "Sq ft"], ["estimated_budget", "Budget ₹"], ["exact_requirement", "Needs"], ["priority", "Priority", PRIORITIES], ["projects_handled", "Projects"], ["followup_date", "Next"], ["followup_time", "At"],
];

export function CaptureProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const nav = useNavigate(), qc = useQueryClient();
  const [shown, setShown] = useState(false), [text, setText] = useState(""), [target, setTarget] = useState<Target | "new" | null>(null);
  const [typed, setTyped] = useState<Partial<LeadForm>>({}), [picks, setPicks] = useState<Record<string, boolean>>({}), [photos, setPhotos] = useState<File[]>([]);
  const [typing, setTyping] = useState(false);
  const [off, setOff] = useState<Set<string>>(new Set()), [busy, setBusy] = useState(false), [locating, setLocating] = useState(false);
  const place = useRef<Target | null>(null), box = useRef<HTMLTextAreaElement>(null), dialog = useRef<HTMLDivElement>(null);
  const { listening, error, start, stop } = useSpeech(text, setText);
  const here = useCallback((t: Target | null) => { place.current = t; }, []);

  const open = useCallback((t?: Target) => {
    const about = t ?? place.current, d = about ? null : loadDraft(user?.id);
    setTarget(about); setText(d?.text ?? ""); setTyped((d?.typed as Partial<LeadForm>) ?? {}); setPicks(d?.picks ?? {}); setPhotos([]); setOff(new Set()); setTyping(false); toast.dismiss(); setShown(true);
    start(d?.text ?? ""); // in the same tap: iPhones refuse the microphone otherwise
  }, [start, user?.id]);
  const close = useCallback(() => { stop(); setShown(false); }, [stop]);
  const ctx = useMemo(() => ({ open, here }), [open, here]);

  const spoken = useMemo(() => parseVoice(text), [text]), source: Source = spoken.source ?? "Field Visit";
  const f = useMemo(() => toForm(spoken, typed, source), [spoken, typed, source]);
  const products = PRODUCTS.filter((p) => picks[p] ?? spoken.products.includes(p)) as string[];
  const about = target && target !== "new" ? target : null;
  useEffect(() => { if (shown && user && !about) saveDraft(text.trim() || Object.values(typed).some(Boolean) ? { user: user.id, text, typed: typed as Record<string, string>, picks, source: undefined } : null); }, [shown, user, about, text, typed, picks]);
  useEffect(() => { if (!shown) return; document.body.style.overflow = "hidden"; const k = (e: KeyboardEvent) => e.key === "Escape" && close(); addEventListener("keydown", k); dialog.current?.focus(); return () => { document.body.style.overflow = ""; removeEventListener("keydown", k); }; }, [shown, close]);

  // somebody we already know?
  const safe = (s: string) => s.replace(/[%,()"\\]/g, " ").trim(), digits = f.contact_phone.replace(/\D/g, "").slice(-10), person = safe(f.contact_name || f.architect_name), at = safe(f.site_name);
  const { data: known = [] } = useQuery({
    queryKey: ["known-lead", digits, person, at], enabled: shown && !listening && !about && (digits.length === 10 || person.length >= 3 || at.length >= 4),
    queryFn: async () => {
      const any: string[] = [];
      if (digits.length === 10) any.push(`contact_phone.ilike.%${digits.slice(0, 5)}%${digits.slice(5)}%`);
      if (person.length >= 3) any.push(`contact_name.ilike.%${person}%`, `architect_name.ilike.%${person}%`);
      if (at.length >= 4) any.push(`site_name.ilike.%${at}%`);
      const { data, error } = await supabase.from("leads").select("id,site_name,contact_name,contact_phone").or(any.join(",")).order("updated_at", { ascending: false }).limit(4);
      if (error) throw error; return data;
    },
  });
  const asking = !target && known.length > 0;
  const { data: lead } = useQuery({ queryKey: ["lead-row", about?.id], enabled: shown && !!about, queryFn: async () => { const { data, error } = await supabase.from("leads").select("*").eq("id", about!.id).single(); if (error) throw error; return data as any; } });
  const changes = useMemo(() => (lead ? changesFor(lead, text) : []), [lead, text]);

  const named = !!(f.site_name.trim() || f.contact_name.trim() || f.architect_name.trim() || f.company_name.trim());
  const review = !listening && !!text.trim() && !typing;
  useEffect(() => { dialog.current?.scrollTo({ top: 0 }); }, [review, asking]);
  const save = async () => {
    if (!user || busy) return;
    setBusy(true);
    try {
      if (about) {
        await saveUpdate(about.id, user.id, text, changes.filter((c) => !off.has(c.key)));
        if (openedContact(user.id)?.lead === about.id) setOpened(null);
        toast.success(`${about.name} updated`);
      } else {
        const { id, missed } = await saveLead(f, source, products, photos, text, user.id);
        saveDraft(null);
        if (missed.length) toast.error(`Saved, but not ${missed.join(", ")}. Please add it here.`, { duration: 10000 }); else toast.success("Saved");
        nav({ to: "/leads/$id", params: { id } });
      }
      setShown(false); setText(""); qc.invalidateQueries();
    } catch (e: any) { toast.error(`Not saved: ${e.message ?? "please try again"}`); } finally { setBusy(false); }
  };
  const locate = () => {
    if (!navigator.geolocation) return toast.error("This phone can't share its location here");
    setLocating(true);
    navigator.geolocation.getCurrentPosition((p) => { setTyped((t) => ({ ...t, latitude: String(p.coords.latitude), longitude: String(p.coords.longitude) })); setLocating(false); }, () => { setLocating(false); toast.error("Couldn't get the location"); }, { enableHighAccuracy: true, timeout: 10000 });
  };
  const fact = (k: keyof LeadForm) => f[k] && !(k === "priority" && f[k] === "Warm" && !typed.priority);
  const facts = about ? changes.map((c) => c.value) : [...FIELDS.filter(([k]) => fact(k) && k !== "exact_requirement").map(([k]) => (k === "estimated_budget" ? `₹${Number(f[k]).toLocaleString("en-IN")}` : k === "followup_date" ? new Date(`${f[k]}T00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" }) : k === "num_floors" ? `${f[k]} floors` : f[k])), ...products].filter((x, i, a) => a.indexOf(x) === i);
  const asks: [string, boolean][] = about ? [["What happened?", !!text.trim()], ["What's next, and when?", !!spoken.followup_date]] : [["Who, and where?", named || !!f.site_address], ["What do they need?", !!f.exact_requirement || products.length > 0], ["When do you speak next?", !!f.followup_date]];

  return (
    <Ctx.Provider value={ctx}>
      {children}
      {shown && createPortal(
        <div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label={about ? `Update ${about.name}` : "Speak"} className="sheet-bg fixed inset-0 z-50 overflow-y-auto overscroll-contain text-foreground outline-none">
          <div className={cn("mx-auto flex max-w-xl flex-col", review ? "min-h-full" : "h-full min-h-[30rem]", " px-5 pb-[max(env(safe-area-inset-bottom),1.25rem)] pt-[max(env(safe-area-inset-top),0.75rem)]")}>
            <div className="flex items-center justify-between gap-3">
              <h2 className="min-w-0 flex-1 truncate text-lg">{about ? about.name : review ? "Check and save" : ""}</h2>
              {about && <button type="button" onClick={() => setTarget(null)} className="min-h-11 shrink-0 text-muted-foreground underline underline-offset-4">Someone else</button>}
              <button type="button" onClick={() => { if (about && text.trim() && !confirm("Throw away this update?")) return; close(); }} aria-label="Close" className="-mr-2 grid h-12 w-12 shrink-0 place-items-center rounded-full"><X className="h-6 w-6" /></button>
            </div>

            {!review ? (
              <div className="flex min-h-0 flex-1 flex-col">
                <div className={cn("relative shrink-0", !listening ? "hidden" : text ? "h-[17svh]" : "h-[27svh]")}><SiteDrawing className="h-full w-full" stage={about ? spoken.stage ?? lead?.stage : f.stage} floors={about ? lead?.num_floors : Number(f.num_floors) || null} /></div>
                <div className={cn("flex min-h-0 flex-1 flex-col gap-4 overflow-hidden py-5", listening && "justify-end")}>
                  {text && !typing ? <p aria-live="polite" className="display shrink-0 text-[1.55rem] leading-[1.2]">{text.length > 110 ? `… ${text.slice(-105).replace(/^\S*\s/, "")}` : text}</p> : (
                    <ul className="space-y-2">{asks.map(([q]) => <li key={q} className="display text-[1.7rem] leading-tight text-muted-foreground">{q}</li>)}</ul>)}
                  {facts.length > 0 && <ul aria-label="Understood" className="flex shrink-0 flex-wrap gap-1.5">{facts.map((x) => <li key={x} className="rise max-w-full truncate rounded-full bg-primary/15 px-3 py-1 text-[0.95rem] font-medium text-primary">{x}</li>)}</ul>}
                  {text && <ul className="flex shrink-0 flex-col gap-1 text-base">{asks.map(([q, done]) => <li key={q} className={cn("flex items-center gap-1.5", done ? "text-muted-foreground" : "font-semibold")}>{done ? <Check className="h-5 w-5 text-primary" /> : <span className="grid h-5 w-5 place-items-center"><span className="h-2 w-2 rounded-full bg-foreground" /></span>}{q}</li>)}</ul>}
                  {error && <p role="alert" className="text-base font-medium">{error}</p>}
                  {!listening && <textarea ref={box} aria-label="What you said" rows={4} value={text} onChange={(e) => { setTyping(true); setText(e.target.value); }} placeholder="Type, or use your keyboard's mic" className="w-full shrink-0 rounded-2xl border border-input bg-card p-4 text-lg" />}
                </div>
                <div className="flex shrink-0 flex-col items-center gap-2">
                  {typing && text.trim() ? <button type="button" onClick={() => setTyping(false)} className="h-16 w-full rounded-full bg-primary text-xl font-semibold text-primary-foreground">Next</button> : <><button type="button" onClick={() => (listening ? stop() : start())} aria-label={listening ? "Done" : "Listen"} className="relative grid h-20 w-20 place-items-center rounded-full bg-primary text-primary-foreground">
                    {listening && <span aria-hidden className="ring-out absolute inset-0 rounded-full bg-primary" />}<span className="relative">{listening ? <Square className="h-8 w-8 fill-current" /> : <Mic className="h-10 w-10" />}</span>
                  </button>
                  <span className="text-base text-muted-foreground">{listening ? "Listening. Tap when done" : "Tap to speak"}</span></>}
                </div>
              </div>
            ) : (
              <div className="rise flex flex-1 flex-col gap-5 pt-3">
                {asking ? (
                  <section aria-label="Who is this?" className="paper space-y-2 rounded-3xl p-5">
                    <h3 className="text-2xl">Who is this?</h3>
                    {known.map((k) => <button key={k.id} type="button" onClick={() => { setTarget({ id: k.id, name: k.contact_name || k.site_name }); saveDraft(null); }} className="block min-h-14 w-full rounded-2xl bg-secondary px-4 py-3 text-left"><span className="block text-lg font-semibold">{k.contact_name || k.site_name}</span>{(k.contact_name || k.contact_phone) && <span className="block text-muted-foreground">{[k.contact_name && k.contact_name !== k.site_name && k.site_name, k.contact_phone].filter(Boolean).join(", ")}</span>}</button>)}
                    <button type="button" onClick={() => setTarget("new")} className="min-h-14 w-full rounded-2xl border border-input px-4 text-left text-lg font-semibold">Someone new</button>
                  </section>
                ) : about ? (
                  <section className="paper rounded-3xl p-5">
                    {changes.length ? <ul aria-label="Changes" className="divide-y divide-border">{changes.map((c) => (
                      <li key={c.key}><label className="flex min-h-14 items-center gap-4 py-2"><span className="min-w-0 flex-1"><span className="block text-sm text-muted-foreground">{c.label}</span><span className="block text-lg font-semibold">{c.value}</span></span>
                        <input type="checkbox" className="h-7 w-7 shrink-0 accent-[oklch(0.62_0.15_60)]" checked={!off.has(c.key)} onChange={() => setOff((o) => { const n = new Set(o); if (!n.delete(c.key)) n.add(c.key); return n; })} /></label></li>))}</ul>
                      : <p className="text-lg">This goes on the timeline as a note.</p>}
                  </section>
                ) : (
                  <section aria-label="Details" className="paper rounded-3xl px-5 py-2">
                    {!fact("site_name") && !fact("contact_name") && !fact("architect_name") && !fact("company_name") && <Row label="Name" value="" onChange={(v) => setTyped((t) => ({ ...t, contact_name: v }))} />}
                    {FIELDS.filter(([k]) => fact(k) || k in typed).map(([k, label, options]) => <Row key={k} label={label} value={f[k]} options={options} type={k === "followup_date" ? "date" : k === "followup_time" ? "time" : k.includes("phone") ? "tel" : undefined} onChange={(v) => setTyped((t) => ({ ...t, [k]: v }))} />)}
                    {products.length > 0 && <div className="flex flex-wrap gap-2 py-3">{products.map((p) => <button key={p} type="button" aria-label={`Remove ${p}`} onClick={() => setPicks((x) => ({ ...x, [p]: false }))} className="flex min-h-10 items-center gap-1.5 rounded-full bg-secondary pl-3.5 pr-2.5 font-medium">{p}<X className="h-4 w-4 text-muted-foreground" /></button>)}</div>}
                  </section>)}

                <details className="text-base"><summary className="min-h-11 cursor-pointer py-2 text-muted-foreground">Your words, saved in full</summary><textarea aria-label="What you said" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="w-full rounded-2xl border border-input bg-card p-4 text-lg" /></details>
                {!about && !asking && (
                  <div className="grid grid-cols-3 gap-2 text-[0.95rem] font-medium">
                    <label className="flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-secondary"><Camera className="h-5 w-5" />{photos.length ? `${photos.length} photo${photos.length > 1 ? "s" : ""}` : "Photo"}<input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { const got = Array.from(e.target.files ?? []); setPhotos((p) => [...p, ...got]); e.target.value = ""; }} /></label>
                    <button type="button" onClick={locate} className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-secondary">{locating ? <Loader2 className="h-5 w-5 animate-spin" /> : f.latitude ? <Check className="h-5 w-5 text-primary" /> : <MapPin className="h-5 w-5" />}{f.latitude ? "Pinned" : "I'm here"}</button>
                    <button type="button" onClick={() => { carried.photos = photos; setShown(false); nav({ to: "/add" }); }} className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-secondary"><Plus className="h-5 w-5" />More</button>
                  </div>)}
                {error && <p role="alert" className="font-medium text-destructive">{error}</p>}
                <div className="sticky bottom-0 mt-auto flex gap-3 bg-background pb-1 pt-3">
                  <button type="button" onClick={() => start()} aria-label="Say more" className="grid h-16 w-16 shrink-0 place-items-center rounded-full border-2 border-primary text-primary"><Mic className="h-7 w-7" /></button>
                  <button type="button" onClick={save} disabled={busy || asking || (about ? !lead : !named)} className="h-16 flex-1 rounded-full bg-primary text-xl font-semibold text-primary-foreground disabled:bg-secondary disabled:text-muted-foreground">{busy ? "Saving…" : asking ? "Choose who first" : !about && !named ? "Add a name" : "Save"}</button>
                </div>
              </div>
            )}
          </div>
        </div>, document.body)}
    </Ctx.Provider>
  );
}

function Row({ label, value, onChange, options, type }: { label: string; value: string; onChange: (v: string) => void; options?: readonly string[]; type?: string }) {
  const look = "w-full min-w-0 bg-transparent py-3 text-lg font-semibold outline-none";
  return (
    <label className="grid grid-cols-[6rem_1fr] items-center border-b border-border last:border-0 focus-within:border-foreground">
      <span className="text-muted-foreground">{label}</span>
      {options ? <select className={look} value={value} onChange={(e) => onChange(e.target.value)}><option value="">Not set</option>{options.map((o) => <option key={o}>{o}</option>)}</select>
        : label === "Needs" || label === "Projects" || label === "Address" ? <textarea className={`${look} resize-none field-sizing-content`} rows={Math.min(5, Math.ceil(value.length / 20) || 1)} value={value} onChange={(e) => onChange(e.target.value)} />
        : <input className={look} type={type} value={value} onChange={(e) => onChange(e.target.value)} />}
    </label>
  );
}
