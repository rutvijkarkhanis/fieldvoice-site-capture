import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Camera, Check, Contact, Loader2, MapPin, Mic, Square, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { changesFor } from "@/lib/changes";
import { PRODUCTS } from "@/lib/constants";
import { ideasForNew, ideasForUpdate } from "@/lib/prompts";
import { readCardPhoto, warmReader } from "@/lib/card-reader";
import { readCard, type Card, type Line } from "@/lib/card-parse";
import { applyCard, compareCard, someoneElse, whose, type CardKey } from "@/lib/card-compare";
import { loadDraft, metToday, openedContact, saveDraft, setMetToday, setOpened } from "@/lib/draft";
import { addCard, saveLead, saveUpdate, toForm, type LeadForm } from "@/lib/lead-actions";
import { useSpeech } from "@/lib/use-speech";
import { parseVoice, type Source } from "@/lib/voice-parse";
import { cn } from "@/lib/utils";
import { CORE, DetailRow, FOLDS, Folds, shownValue, SPEC, type Key } from "./Details";
import { SiteDrawing } from "./Drawing";
import { clock } from "./Overview";

type Target = { id: string; name: string };
const Ctx = createContext<{ open: (t?: Target) => void; here: (t: Target | null) => void; scan: (about?: Target) => void }>({ open: () => {}, here: () => {}, scan: () => {} });
/** `open()` starts listening in the same tap. On a person's page (`here`) the words are about that person. */
let kept: File[] = []; // the photos of an unsaved card, so closing the sheet or changing the page doesn't lose them
export const useCapture = () => useContext(Ctx);
export function ScanCard() { const { scan } = useCapture(); return <button type="button" onClick={() => scan()} className="flex min-h-11 items-center gap-2 rounded-full bg-secondary px-4 font-medium"><Contact className="h-5 w-5" />Scan card</button>; }

const ORDER: Key[] = ["site_name", ...CORE, ...FOLDS.flatMap((x) => x.keys).filter((k) => k !== "site_name" && k !== "notes"), "followup_date", "followup_time"];

export function CaptureProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const nav = useNavigate(), qc = useQueryClient();
  const [shown, setShown] = useState(false), [text, setText] = useState(""), [target, setTarget] = useState<Target | "new" | null>(null);
  const [typed, setTyped] = useState<Partial<LeadForm>>({}), [picks, setPicks] = useState<Record<string, boolean>>({}), [photos, setPhotos] = useState<File[]>([]), [met, setMet] = useState<Source | undefined>();
  const [typing, setTyping] = useState(false);
  const [off, setOff] = useState<Set<string>>(new Set()), [busy, setBusy] = useState(false), [locating, setLocating] = useState(false);
  // a card: its photos, what was read on them, and how far the reading is
  const [cards, setCards] = useState<File[]>([]), [card, setCard] = useState<Card | null>(null), [reading, setReading] = useState<number | null>(null), [trouble, setTrouble] = useState(""), lines = useRef<Line[]>([]), turn = useRef(0), camera = useRef<HTMLInputElement>(null), album = useRef<HTMLInputElement>(null);
   const face = useMemo(() => (cards[0] ? URL.createObjectURL(cards[0]) : ""), [cards]); useEffect(() => () => { if (face) URL.revokeObjectURL(face); }, [face]);
  const place = useRef<Target | null>(null), box = useRef<HTMLTextAreaElement>(null), dialog = useRef<HTMLDivElement>(null);
  const { listening, error, start, stop } = useSpeech(text, setText);
  const here = useCallback((t: Target | null) => { place.current = t; }, []);

  const open = useCallback((t?: Target) => {
    const about = t ?? place.current, d = about ? null : loadDraft(user?.id);
    setTarget(about); setText(d?.text ?? ""); setTyped((d?.typed as Partial<LeadForm>) ?? {}); setPicks(d?.picks ?? {}); setMet(d?.source as Source | undefined); setPhotos([]); setCards(d?.card ? kept : []); setCard((d?.card as Card) ?? null); setReading(null); setTrouble(d?.card && !kept.length ? "What was read is still here, but not the photo of the card. Scan it again to keep the photo." : ""); turn.current++; lines.current = []; setOff(new Set()); setTyping(false); toast.dismiss(); setShown(true);
    start(d?.text ?? ""); // in the same tap: iPhones refuse the microphone otherwise
  }, [start, user?.id]);
  const close = useCallback(() => { stop(); turn.current++; setReading(null); setShown(false); }, [stop]);
  const scan = useCallback((about?: Target) => { owner.current = about ?? null; warmReader(); (about ? album : camera).current?.click(); }, []); // from the tap itself. For somebody already here the phone offers both the camera and its photos
  const more = useRef(false), owner = useRef<Target | null>(null), [faint, setFaint] = useState(false), [fix, setFix] = useState<Record<string, string>>({}), [use, setUse] = useState<Record<string, boolean>>({}); // corrections from the card of someone already here
  const readCards = async (files: File[]) => {
    if (!files.length) return; stop(); toast.dismiss(); const mine = ++turn.current, adding = more.current; more.current = false; setTrouble(""); setReading(0);
    if (!adding) { const about = owner.current; owner.current = null; setTarget(about); setFix({}); setUse({}); setText(""); setTyped({ met_at: about ? "" : metToday() }); setPicks({}); setPhotos([]); setMet("Business card"); setOff(new Set()); setTyping(false); setCard(null); lines.current = []; }
    const from = adding ? cards.length : 0; setCards(adding ? [...cards, ...files] : files); setShown(true); let bad = 0;
    for (const [i, f] of files.entries()) try { const got = await readCardPhoto(f, (p) => turn.current === mine && setReading((i + p) / files.length)); if (turn.current !== mine) return; lines.current.push(...got.map((l) => ({ ...l, side: from + i }))); } catch (e) { console.error("card", e); bad++; }
    if (turn.current !== mine) return; const c = readCard(lines.current), faint = lines.current.some((l) => l.sure < 0.88 && /@|\d{5}/.test(l.text)); setCard(c); setFaint(faint); setReading(null);
    if (bad || !(c.contact_name || c.company_name || c.contact_phone)) setTrouble(bad ? "The card couldn't be read just now. Its photo is kept; fill in what you can, or scan it again." : "Not much could be read. Lay the card flat in good light and fill the frame, or type what's missing.");
    else if (faint) setTrouble("Part of this card was hard to read. Check the number and email against the card.");
  };
  const ctx = useMemo(() => ({ open, here, scan }), [open, here, scan]);

  const spoken = useMemo(() => parseVoice(text), [text]), source: Source = met ?? spoken.source ?? "Field Visit";
  const both = useMemo(() => ({ ...card, ...Object.fromEntries(Object.entries(spoken).filter(([, v]) => v != null && v !== "")), notes: [card?.notes, spoken.notes].filter(Boolean).join("\n") }), [card, spoken]), heard = useMemo(() => toForm(both, {}, source), [both, source]), firm = (typed.company_name ?? heard.company_name).replace(/[%,()"\\]/g, " ").trim();
  // a firm we already know: its kind, work and city are filled in from last time
  const { data: same } = useQuery({
    queryKey: ["known-firm", firm.toLowerCase()], enabled: shown && !listening && (!target || target === "new") && firm.length >= 3,
    queryFn: async () => { const { data, error } = await supabase.from("leads").select("company_name, firm_type, project_kinds, city").ilike("company_name", firm).not("firm_type", "is", null).order("updated_at", { ascending: false }).limit(1); if (error) throw error; return data[0] ?? null; },
  });
  const f = useMemo(() => { const k = same && firm ? { firm_type: same.firm_type ?? "", project_kinds: (same.project_kinds ?? []).join(", "), city: same.city ?? "" } : {}; return { ...toForm({ ...k, ...both }, typed, source) }; }, [both, typed, source, same, firm]);
  const products = PRODUCTS.filter((p) => picks[p] ?? spoken.products.includes(p)) as string[];
  const about = target && target !== "new" ? target : null;
  useEffect(() => { if (shown && user && !about) saveDraft(text.trim() || card || Object.entries(typed).some(([k, v]) => v && k !== "met_at") ? { user: user.id, text, typed: typed as Record<string, string>, picks, source: met, ...(card ? { card: card as Record<string, string> } : {}) } : null); }, [shown, user, about, text, typed, picks, met, card]);
  useEffect(() => { if (!shown) return; document.body.style.overflow = "hidden"; const k = (e: KeyboardEvent) => e.key === "Escape" && close(); addEventListener("keydown", k); dialog.current?.focus(); return () => { document.body.style.overflow = ""; removeEventListener("keydown", k); }; }, [shown, close]);

  // somebody we already know?
  const safe = (s: string) => s.replace(/[%,()"\\]/g, " ").trim(), digits = f.contact_phone.replace(/\D/g, "").slice(-10), person = safe(f.contact_name || f.architect_name), at = safe(f.site_name);
  const { data: known = [] } = useQuery({
    queryKey: ["known-lead", digits, person, at, card ? firm + f.email : ""], enabled: shown && !listening && reading === null && !about && (!!card || digits.length === 10 || person.length >= 3 || at.length >= 4),
    queryFn: async () => {
      if (card) { const { data, error } = await supabase.from("leads").select("id,site_name,contact_name,contact_phone,architect_name,alternate_phone,company_name,email").order("updated_at", { ascending: false }).limit(1000); if (error) throw error; return whose(data as any[], f); }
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
  const met0 = typed.met_at ?? "", beside = useMemo(() => (lead && card ? compareCard(lead, card, met0, faint).map((r) => ({ ...r, value: fix[r.key] ?? r.value, use: use[r.key] ?? r.use })) : []), [lead, card, met0, faint, fix, use]), stranger = !!(lead && card && someoneElse(lead, card));
  useEffect(() => { if (cards.length && !about) kept = cards; }, [cards, about]);
  const changes = useMemo(() => (lead ? changesFor(lead, text) : []), [lead, text]);

  const named = !!(f.site_name.trim() || f.contact_name.trim() || f.architect_name.trim() || f.company_name.trim());
  const review = !listening && reading === null && !!(text.trim() || card) && !typing;
  useEffect(() => { dialog.current?.scrollTo({ top: 0 }); }, [review, asking]);
  const save = async () => {
    if (!user || busy) return;
    setBusy(true);
    try {
      if (about && card) {
        const a = applyCard(lead, beside.filter((r) => r.use), (k: CardKey) => SPEC[k]!.label), n = await addCard(about.id, user.id, a.patch, a.said, cards);
        if (text.trim()) await saveUpdate(about.id, user.id, text, changes.filter((c) => !off.has(c.key)));
        saveDraft(null); if (n) toast.error("Saved, but not the photo of the card. Please add it here.", { duration: 10000 }); else toast.success(`${a.patch.contact_name ?? about.name}: card added`); nav({ to: "/leads/$id", params: { id: about.id } });
      } else if (about) {
        await saveUpdate(about.id, user.id, text, changes.filter((c) => !off.has(c.key)));
        if (openedContact(user.id)?.lead === about.id) setOpened(null);
        toast.success(`${about.name} updated`);
      } else {
        const { id, missed } = await saveLead(f, source, products, photos, text, user.id, cards);
        saveDraft(null); if (card) setMetToday(f.met_at.trim());
        if (missed.length) toast.error(`Saved, but not ${missed.join(", ")}. Please add it here.`, { duration: 10000 }); else toast.success("Saved", card ? { duration: 9000, action: { label: "Scan next", onClick: () => scan() } } : undefined);
        nav({ to: "/leads/$id", params: { id } });
      }
      setShown(false); setText(""); setCard(null); setCards([]); kept = []; qc.invalidateQueries();
    } catch (e: any) { toast.error(`Not saved: ${e.message ?? "please try again"}`); } finally { setBusy(false); }
  };
  const locate = () => {
    if (!navigator.geolocation) return toast.error("This phone can't share its location here");
    setLocating(true);
    navigator.geolocation.getCurrentPosition((p) => { setTyped((t) => ({ ...t, latitude: String(p.coords.latitude), longitude: String(p.coords.longitude) })); setLocating(false); }, () => { setLocating(false); toast.error("Couldn't get the location"); }, { enableHighAccuracy: true, timeout: 10000 });
  };
  const fact = (k: keyof LeadForm) => f[k] && !(k === "priority" && f[k] === "Warm" && !typed.priority);
  const facts = about ? changes.map((c) => c.value) : [...ORDER.filter((k) => fact(k) && k !== "exact_requirement" && k !== "followup_time").map((k) => (k === "followup_date" ? new Date(`${f[k]}T00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" }) + (f.followup_time ? `, ${clock(f.followup_time)}` : "") : shownValue(k, f[k]))), ...products].filter((x, i, a) => a.indexOf(x) === i);
  // on show: the five that matter most, and whatever was said. Typing in a fold never moves a row.
  const top = ORDER.filter((k) => CORE.includes(k) || (!!card && (k === "email" || k === "met_at" || k === "city")) || k === "followup_date" || (k === "followup_time" && f.followup_date) || (heard[k] && !(k === "priority" && heard[k] === "Warm")));
  const set = (k: Key, v: string) => setTyped((t) => ({ ...t, [k]: v }));
  const ideas = about ? ideasForUpdate(spoken as Parameters<typeof ideasForUpdate>[0], lead, text) : ideasForNew(f, products);

  return (
    <Ctx.Provider value={ctx}>
      {children}
      <input ref={camera} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-label="Photo of a card" onChange={(e) => { const got = Array.from(e.target.files ?? []); e.target.value = ""; readCards(got); }} />
      <input ref={album} type="file" accept="image/*" multiple className="sr-only" tabIndex={-1} aria-label="Card from your photos" onChange={(e) => { const got = Array.from(e.target.files ?? []).slice(0, 2); e.target.value = ""; readCards(got); }} />
      {shown && createPortal(
        <div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-label={about ? `Update ${about.name}` : "Speak"} className="sheet-bg fixed inset-0 z-50 overflow-y-auto overscroll-contain text-foreground outline-none">
          <div className={cn("mx-auto flex max-w-xl flex-col", review ? "min-h-full" : "h-full min-h-[30rem]", " px-5 pb-[max(env(safe-area-inset-bottom),1.25rem)] pt-[max(env(safe-area-inset-top),0.75rem)]")}>
            <div className="flex items-center justify-between gap-3">
              <h2 className="min-w-0 flex-1 truncate text-lg">{about ? about.name : review ? "Check and save" : reading !== null ? "Reading the card" : ""}</h2>
              {about && <button type="button" onClick={() => setTarget(null)} className="min-h-11 shrink-0 text-muted-foreground underline underline-offset-4">Someone else</button>}
              <button type="button" onClick={() => { if (about && (text.trim() || card) && !confirm("Throw away this update?")) return; close(); }} aria-label="Close" className="-mr-2 grid h-12 w-12 shrink-0 place-items-center rounded-full"><X className="h-6 w-6" /></button>
            </div>

            {reading !== null ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-6">
                {face && <img src={face} alt="The card" className="max-h-[45svh] rounded-2xl object-contain" />}
                <div role="progressbar" aria-label="Reading the card" aria-valuenow={Math.round(reading * 100)} className="h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${Math.max(4, reading * 100)}%` }} /></div>
                <p className="text-center text-muted-foreground">{reading ? "A few seconds. It's read on your phone." : "Getting ready. The first time takes a little longer."}</p>
              </div>
            ) : !review ? (
              <div className="flex min-h-0 flex-1 flex-col">
                <div className={cn("relative shrink-0", listening && text ? "h-[14svh]" : "hidden")}><SiteDrawing className="h-full w-full" stage={about ? spoken.stage ?? lead?.stage : f.stage} floors={about ? lead?.num_floors : Number(f.num_floors) || null} /></div>
                <div className={cn("flex min-h-0 flex-1 flex-col gap-4 overflow-hidden py-5", listening && "justify-end")}>
                  {text && !typing ? <p aria-live="polite" className="display shrink-0 text-[1.25rem] leading-[1.2]">{text.length > 110 ? `… ${text.slice(-105).replace(/^\S*\s/, "")}` : text}</p> : (
                    <p className="display shrink-0 text-[1.375rem] leading-tight">Just talk.<span className="mt-1 block font-sans text-base font-normal tracking-normal text-muted-foreground">A few things you could mention, if you like</span></p>)}
                  {facts.length > 0 && <ul aria-label="Understood" className="flex shrink-0 flex-wrap gap-1.5">{facts.map((x) => <li key={x} className="rise max-w-full truncate rounded-full bg-primary/15 px-3 py-1 text-[0.875rem] font-medium text-primary">{x}</li>)}</ul>}
                  {text && !typing && ideas.length > 0 && <p className="-mb-2 shrink-0 text-sm text-muted-foreground">If you like, also</p>}
                  {!typing && ideas.length > 0 && <ul aria-label="Ideas" className={cn("min-h-0 overflow-hidden", text ? "space-y-1.5" : "space-y-2.5")}>{ideas.slice(0, text ? 3 : about ? 6 : 5).map((x) => <li key={x.key} className="rise leading-snug"><span className="font-semibold">{x.about}</span> <span className="block truncate text-muted-foreground">{x.say}</span></li>)}</ul>}
                  {error && <p role="alert" className="text-base font-medium">{error}</p>}
                  {!listening && <textarea ref={box} aria-label="What you said" rows={4} value={text} onChange={(e) => { setTyping(true); setText(e.target.value); }} placeholder="Type, or use your keyboard's mic" className="w-full shrink-0 rounded-2xl border border-input bg-card p-4 text-lg" />}
                </div>
                <div className="flex shrink-0 flex-col items-center gap-4 pt-3">
                  {typing && text.trim() ? <button type="button" onClick={() => setTyping(false)} className="h-16 w-full rounded-full bg-primary text-xl font-semibold text-primary-foreground">Next</button> : <><button type="button" onClick={() => (listening ? stop() : start())} aria-label={listening ? "Done" : "Listen"} className="relative grid h-20 w-20 place-items-center rounded-full bg-primary text-primary-foreground">
                    {listening && <span aria-hidden className="ring-out absolute inset-0 rounded-full bg-primary" />}<span className="relative">{listening ? <Square className="h-8 w-8 fill-current" /> : <Mic className="h-10 w-10" />}</span>
                  </button>
                  <span className="text-base text-muted-foreground">{listening ? "Listening. Tap when done" : "Tap to speak"}</span></>}
                  {about && !text && <button type="button" onClick={() => { stop(); scan(about); }} className="min-h-11 text-base underline underline-offset-4">Scan their card instead</button>}
                  {!about && !text && <div className="flex gap-6 text-base"><button type="button" onClick={() => { stop(); scan(); }} className="min-h-11 underline underline-offset-4">Scan a card instead</button><button type="button" onClick={() => { stop(); owner.current = null; warmReader(); album.current?.click(); }} className="min-h-11 text-muted-foreground underline underline-offset-4">From photos</button></div>}
                </div>
              </div>
            ) : (
              <div className="rise flex flex-1 flex-col gap-5 pt-3">
                {card && face && <a href={face} target="_blank" rel="noreferrer" aria-label="Open the card"><img src={face} alt="The card" className="mx-auto max-h-44 rounded-2xl object-contain" /></a>}
                {trouble && <p role="alert">{trouble}</p>}
                {asking ? (
                  <section aria-label="Who is this?" className="paper space-y-2 rounded-3xl p-5">
                    <h3 className="text-2xl">Who is this?</h3>
                    {known.map((k) => <button key={k.id} type="button" onClick={() => { setTarget({ id: k.id, name: k.contact_name || k.site_name }); saveDraft(null); }} className="block min-h-14 w-full rounded-2xl bg-secondary px-4 py-3 text-left"><span className="block text-lg font-semibold">{k.contact_name || k.site_name}</span>{(k.contact_name || k.contact_phone) && <span className="block text-muted-foreground">{[k.contact_name && k.contact_name !== k.site_name && k.site_name, k.contact_phone].filter(Boolean).join(", ")}</span>}</button>)}
                    <button type="button" onClick={() => setTarget("new")} className="min-h-14 w-full rounded-2xl border border-input px-4 text-left text-lg font-semibold">Someone new</button>
                  </section>
                ) : about ? (
                  <section className="paper rounded-3xl p-5">
                    {beside.length > 0 && <><p className="pb-1 text-muted-foreground">{stranger ? `This card says ${card?.contact_name}. If that's a different person, tap Someone else above.` : "From the card. Untick what should stay as it is."}</p><ul aria-label="From the card" className="divide-y divide-border">{beside.map((r) => (
                      <li key={r.key} className="flex items-center gap-2 py-1"><div className={cn("min-w-0 flex-1 [&_label]:border-0", r.key === "email" || r.key === "notes" || r.key === "site_address" ? "[&_input]:pt-0 [&_input]:text-base [&_label]:grid-cols-1 [&_label]:pt-2 [&_textarea]:pt-0 [&_textarea]:text-base" : "[&_label]:grid-cols-[5.5rem_1fr]", !r.use && "opacity-50")}><DetailRow k={r.key} value={r.value} onChange={(v) => { setFix((x) => ({ ...x, [r.key]: v })); setUse((x) => ({ ...x, [r.key]: true })); }} />{r.now && <p className={cn("-mt-2 break-words pb-2 text-base",r.key !== "email" && r.key !== "site_address" && "pl-[5.5rem]", " text-muted-foreground")}>{r.use ? <>Was <s>{r.now}</s></> : `Stays ${r.now}`}</p>}</div>
                        <input type="checkbox" aria-label={`Use the card for ${SPEC[r.key]!.label}`} className="h-7 w-7 shrink-0 accent-[oklch(0.62_0.15_60)]" checked={r.use} onChange={() => setUse((x) => ({ ...x, [r.key]: !r.use }))} /></li>))}</ul></>}
                    {changes.length ? <ul aria-label="Changes" className="divide-y divide-border">{changes.map((c) => (
                      <li key={c.key}><label className="flex min-h-14 items-center gap-4 py-2"><span className="min-w-0 flex-1"><span className="block text-sm text-muted-foreground">{c.label}</span><span className="block text-lg font-semibold">{c.value}</span></span>
                        <input type="checkbox" className="h-7 w-7 shrink-0 accent-[oklch(0.62_0.15_60)]" checked={!off.has(c.key)} onChange={() => setOff((o) => { const n = new Set(o); if (!n.delete(c.key)) n.add(c.key); return n; })} /></label></li>))}</ul>
                      : beside.length ? null : <p className="text-lg">{card ? (lead ? "Everything on the card is already here. Its photo is kept with them." : "Comparing…") : "This goes on the timeline as a note."}</p>}
                  </section>
                ) : (
                  <section aria-label="Details" className="paper rounded-3xl px-5 py-2">
                    {top.map((k) => <DetailRow key={k} k={k} value={f[k]} onChange={(v) => set(k, v)} />)}
                    {products.length > 0 && <div className="flex flex-wrap gap-2 py-3">{products.map((p) => <button key={p} type="button" aria-label={`Remove ${p}`} onClick={() => setPicks((x) => ({ ...x, [p]: false }))} className="flex min-h-10 items-center gap-1.5 rounded-full bg-secondary pl-3.5 pr-2.5 font-medium">{p}<X className="h-4 w-4 text-muted-foreground" /></button>)}</div>}
                  </section>)}

                {!about && !asking && <Folds f={f} set={set} skip={top} products={products} setProducts={(p) => setPicks(Object.fromEntries(PRODUCTS.map((x) => [x, p.includes(x)])))} extra={
                  <label className="grid grid-cols-[7rem_1fr] items-center"><span className="text-muted-foreground">Met through</span><select className="w-full bg-transparent py-3 text-lg font-semibold" value={source} onChange={(e) => setMet(e.target.value as Source)}><option value="Field Visit">Site visit</option><option value="Architect Visit">Architect visit</option><option value="Meta Ads">Meta ad</option><option value="Business card">Business card</option></select></label>} />}
                {(text || !card) && <details className="text-base"><summary className="min-h-11 cursor-pointer py-2 text-muted-foreground">Your words, saved in full</summary><textarea aria-label="What you said" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="w-full rounded-2xl border border-input bg-card p-4 text-lg" /></details>}
                {about && card && cards.length < 2 && <button type="button" onClick={() => { more.current = true; scan(about); }} className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-secondary text-[0.875rem] font-medium"><Contact className="h-5 w-5" />Other side</button>}
                {!about && !asking && (
                  <div className="grid grid-cols-2 gap-2 text-[0.875rem] font-medium">
                    {card && <button type="button" onClick={() => { more.current = true; scan(); }} className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-secondary"><Contact className="h-5 w-5" />{cards.length > 1 ? "Both sides read" : "Other side"}</button>}
                    <label className="flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-secondary"><Camera className="h-5 w-5" />{photos.length ? `${photos.length} photo${photos.length > 1 ? "s" : ""}` : "Photo"}<input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { const got = Array.from(e.target.files ?? []); setPhotos((p) => [...p, ...got]); e.target.value = ""; }} /></label>
                    {!card && <button type="button" onClick={locate} className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-secondary">{locating ? <Loader2 className="h-5 w-5 animate-spin" /> : f.latitude ? <Check className="h-5 w-5 text-primary" /> : <MapPin className="h-5 w-5" />}{f.latitude ? "Pinned" : "I'm here"}</button>}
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

