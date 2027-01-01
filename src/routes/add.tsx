import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { MapPin, Camera, Loader2, Save } from "lucide-react";
import { STAGES, PRIORITIES, PROJECT_TYPES, PRODUCTS, BOQ_STATUSES } from "@/lib/constants";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { parseVoice, type Source } from "@/lib/voice-parse";
import { carried, loadDraft, saveDraft } from "@/lib/draft";
import { saveLead, toForm, type LeadForm } from "@/lib/lead-actions";

export const Route = createFileRoute("/add")({
  head: () => ({ meta: [{ title: "Add Lead — Cunstruct CRM" }] }),
  component: () => <AppShell title="All details"><AddLead /></AppShell>,
});

const SOURCES: [Source, string][] = [["Field Visit", "Site visit"], ["Architect Visit", "Architect"], ["Meta Ads", "Meta ad"]];

type Form = LeadForm;

function AddLead() {
  const nav = useNavigate();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [draft] = useState(() => loadDraft(user?.id));
  const transcript = draft?.text ?? "";
  const [typed, setTyped] = useState<Partial<Form>>(draft?.typed ?? {}); // changed by hand: always wins over voice
  const [picks, setPicks] = useState<Record<string, boolean>>(draft?.picks ?? {});
  const [pickedSource, setSource] = useState<Source | undefined>(draft?.source as Source | undefined);
  const [photos, setPhotos] = useState<File[]>(() => carried.photos);
  const [saving, setSaving] = useState(false);
  const [gpsBusy, setGpsBusy] = useState(false);

  const spoken = useMemo(() => parseVoice(transcript), [transcript]);
  const source = pickedSource ?? spoken.source ?? "Field Visit";
  const f = useMemo(() => toForm(spoken, typed, source), [spoken, typed, source]);
  const products = PRODUCTS.filter((p) => picks[p] ?? spoken.products.includes(p)) as string[];
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setTyped((p) => ({ ...p, [k]: v }));
  const started = !!transcript.trim() || Object.values(typed).some(Boolean) || Object.values(picks).some(Boolean) || photos.length > 0;

  useEffect(() => { if (user) saveDraft(started ? { user: user.id, text: transcript, typed: typed as Record<string, string>, picks, source: pickedSource } : null); }, [user, started, transcript, typed, picks, pickedSource]);
  useEffect(() => { carried.photos = []; }, []);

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
    if (!user) return;
    if (!f.contact_name.trim() && !f.site_name.trim() && !f.architect_name.trim()) { toast.error("Add a name or a site first"); return; }
    setSaving(true);
    try {
      const { id, missed } = await saveLead(f, source, products, photos, transcript, user.id);
      if (missed.length) toast.error(`Saved, but not ${missed.join(", ")}. Please add it here.`, { duration: 10000 }); else toast.success("Saved");
      saveDraft(null); qc.invalidateQueries();
      nav({ to: "/leads/$id", params: { id }, replace: true });
    } catch (e: any) { toast.error(`Not saved: ${e.message ?? "please try again"}`); } finally { setSaving(false); }
  };

  return (
    <div className="space-y-4 pb-28">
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
                <button type="button" key={p} onClick={() => toggleProduct(p)} className={cn("min-h-10 px-3.5 rounded-full text-sm font-medium border transition-colors", products.includes(p) ? "bg-primary text-primary-foreground border-primary" : "border-border bg-card")}>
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
              <input type="file" accept="image/*" multiple onChange={onPhoto} className="hidden" id="photo-input" />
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
                  <button type="button" key={p} onClick={() => toggleProduct(p)} className={cn("min-h-10 px-3.5 rounded-full text-sm font-medium border transition-colors", products.includes(p) ? "bg-primary text-primary-foreground border-primary" : "border-border bg-card")}>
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
                <button type="button" key={p} onClick={() => toggleProduct(p)} className={cn("min-h-10 px-3.5 rounded-full text-sm font-medium border transition-colors", products.includes(p) ? "bg-primary text-primary-foreground border-primary" : "border-border bg-card")}>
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

      {started && <div className="fixed bottom-4 inset-x-0 z-30 px-4">
        <div className="max-w-xl mx-auto">
          <Button onClick={save} disabled={saving} size="lg" className="w-full h-14 text-base font-semibold rounded-full shadow-lg">
            {saving ? <Loader2 className="h-5 w-5 mr-2 animate-spin" /> : <Save className="h-5 w-5 mr-2" />}
            Save
          </Button>
        </div>
      </div>}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card><CardContent className="p-4 space-y-3">
      <h2 className="text-lg">{title}</h2>
      {children}
    </CardContent></Card>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1"><Label className="text-sm text-muted-foreground">{label}</Label>{children}</div>;
}
