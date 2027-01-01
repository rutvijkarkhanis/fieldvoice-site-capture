import { cn } from "@/lib/utils";

/** New leads and the ones copied from FieldVoice, never in one list. */
export function Sides({ value, onChange, counts }: { value: "new" | "old"; onChange: (v: "new" | "old") => void; counts?: { new: number; old: number } }) {
  return (
    <div role="group" aria-label="Which leads" className="grid grid-cols-2 rounded-full bg-card p-1">
      {([["new", "New leads"], ["old", "FieldVoice"]] as const).map(([v, label]) => <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)} className={cn("min-h-11 rounded-full px-3 font-semibold", value === v ? "bg-foreground text-background" : "text-muted-foreground")}>{label}{counts ? ` ${counts[v]}` : ""}</button>)}
    </div>
  );
}
