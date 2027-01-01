import { createFileRoute, useNavigate, useBlocker, Link } from "@tanstack/react-router";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";
import { CORE, DetailRow, Folds } from "@/components/app/Details";
import { emptyLead, whoPatch, type LeadForm } from "@/lib/lead-actions";
import { DuplicateWarning } from "@/components/leads/DuplicateWarning";
import { Save, Loader2, Trash2, Camera } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { compressImage } from "@/lib/image-utils";

export const Route = createFileRoute("/leads/$id/edit")({
  head: () => ({ meta: [{ title: "Edit Lead — Cunstruct CRM" }] }),
  component: () => <AppShell title="Edit details"><EditLead /></AppShell>,
});

type Form = LeadForm;
const fromLead = (l: any): Form => Object.fromEntries(Object.entries(emptyLead).map(([k, v]) => [k, l[k] == null ? v : Array.isArray(l[k]) ? l[k].join(", ") : String(l[k])])) as Form;

function EditLead() {
  const { id } = Route.useParams();
  const nav = useNavigate();
  const { user } = useAuth();
  const draftKey = `draft:lead:${id}`;

  const [f, setF] = useState<Form | null>(null);
  const [products, setProducts] = useState<string[]>([]);
  const [photos, setPhotos] = useState<{ id: string; image_url: string }[]>([]);
  const [newPhotos, setNewPhotos] = useState<File[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const saved = useRef(false); // leaving after a save never asks
  const initialRef = useRef<{ form: Form; products: string[] } | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["lead-edit", id],
    queryFn: async () => {
      const [{ data: lead }, { data: lps }, { data: ph }] = await Promise.all([
        supabase.from("leads").select("*").eq("id", id).single(),
        supabase.from("lead_products").select("*").eq("lead_id", id),
        supabase.from("photos").select("id, image_url").eq("lead_id", id).order("created_at", { ascending: false }),
      ]);
      return { lead, products: (lps ?? []).map((p: any) => p.product), photos: ph ?? [] };
    },
  });

  // Initialize from lead, then overlay any saved draft
  useEffect(() => {
    if (!data?.lead || initialRef.current) return;
    const baseForm = fromLead(data.lead);
    initialRef.current = { form: baseForm, products: data.products };
    setProducts(data.products);
    setPhotos(data.photos);
    let restored = false;
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) {
        const draft = JSON.parse(raw);
        if (draft && draft.savedAt && (Date.now() - draft.savedAt < 7 * 86_400_000)) {
          if (confirm("Resume unsaved draft from earlier?")) {
            setF({ ...baseForm, ...draft.form });
            setProducts(draft.products ?? data.products);
            setDirty(true);
            restored = true;
          } else {
            localStorage.removeItem(draftKey);
          }
        }
      }
    } catch {}
    if (!restored) setF(baseForm);
  }, [data, draftKey]);

  // Autosave draft (debounced)
  useEffect(() => {
    if (!f || !dirty) return;
    const t = setTimeout(() => {
      try {
        localStorage.setItem(draftKey, JSON.stringify({ form: f, products, savedAt: Date.now() }));
      } catch {}
    }, 800);
    return () => clearTimeout(t);
  }, [f, products, dirty, draftKey]);

  // Block navigation when dirty
  useBlocker({
    shouldBlockFn: () => {
      if (!dirty || saved.current) return false;
      return !confirm("You have unsaved changes. Leave anyway?");
    },
  });

  // Block tab close
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setF((p) => p ? ({ ...p, [k]: v }) : p);
    setDirty(true);
  };
  const addPhotos = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    setNewPhotos((p) => [...p, ...files]);
    setDirty(true);
  };
  const deletePhoto = async (photoId: string) => {
    if (!confirm("Delete this photo?")) return;
    const { error } = await supabase.from("photos").delete().eq("id", photoId);
    if (error) return toast.error(error.message);
    setPhotos((p) => p.filter((x) => x.id !== photoId));
  };

  const save = async () => {
    if (!f || !user) return;
    if (![f.site_name, f.company_name, f.contact_name].some((x) => x.trim())) { toast.error("Add a name first"); return; }
    setSaving(true);
    try {
      const payload: any = {
        ...whoPatch(f),
        site_name: f.site_name.trim() || f.company_name.trim() || f.contact_name.trim(),
        contact_name: f.contact_name || null,
        contact_phone: f.contact_phone || null,
        alternate_phone: f.alternate_phone || null,
        company_name: f.company_name || null,
        architect_name: f.architect_name || null,
        contractor_name: f.contractor_name || null,
        site_address: f.site_address || null,
        landmark: f.landmark || null,
        project_type: f.project_type || null,
        project_size_sqft: f.project_size_sqft ? Number(f.project_size_sqft) : null,
        num_floors: f.num_floors ? Number(f.num_floors) : null,
        estimated_budget: f.estimated_budget ? Number(f.estimated_budget) : null,
        expected_completion: f.expected_completion || null,
        stage: f.stage || null,
        status: f.status,
        priority: f.priority,
        notes: f.notes || null,
        exact_requirement: f.exact_requirement || null,
      };
      const { error } = await supabase.from("leads").update(payload).eq("id", id);
      if (error) throw error;

      // Reconcile products
      const orig = initialRef.current?.products ?? [];
      const toAdd = products.filter((p) => !orig.includes(p));
      const toRem = orig.filter((p) => !products.includes(p));
      if (toAdd.length) await supabase.from("lead_products").insert(toAdd.map((product) => ({ lead_id: id, product })));
      if (toRem.length) await supabase.from("lead_products").delete().eq("lead_id", id).in("product", toRem);

      // Photos
      for (const file of newPhotos) {
        const compressed = await compressImage(file).catch(() => file);
        const ext = compressed.name.split(".").pop() ?? "jpg";
        const path = `${user.id}/${id}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
        const { error: upErr } = await supabase.storage.from("lead-photos").upload(path, compressed, { contentType: compressed.type });
        if (upErr) { toast.error(upErr.message); continue; }
        const { data: pub } = supabase.storage.from("lead-photos").getPublicUrl(path);
        await supabase.from("photos").insert({ lead_id: id, user_id: user.id, image_url: pub.publicUrl, image_type: "site" });
      }

      localStorage.removeItem(draftKey);
      saved.current = true; setDirty(false);
      toast.success("Saved");
      nav({ to: "/leads/$id", params: { id } });
    } catch (e: any) {
      toast.error(e.message ?? "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const dupPhone = useMemo(() => f?.contact_phone?.trim() ?? "", [f?.contact_phone]);
  const dupSite = useMemo(() => f?.site_name?.trim() ?? "", [f?.site_name]);
  const dupAddr = useMemo(() => f?.site_address?.trim() ?? "", [f?.site_address]);

  if (isLoading || !f) return <p className="text-muted-foreground">Loading…</p>;

  return (
    <div className="space-y-4 pb-24">
      {dirty && (
        <div className="rounded-md border-2 border-primary bg-primary/10 px-3 py-2 text-sm font-bold">
          Unsaved changes — autosaving draft locally
        </div>
      )}

      <DuplicateWarning excludeId={id} phone={dupPhone} siteName={dupSite} address={dupAddr} />

      <section aria-label="Details" className="paper rounded-3xl px-5 py-2">
        {CORE.map((k) => <DetailRow key={k} k={k} value={f[k]} onChange={(v) => set(k, v)} />)}
      </section>
      <Folds f={f} set={set} skip={["projects_handled"]} products={products} setProducts={(p) => { setProducts(p); setDirty(true); }} />

      <Section title="Photos">
        <label>
          <input type="file" accept="image/*" capture="environment" multiple onChange={addPhotos} className="hidden" id="edit-photo-input" />
          <Button asChild variant="secondary" className="w-full">
            <label htmlFor="edit-photo-input"><Camera className="h-4 w-4 mr-2" />Add photos ({newPhotos.length})</label>
          </Button>
        </label>
        {(photos.length > 0 || newPhotos.length > 0) && (
          <div className="grid grid-cols-3 gap-2 mt-2">
            {photos.map((p) => (
              <div key={p.id} className="relative aspect-square rounded overflow-hidden border-2">
                <img src={p.image_url} alt="" className="w-full h-full object-cover" loading="lazy" />
                <button onClick={() => deletePhoto(p.id)}
                  className="absolute top-1 right-1 rounded bg-destructive text-destructive-foreground p-1">
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
            {newPhotos.map((p, i) => (
              <div key={i} className="aspect-square rounded overflow-hidden border-2 border-primary">
                <img src={URL.createObjectURL(p)} alt="" className="w-full h-full object-cover" />
              </div>
            ))}
          </div>
        )}
      </Section>

      <div className="flex justify-center">
        <Link to="/leads/$id" params={{ id }} className="text-sm text-muted-foreground">Cancel</Link>
      </div>

      <div className="fixed bottom-4 inset-x-0 z-30 px-4 safe-bottom">
        <div className="max-w-xl mx-auto">
          <Button onClick={save} disabled={saving || !dirty} size="lg" className="w-full h-14 text-base font-semibold rounded-full shadow-lg disabled:opacity-100 disabled:bg-secondary disabled:text-muted-foreground">
            {saving ? <Loader2 className="h-5 w-5 mr-2 animate-spin" /> : <Save className="h-5 w-5 mr-2" />}
            Save Changes
          </Button>
        </div>
      </div>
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
