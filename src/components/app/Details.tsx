import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { DECIDES, FIRM_TYPES, PRIORITIES, PRODUCTS, PROJECT_KINDS, PROJECT_TYPES, ROLES, STAGES } from "@/lib/constants";
import type { LeadForm } from "@/lib/lead-actions";
import { cn } from "@/lib/utils";

export type Key = keyof LeadForm;
type Spec = { label: string; options?: readonly string[]; type?: string; many?: readonly string[]; long?: boolean };
/** Every detail a lead can have, in one place: the mic screen and the edit page show the same rows. */
export const SPEC: Partial<Record<Key, Spec>> = {
  contact_name: { label: "Person" }, person_role: { label: "Role", options: ROLES }, company_name: { label: "Company" }, firm_type: { label: "Kind of firm", options: FIRM_TYPES }, contact_phone: { label: "Phone", type: "tel" }, email: { label: "Email", type: "email" }, met_at: { label: "Met at" },
  followup_date: { label: "Next", type: "date" }, followup_time: { label: "At", type: "time" },
  project_kinds: { label: "Takes on", many: PROJECT_KINDS }, city: { label: "City" }, live_projects: { label: "Running now", type: "number" }, decides: { label: "Decides?", options: DECIDES }, projects_handled: { label: "Projects", long: true },
  site_name: { label: "Site" }, site_address: { label: "Address", long: true }, landmark: { label: "Landmark" }, stage: { label: "Stage", options: STAGES }, project_type: { label: "Type", options: PROJECT_TYPES }, num_floors: { label: "Floors", type: "number" }, project_size_sqft: { label: "Sq ft", type: "number" }, estimated_budget: { label: "Budget ₹", type: "number" },
  exact_requirement: { label: "Needs", long: true }, architect_name: { label: "Architect" }, contractor_name: { label: "Contractor" }, alternate_phone: { label: "Other phone", type: "tel" }, priority: { label: "Priority", options: PRIORITIES }, notes: { label: "Notes", long: true },
};
/** Always on show. The rest sits in three folds. */
export const CORE: Key[] = ["contact_name", "person_role", "company_name", "firm_type", "contact_phone"];
export const FOLDS: { title: string; hint: string; keys: Key[]; products?: boolean }[] = [
  { title: "About the firm", hint: "What they build, city, projects running, who decides", keys: ["project_kinds", "city", "live_projects", "projects_handled", "decides"] },
  { title: "The site", hint: "Address, stage, size, budget, what they need", keys: ["site_name", "site_address", "landmark", "stage", "project_type", "num_floors", "project_size_sqft", "estimated_budget", "exact_requirement", "architect_name", "contractor_name"], products: true },
  { title: "Anything else", hint: "Notes, email, other phone, priority", keys: ["notes", "email", "alternate_phone", "met_at", "priority"] },
];
export const kinds = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);
export const shownValue = (k: Key, v: string) => (k === "estimated_budget" ? `₹${Number(v).toLocaleString("en-IN")}` : k === "num_floors" ? `${v} floors` : k === "live_projects" ? `${v} running now` : k === "project_size_sqft" ? `${Number(v).toLocaleString("en-IN")} sq ft` : k === "project_kinds" ? kinds(v).join(", ") : k === "decides" ? (v === "Yes" ? "Decides buying" : v === "Someone else" ? "Someone else decides" : v) : v);

export function DetailRow({ k, value, onChange }: { k: Key; value: string; onChange: (v: string) => void }) {
  const s = SPEC[k]!, look = "w-full min-w-0 bg-transparent py-3 text-lg font-semibold outline-none";
  if (s.many) return <div className="border-b border-border py-3 last:border-0"><span className="mb-2 block text-muted-foreground">{s.label}</span><Chips label={s.label} all={s.many} on={kinds(value)} onChange={(x) => onChange(x.join(", "))} /></div>;
  return (
    <label className="grid grid-cols-[7rem_1fr] items-center border-b border-border last:border-0 focus-within:border-foreground">
      <span className="text-muted-foreground">{s.label}</span>
      {s.options ? <select className={cn(look, !value && "font-normal text-muted-foreground")} value={value} onChange={(e) => onChange(e.target.value)}><option value="">Not set</option>{[...s.options, ...(value && !s.options.includes(value) ? [value] : [])].map((o) => <option key={o}>{o}</option>)}</select>
        : s.long ? <textarea className={`${look} resize-none field-sizing-content`} rows={Math.min(5, Math.ceil(value.length / 20) || 1)} value={value} onChange={(e) => onChange(e.target.value)} />
        : <input className={look} type={s.type === "number" ? "text" : s.type} inputMode={s.type === "number" ? "decimal" : undefined} value={value} onChange={(e) => onChange(s.type === "number" ? e.target.value.replace(/[^\d.]/g, "") : e.target.value)} />}
    </label>
  );
}

export function Chips({ label, all, on, onChange }: { label: string; all: readonly string[]; on: string[]; onChange: (v: string[]) => void }) {
  return <div role="group" aria-label={label} className="flex flex-wrap gap-2">{all.map((p) => <button key={p} type="button" aria-pressed={on.includes(p)} onClick={() => onChange(on.includes(p) ? on.filter((x) => x !== p) : all.filter((x) => x === p || on.includes(x)))} className={cn("min-h-11 rounded-full px-4 font-medium", on.includes(p) ? "bg-foreground text-background" : "bg-secondary")}>{p}</button>)}</div>;
}

/** The less-used details, folded. Each fold says what is already filled in, or what could go there. */
export function Folds({ f, set, skip = [], products, setProducts, extra }: { f: LeadForm; set: (k: Key, v: string) => void; skip?: Key[]; products: string[]; setProducts: (p: string[]) => void; extra?: ReactNode }) {
  return (
    <div className="space-y-2">
      {FOLDS.map((fold) => {
        const keys = fold.keys.filter((k) => !skip.includes(k)), filled = [...keys.filter((k) => f[k] && !(k === "priority" && f[k] === "Warm")).map((k) => shownValue(k, f[k])), ...(fold.products ? products : [])];
        return (
          <details key={fold.title} className="paper group rounded-3xl px-5">
            <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 py-3 [&::-webkit-details-marker]:hidden"><span className="min-w-0 flex-1"><span className="block text-lg font-semibold">{fold.title}</span><span className="block truncate text-muted-foreground">{filled.join(", ") || fold.hint}</span></span><ChevronDown className="h-5 w-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" /></summary>
            <div className="border-t border-border pb-2">
              {keys.map((k) => <DetailRow key={k} k={k} value={f[k]} onChange={(v) => set(k, v)} />)}
              {fold.products && <div className="py-3"><span className="mb-2 block text-muted-foreground">Products</span><Chips label="Products" all={PRODUCTS} on={products} onChange={setProducts} /></div>}
              {fold.title === "Anything else" && extra}
            </div>
          </details>);
      })}
    </div>
  );
}
