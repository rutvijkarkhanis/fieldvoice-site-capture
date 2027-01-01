import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { format, parseISO } from "date-fns";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MapPin, Camera, Loader2, Save } from "lucide-react";
import { STAGES, STATUSES, PRIORITIES, PROJECT_TYPES, PRODUCTS, BOQ_STATUSES } from "@/lib/constants";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { compressImage } from "@/lib/image-utils";
import { VoiceBox } from "@/components/voice/VoiceBox";
import { parseVoice, type Source } from "@/lib/voice-parse";
import { handOver, loadDraft, saveDraft } from "@/lib/draft";

export const Route = createFileRoute("/add")({
  head: () => ({ meta: [{ title: "Add Lead — Cunstruct CRM" }] }),
  component: () => <AppShell title="Add Lead"><AddLead /></AppShell>,
});

const SOURCES: [Source, string][] = [["Field Visit", "Site visit"], ["Architect Visit", "Architect"], ["Meta Ads", "Meta ad"]];

type Form = {
  site_name: string; contact_name: string; contact_phone: string; alternate_phone: string;
  company_name: string; architect_name: string; contractor_name: string;
  boq_status: string;
  site_address: string; landmark: string;
  latitude: string; longitude: string;
  project_type: string; project_size_sqft: string; num_floors: string; estimated_budget: string; expected_completion: string;
  stage: string; status: string; priority: string;
  notes: string; exact_requirement: string; followup_date: string;
  city: string; projects_handled: string;
};

const empty: Form = {
  site_name: "", contact_name: "", contact_phone: "", alternate_phone: "",
  company_name: "", architect_name: "", contractor_name: "",
  boq_status: "Not Offered",
  site_address: "", landmark: "", latitude: "", longitude: "",
  project_type: "", project_size_sqft: "", num_floors: "", estimated_budget: "", expected_completion: "",
  stage: "", status: "New", priority: "Warm", notes: "", exact_requirement: "", followup_date: "",
  city: "", projects_handled: "",
};

function AddLead() {
  const nav = useNavigate();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [draft] = useState(() => loadDraft(user?.id));
  const [transcript, setTranscript] = useState(draft?.text ?? "");
  const [typed, setTyped] = useState<Partial<Form>>(draft?.typed ?? {}); // changed by hand: always wins over voice
  const [picks, setPicks] = useState<Record<string, boolean>>(draft?.picks ?? {});
  const [pickedSource, setSource] = useState<Source | undefined>(draft?.source as Source | undefined);
  const [photos, setPhotos] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [gpsBusy, setGpsBusy] = useState(false);

  const spoken = useMemo(() => parseVoice(transcript), [transcript]);
  const source = pickedSource ?? spoken.source ?? "Field Visit";
  const f = useMemo<Form>(() => {
    const said: Record<string, string> = {};
    for (const [k, v] of Object.entries(spoken)) if (k in empty) said[k] = String(v);
    if (source === "Architect Visit" && !said.architect_name && said.contact_name) said.architect_name = said.contact_name;
    if (source === "Meta Ads" && !said.contact_name && said.architect_name) said.contact_name = said.architect_name;
    return { ...empty, ...said, ...typed };
  }, [spoken, typed, source]);
  const products = PRODUCTS.filter((p) => picks[p] ?? spoken.products.includes(p)) as string[];
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setTyped((p) => ({ ...p, [k]: v }));
  const started = !!transcript.trim() || Object.values(typed).some(Boolean) || Object.values(picks).some(Boolean) || photos.length > 0;

  useEffect(() => { if (user) saveDraft(started ? { user: user.id, text: transcript, typed: typed as Record<string, string>, picks, source: pickedSource } : null); }, [user, started, transcript, typed, picks, pickedSource]);
  const clear = () => { setTranscript(""); setTyped({}); setPicks({}); setSource(undefined); setPhotos([]); };

  // is this somebody we already have?
  const digits = f.contact_phone.replace(/\D/g, "").slice(-10);
  const person = (source === "Architect Visit" ? f.architect_name : f.contact_name).replace(/[%,()"\\]/g, " ").trim(), site = f.site_name.replace(/[%,()"\\]/g, " ").trim();
  const { data: known = [] } = useQuery({
    queryKey: ["known-lead", digits, person, site],
    enabled: digits.length === 10 || person.length >= 4 || site.length >= 4,
    queryFn: async ({ signal }) => {
      await new Promise((r) => setTimeout(r, 400)); if (signal.aborted) return [];
      const any: string[] = [];
      if (digits.length === 10) any.push(`contact_phone.ilike.%${digits.slice(0, 5)}%${digits.slice(5)}%`);
      if (person.length >= 4) any.push(`contact_name.ilike.%${person}%`, `architect_name.ilike.%${person}%`);
      if (site.length >= 4) any.push(`site_name.ilike.%${site}%`);
      const { data, error } = await supabase.from("leads").select("id,site_name,contact_name,contact_phone").or(any.join(",")).order("updated_at", { ascending: false }).limit(3);
      if (error) throw error;
      return data;
    },
  });

  const captureGPS = () => {
    if (!navigator.geolocation) { toast.error("Geolocation unavailable"); return; }
    setGpsBusy(true);
    navigator.geolocation.getCurrentPosition(async (pos) => {
      set("latitude", String(pos.coords.latitude));
      set("longitude", String(pos.coords.longitude));
      try {
        const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${pos.coords.latitude}&lon=${pos.coords.longitude}`);
        const j = await r.json();
        if (j.display_name && !f.site_address) set("site_address", j.display_name);
      } catch {}
      setGpsBusy(false);
      toast.success("Location captured");
    }, (e) => { setGpsBusy(false); toast.error(e.message); }, { enableHighAccuracy: true, timeout: 10000 });
  };

  const toggleProduct = (p: string) => setPicks((cur) => ({ ...cur, [p]: !products.includes(p) }));
  const onPhoto = (e: React.ChangeEvent<HTMLInputElement>) => setPhotos((p) => [...p, ...Array.from(e.target.files ?? [])]);

  const save = async () => {
    if (!f.contact_name.trim() && !f.site_name.trim() && !f.architect_name.trim()) { toast.error("Say or type a name or a site first"); return; }
    if (!user) return;
    setSaving(true);
    try {
      const siteName = f.site_name.trim() || f.contact_name.trim() || f.architect_name.trim() || "Untitled";

      const payload: any = {
        owner_id: user.id,
        site_name: siteName,
        contact_name: f.contact_name || (source === "Architect Visit" ? f.architect_name : "") || null,
        contact_phone: f.contact_phone || null,
        alternate_phone: f.alternate_phone || null,
        company_name: f.company_name || null,
        architect_name: f.architect_name || null,
        contractor_name: f.contractor_name || null,
        lead_type: source as any,
        boq_status: (f.boq_status || null) as any,
        site_address: f.site_address || f.city || null,
        landmark: f.landmark || null,
        latitude: f.latitude ? Number(f.latitude) : null,
        longitude: f.longitude ? Number(f.longitude) : null,
        project_type: f.project_type || null,
        project_size_sqft: f.project_size_sqft ? Number(f.project_size_sqft) : null,
        num_floors: f.num_floors ? Number(f.num_floors) : null,
        estimated_budget: f.estimated_budget ? Number(f.estimated_budget) : null,
        expected_completion: f.expected_completion || null,
        stage: f.stage || null,
        status: f.status,
        priority: f.priority,
        notes: [f.notes, f.projects_handled ? `Projects handled: ${f.projects_handled}` : ""].filter(Boolean).join("\n") || null,
        exact_requirement: f.exact_requirement || null,
      };

      const { data: lead, error } = await supabase.from("leads").insert(payload).select().single();
      if (error) throw error;
      // the lead exists from here on: anything that fails is named, and saving again would make a second lead
      const missed: string[] = [];
      const check = (what: string, r: { error: unknown }) => { if (r.error) { console.error(what, r.error); missed.push(what); } };

      if (products.length) {
        check("products", await supabase.from("lead_products").insert(products.map((product) => ({ lead_id: lead.id, product }))));
      }

      for (const file of photos) {
        const compressed = await compressImage(file).catch(() => file);
        const ext = compressed.name.split(".").pop() ?? "jpg";
        const path = `${user.id}/${lead.id}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
        const { error: upErr } = await supabase.storage.from("lead-photos").upload(path, compressed, { contentType: compressed.type });
        if (upErr) { check("a photo", { error: upErr }); continue; }
        const { data: pub } = supabase.storage.from("lead-photos").getPublicUrl(path);
        check("a photo", await supabase.from("photos").insert({ lead_id: lead.id, user_id: user.id, image_url: pub.publicUrl, image_type: "site" }));
      }

      check("your spoken words", await supabase.from("activities").insert({
        lead_id: lead.id, user_id: user.id, activity_type: source,
        notes: f.notes || null, transcript: transcript || null,
      }));

      if (f.followup_date) {
        check("the follow-up date", await supabase.from("followups").insert({
          lead_id: lead.id, user_id: user.id, due_date: f.followup_date, reminder_notes: "Follow-up scheduled",
        }));
      }

      if (missed.length) toast.error(`Lead saved, but not ${[...new Set(missed)].join(", ")}. Please add it here.`, { duration: 10000 }); else toast.success("Lead saved");
      saveDraft(null); clear();
      qc.invalidateQueries();
      nav({ to: "/leads/$id", params: { id: lead.id } });
    } catch (e: any) {
      toast.error(e.message ?? "Save failed");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 pb-28">
      <VoiceBox text={transcript} onText={setTranscript} title="Speak the lead" hint="“Visited Sharma Residence in Sector 45, met Rahul, 98765 43210, plaster stage, needs 500 bags of white cement, follow up Tuesday”">
        {transcript.trim() && <Understood f={f} products={products} />}
        {known.length > 0 && (
          <div className="rounded-md border-2 border-accent bg-accent/30 p-3 text-sm space-y-2">
            <p className="font-bold">Already one of these?</p>
            {known.map((k) => (
              <Button key={k.id} type="button" variant="outline" className="w-full h-auto min-h-11 justify-start whitespace-normal text-left" onClick={() => { handOver(k.id, transcript); saveDraft(null); clear(); nav({ to: "/leads/$id", params: { id: k.id } }); }}>
                Update {k.site_name}{k.contact_name && k.contact_name !== k.site_name ? ` · ${k.contact_name}` : ""}
              </Button>))}
          </div>)}
        {started && <button type="button" className="min-h-11 text-sm text-muted-foreground underline" onClick={() => { if (confirm("Clear everything on this page?")) clear(); }}>Start over</button>}
      </VoiceBox>

      <div role="group" aria-label="How you met" className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1">
        {SOURCES.map(([k, label]) => (
          <button key={k} type="button" aria-pressed={source === k} onClick={() => setSource(k)} className={cn("min-h-11 rounded-md text-sm font-semibold", source === k ? "bg-secondary text-secondary-foreground" : "text-muted-foreground")}>{label}</button>))}
      </div>

      {/* FIELD VISIT FORM */}
      {source === "Field Visit" && (
        <>
          <Section title="Site Info">
            <Field label="Site name *"><Input value={f.site_name} onChange={(e) => set("site_name", e.target.value)} /></Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Contact"><Input value={f.contact_name} onChange={(e) => set("contact_name", e.target.value)} /></Field>
              <Field label="Phone"><Input type="tel" value={f.contact_phone} onChange={(e) => set("contact_phone", e.target.value)} /></Field>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Architect"><Input value={f.architect_name} onChange={(e) => set("architect_name", e.target.value)} /></Field>
              <Field label="Contractor"><Input value={f.contractor_name} onChange={(e) => set("contractor_name", e.target.value)} /></Field>
            </div>
          </Section>

          <Section title="Location">
            <Button onClick={captureGPS} disabled={gpsBusy} variant="secondary" className="w-full">
              {gpsBusy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <MapPin className="h-4 w-4 mr-2" />}
              Capture Current Location
            </Button>
            <Field label="Address"><Textarea value={f.site_address} onChange={(e) => set("site_address", e.target.value)} rows={2} /></Field>
            <Field label="Landmark"><Input value={f.landmark} onChange={(e) => set("landmark", e.target.value)} /></Field>
            {f.latitude && f.longitude && <p className="text-xs text-muted-foreground">📍 {Number(f.latitude).toFixed(5)}, {Number(f.longitude).toFixed(5)}</p>}
          </Section>

          <Section title="Project">
            <div className="grid grid-cols-2 gap-2">
              <Field label="Type">
                <Select value={f.project_type} onValueChange={(v) => set("project_type", v)}>
                  <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                  <SelectContent>{PROJECT_TYPES.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
              <Field label="Stage">
                <Select value={f.stage} onValueChange={(v) => set("stage", v)}>
                  <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                  <SelectContent>{STAGES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Size (sqft)"><Input type="number" value={f.project_size_sqft} onChange={(e) => set("project_size_sqft", e.target.value)} /></Field>
              <Field label="Floors"><Input type="number" value={f.num_floors} onChange={(e) => set("num_floors", e.target.value)} /></Field>
            </div>
          </Section>

          <Section title="Pipeline">
            <div className="grid grid-cols-2 gap-2">
              <Field label="Priority">
                <Select value={f.priority} onValueChange={(v) => set("priority", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{PRIORITIES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
              <Field label="Follow-up date"><Input type="date" value={f.followup_date} onChange={(e) => set("followup_date", e.target.value)} /></Field>
            </div>
          </Section>

          <Section title="Product Interests">
            <div className="flex flex-wrap gap-1.5">
              {PRODUCTS.map((p) => (
                <button type="button" key={p} onClick={() => toggleProduct(p)} className={cn("px-2.5 py-1 rounded-full text-xs font-semibold border-2 transition-colors", products.includes(p) ? "bg-primary text-primary-foreground border-primary" : "border-border bg-card")}>
                  {p}
                </button>
              ))}
            </div>
          </Section>

          <Section title="Exact Requirement">
            <Textarea value={f.exact_requirement} onChange={(e) => set("exact_requirement", e.target.value)} rows={4} placeholder="e.g. 500 kg Birla White wall putty, 20 bags JK White Cement…" />
          </Section>

          <Section title="Photos">
            <label className="block">
              <input type="file" accept="image/*" capture="environment" multiple onChange={onPhoto} className="hidden" id="photo-input" />
              <Button asChild variant="secondary" className="w-full">
                <label htmlFor="photo-input"><Camera className="h-4 w-4 mr-2" />Add photos ({photos.length})</label>
              </Button>
            </label>
            {photos.length > 0 && (
              <div className="grid grid-cols-4 gap-2 mt-2">
                {photos.map((p, i) => <div key={i} className="aspect-square rounded overflow-hidden border-2"><img src={URL.createObjectURL(p)} alt="" className="w-full h-full object-cover" /></div>)}
              </div>
            )}
          </Section>

          <Section title="Notes">
            <Textarea value={f.notes} onChange={(e) => set("notes", e.target.value)} rows={3} placeholder="Anything else worth remembering…" />
          </Section>
        </>
      )}

      {/* ARCHITECT VISIT FORM */}
      {source === "Architect Visit" && (
        <>
          <Section title="Architect Details">
            <Field label="Architect name *"><Input value={f.architect_name} onChange={(e) => set("architect_name", e.target.value)} /></Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Firm / Company"><Input value={f.company_name} onChange={(e) => set("company_name", e.target.value)} /></Field>
              <Field label="City"><Input value={f.city} onChange={(e) => set("city", e.target.value)} /></Field>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Phone"><Input type="tel" value={f.contact_phone} onChange={(e) => set("contact_phone", e.target.value)} /></Field>
              <Field label="Alt phone"><Input type="tel" value={f.alternate_phone} onChange={(e) => set("alternate_phone", e.target.value)} /></Field>
            </div>
          </Section>

          <Section title="Their Projects">
            <Field label="Types of projects they handle">
              <Textarea value={f.projects_handled} onChange={(e) => set("projects_handled", e.target.value)} rows={2} placeholder="e.g. Residential villas, commercial complexes, hotels…" />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Typical budget (₹)"><Input type="number" value={f.estimated_budget} onChange={(e) => set("estimated_budget", e.target.value)} /></Field>
              <Field label="Active projects now"><Input type="number" value={f.num_floors} onChange={(e) => set("num_floors", e.target.value)} placeholder="Count" /></Field>
            </div>
          </Section>

          <Section title="BOQ & Products">
            <Field label="BOQ Status">
              <Select value={f.boq_status} onValueChange={(v) => set("boq_status", v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{BOQ_STATUSES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <Field label="Products discussed">
              <div className="flex flex-wrap gap-1.5 mt-1">
                {PRODUCTS.map((p) => (
                  <button type="button" key={p} onClick={() => toggleProduct(p)} className={cn("px-2.5 py-1 rounded-full text-xs font-semibold border-2 transition-colors", products.includes(p) ? "bg-primary text-primary-foreground border-primary" : "border-border bg-card")}>
                    {p}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="Exact requirement / quantities">
              <Textarea value={f.exact_requirement} onChange={(e) => set("exact_requirement", e.target.value)} rows={3} placeholder="Brands, specs, quantities they need…" />
            </Field>
          </Section>

          <Section title="Follow-up">
            <div className="grid grid-cols-2 gap-2">
              <Field label="Priority">
                <Select value={f.priority} onValueChange={(v) => set("priority", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{PRIORITIES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
              <Field label="Follow-up date"><Input type="date" value={f.followup_date} onChange={(e) => set("followup_date", e.target.value)} /></Field>
            </div>
            <Field label="Notes">
              <Textarea value={f.notes} onChange={(e) => set("notes", e.target.value)} rows={3} placeholder="What was discussed, next steps…" />
            </Field>
          </Section>
        </>
      )}

      {/* META ADS FORM */}
      {source === "Meta Ads" && (
        <>
          <Section title="Lead Details">
            <Field label="Name *"><Input value={f.contact_name} onChange={(e) => set("contact_name", e.target.value)} /></Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Phone *"><Input type="tel" value={f.contact_phone} onChange={(e) => set("contact_phone", e.target.value)} /></Field>
              <Field label="City"><Input value={f.city} onChange={(e) => set("city", e.target.value)} /></Field>
            </div>
          </Section>

          <Section title="Project">
            <div className="grid grid-cols-2 gap-2">
              <Field label="Project type">
                <Select value={f.project_type} onValueChange={(v) => set("project_type", v)}>
                  <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                  <SelectContent>{PROJECT_TYPES.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
              <Field label="Budget (₹)"><Input type="number" value={f.estimated_budget} onChange={(e) => set("estimated_budget", e.target.value)} /></Field>
            </div>
            <Field label="What are they looking for?">
              <Textarea value={f.exact_requirement} onChange={(e) => set("exact_requirement", e.target.value)} rows={3} placeholder="What did they fill in the ad form / what do they need?" />
            </Field>
          </Section>

          <Section title="Products Interested In">
            <div className="flex flex-wrap gap-1.5">
              {PRODUCTS.map((p) => (
                <button type="button" key={p} onClick={() => toggleProduct(p)} className={cn("px-2.5 py-1 rounded-full text-xs font-semibold border-2 transition-colors", products.includes(p) ? "bg-primary text-primary-foreground border-primary" : "border-border bg-card")}>
                  {p}
                </button>
              ))}
            </div>
          </Section>

          <Section title="Pipeline">
            <div className="grid grid-cols-2 gap-2">
              <Field label="Priority">
                <Select value={f.priority} onValueChange={(v) => set("priority", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{PRIORITIES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
              <Field label="Follow-up date"><Input type="date" value={f.followup_date} onChange={(e) => set("followup_date", e.target.value)} /></Field>
            </div>
            <Field label="Notes">
              <Textarea value={f.notes} onChange={(e) => set("notes", e.target.value)} rows={2} placeholder="Any additional context…" />
            </Field>
          </Section>
        </>
      )}

      {started && <div className="fixed bottom-28 inset-x-0 z-30 px-4">
        <div className="max-w-xl mx-auto">
          <Button onClick={save} disabled={saving} size="lg" className="w-full h-14 text-base font-bold uppercase tracking-wider shadow-lg">
            {saving ? <Loader2 className="h-5 w-5 mr-2 animate-spin" /> : <Save className="h-5 w-5 mr-2" />}
            Save Lead
          </Button>
        </div>
      </div>}
    </div>
  );
}

const SHOWN: [keyof Form, string][] = [["site_name", "Site"], ["contact_name", "Contact"], ["contact_phone", "Phone"], ["alternate_phone", "Other phone"], ["architect_name", "Architect"], ["contractor_name", "Contractor"], ["company_name", "Company"], ["site_address", "Address"], ["landmark", "Landmark"], ["project_type", "Type"], ["stage", "Stage"], ["project_size_sqft", "Sqft"], ["num_floors", "Floors"], ["estimated_budget", "Budget"], ["followup_date", "Follow-up"], ["exact_requirement", "Needs"]];
function Understood({ f, products }: { f: Form; products: string[] }) {
  const show = (k: keyof Form) => (k === "estimated_budget" ? `₹${Number(f[k]).toLocaleString("en-IN")}` : k === "followup_date" ? format(parseISO(f[k]), "EEE d MMM") : f[k]);
  const rows = SHOWN.filter(([k]) => f[k]);
  return (
    <div aria-live="polite" className="text-sm">
      {rows.length === 0 && products.length === 0 ? <p className="text-muted-foreground">Nothing recognised yet. Your words are still kept with the lead.</p> : (
        <dl aria-label="Understood" className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          {rows.map(([k, label]) => <div key={k} className="contents"><dt className="text-muted-foreground">{label}</dt><dd className="font-semibold break-words">{show(k)}</dd></div>)}
          {f.priority !== "Warm" && <div className="contents"><dt className="text-muted-foreground">Priority</dt><dd className="font-semibold">{f.priority}</dd></div>}
          {products.length > 0 && <div className="contents"><dt className="text-muted-foreground">Products</dt><dd className="font-semibold">{products.join(", ")}</dd></div>}
        </dl>)}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card><CardContent className="p-4 space-y-3">
      <h2 className="display text-base">{title}</h2>
      {children}
    </CardContent></Card>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1"><Label className="text-xs uppercase tracking-wider font-bold text-muted-foreground">{label}</Label>{children}</div>;
}
