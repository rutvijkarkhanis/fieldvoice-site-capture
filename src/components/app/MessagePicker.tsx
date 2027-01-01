import { Link } from "@tanstack/react-router";
import { Paperclip } from "lucide-react";
import { describe, type Saved } from "@/lib/saved-messages";

/** Which saved message this is, with its files. Nothing is shown until there are saved messages. */
export function MessagePicker({ all, saved, had, onPick }: { all: Saved[]; saved?: Saved; had: string[]; onPick: (id: string) => void }) {
  if (!all.length) return null;
  return (
    <div className="mt-2 flex items-center gap-3">
      <select aria-label="Saved message" value={saved?.id ?? ""} onChange={(e) => onPick(e.target.value)} className="min-h-11 min-w-0 flex-1 truncate bg-transparent font-semibold">
        <option value="">Usual message</option>{all.map((m) => <option key={m.id} value={m.id}>{m.title}{had.includes(m.id) ? " (sent before)" : ""}</option>)}
      </select>
      {!!saved?.media.length && <Link to="/messages/$id/edit" params={{ id: saved.id }} className="flex min-h-11 shrink-0 items-center gap-1.5 text-muted-foreground"><Paperclip className="h-4 w-4" />{describe(saved.media)}</Link>}
    </div>
  );
}
