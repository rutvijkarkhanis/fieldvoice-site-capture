import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Mic, Plus, Square, X } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/AppShell";
import { MediaTile } from "@/components/app/MediaTile";
import { useAuth } from "@/lib/auth";
import { QUIET_AFTER } from "@/lib/follow-up";
import { deleteMessage, fill, refuse, saveMessage, TYPES, useMediaLinks, useSavedMessages, type Media, type Saved } from "@/lib/saved-messages";
import { useSpeech } from "@/lib/use-speech";

export const Route = createFileRoute("/messages/$id/edit")({
  head: () => ({ meta: [{ title: "Message — Cunstruct CRM" }] }),
  component: () => <AppShell title="Message"><Page /></AppShell>,
});

function Page() {
  const { id } = Route.useParams(), { data, isPending, error } = useSavedMessages(), m = data?.find((x) => x.id === id);
  if (isPending) return <p className="py-16 text-center text-muted-foreground">Opening…</p>;
  if (error || !data || (id !== "new" && !m)) return <p role="alert" className="py-16 text-center text-lg">{error ? "Couldn't open this message." : !data ? "Saved messages aren't switched on yet." : "This message no longer exists."}</p>;
  return <Editor key={id} m={m} />;
}

const box = "w-full rounded-2xl border border-input bg-card px-4 text-lg";
function Editor({ m }: { m?: Saved }) {
  const { user } = useAuth(), qc = useQueryClient(), nav = useNavigate(), area = useRef<HTMLTextAreaElement>(null);
  const [title, setTitle] = useState(m?.title ?? ""), [body, setBody] = useState(m?.body ?? "Hi {name}, "), [days, setDays] = useState(String(m?.after_days ?? 3)), [status, setStatus] = useState(m?.status ?? "");
  const [kept, setKept] = useState<Media[]>(m?.media ?? []), [fresh, setFresh] = useState<File[]>([]), [busy, setBusy] = useState("");
  const { listening, error, start, stop } = useSpeech(body, setBody), { data: links } = useMediaLinks(m?.media ?? []);
  const shown = useMemo(() => fresh.map((f) => ({ f, url: URL.createObjectURL(f) })), [fresh]);
  useEffect(() => () => shown.forEach((x) => URL.revokeObjectURL(x.url)), [shown]);
  const insert = (word: string) => { const e = area.current, a = e?.selectionStart ?? body.length, b = e?.selectionEnd ?? a, w = (/\S$/.test(body.slice(0, a)) ? " " : "") + word; setBody(body.slice(0, a) + w + body.slice(b)); requestAnimationFrame(() => { e?.focus(); e?.setSelectionRange(a + w.length, a + w.length); }); };
  const add = (got: File[]) => { const bad = got.map(refuse).filter(Boolean); if (bad.length) toast.error(bad.join(". "), { duration: 8000 }); const good = got.filter((f) => !refuse(f)), room = 5 - kept.length - fresh.length; if (good.length > room) toast.error("Five files at most"); setFresh([...fresh, ...good.slice(0, Math.max(0, room))]); };
  const n = Number(days), valid = title.trim() && body.trim() && days !== "" && Number.isInteger(n) && n >= 0 && n <= 365;
  const done = async (f: () => Promise<void>, doing: string, said: string) => { stop(); setBusy(doing); try { await f(); await qc.invalidateQueries({ queryKey: ["saved-messages"] }); toast.success(said); nav({ to: "/messages" }); } catch (e: any) { toast.error(`${doing === "Saving…" ? "Not saved" : "Not deleted"}: ${e.message ?? "please try again"}`); setBusy(""); } };
  return (
    <div className="space-y-6">
      <label className="block"><span className="mb-1.5 block text-muted-foreground">Name, only for you</span><input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder="Showroom photos" className={`${box} h-14`} /></label>
      <div><label><span className="mb-1.5 block text-muted-foreground">Message</span><textarea ref={area} aria-label="Message" rows={5} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} className={`${box} field-sizing-content min-h-36 py-3 leading-snug`} /></label>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" onClick={() => (listening ? stop() : start())} aria-label={listening ? "Stop" : "Speak the message"} className="grid h-12 w-16 place-items-center rounded-full bg-primary text-primary-foreground">{listening ? <Square className="h-5 w-5 fill-current" /> : <Mic className="h-6 w-6" />}</button>
          <button type="button" onClick={() => insert("{name}")} className="min-h-12 rounded-full bg-secondary px-4 font-medium">Their name</button><button type="button" onClick={() => insert("{site}")} className="min-h-12 rounded-full bg-secondary px-4 font-medium">Their site</button>{([["company", "Company"], ["city", "City"], ["work", "What they build"]] as const).map(([t, x]) => <button key={t} type="button" onClick={() => insert(`{${t}}`)} className="min-h-12 rounded-full bg-secondary px-4 font-medium">{x}</button>)}
        </div>
        {error && <p role="alert" className="mt-2">{error}</p>}
      </div>
      <div><span className="mb-1.5 block text-muted-foreground">Photos, videos or a PDF</span>
        <div className="flex flex-wrap gap-2">
          {kept.map((x) => <Tile key={x.path} name={x.name} onRemove={() => setKept(kept.filter((y) => y !== x))}><MediaTile {...x} url={links?.[x.path]} className="h-24 w-24 rounded-2xl" /></Tile>)}
          {shown.map(({ f, url }) => <Tile key={url} name={f.name} onRemove={() => setFresh(fresh.filter((y) => y !== f))}><MediaTile type={f.type} name={f.name} url={url} className="h-24 w-24 rounded-2xl" /></Tile>)}
          {kept.length + fresh.length < 5 && <label aria-label="Add files" className="grid h-24 w-24 cursor-pointer place-items-center rounded-2xl border border-dashed border-input"><Plus className="h-7 w-7" /><input type="file" multiple accept={TYPES.join(",")} className="sr-only" onChange={(e) => { const got = Array.from(e.target.files ?? []); e.target.value = ""; add(got); }} /></label>}
        </div></div>
      <div className="grid grid-cols-2 gap-3">
        <label><span className="mb-1.5 block text-muted-foreground">Quiet for (days)</span><input type="number" inputMode="numeric" min={0} max={365} value={days} onChange={(e) => setDays(e.target.value)} className={`${box} h-14`} /></label>
        <label><span className="mb-1.5 block text-muted-foreground">Who it's for</span><select value={status} onChange={(e) => setStatus(e.target.value)} className={`${box} h-14`}><option value="">Anyone</option>{Object.keys(QUIET_AFTER).map((s) => <option key={s}>{s}</option>)}</select></label>
      </div>
      <section aria-label="How it reads"><h2 className="text-lg">How it reads</h2><p className="mt-2 whitespace-pre-wrap rounded-2xl rounded-br-md bg-[#dcf5e3] p-4 text-lg leading-snug text-[#10261a]">{fill(body, { status: "", contact_name: "Rahul Sharma", site_name: "Sharma Villa", company_name: "Sharma Designs", city: "Pune", project_kinds: ["Homes", "Offices"] }) || "…"}</p></section>
      {m && <button type="button" disabled={!!busy} onClick={() => confirm(`Delete "${m.title}"? Its files go too.`) && done(() => deleteMessage(m), "Deleting…", "Deleted")} className="min-h-12 text-destructive">Delete this message</button>}
      <div className="sticky bottom-0 bg-background pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-3"><button type="button" disabled={!!busy || !valid || !user} onClick={() => done(() => saveMessage({ id: m?.id, title, body, after_days: n, status: status || null, media: kept }, fresh, (m?.media ?? []).filter((x) => !kept.includes(x)), user!.id), "Saving…", "Saved")} className="h-16 w-full rounded-full bg-primary text-xl font-semibold text-primary-foreground disabled:bg-secondary disabled:text-muted-foreground">{busy || (title.trim() ? "Save" : "Give it a name")}</button></div>
    </div>
  );
}
function Tile({ name, onRemove, children }: { name: string; onRemove: () => void; children: React.ReactNode }) {
  return <span className="relative block h-24 w-24">{children}<button type="button" aria-label={`Remove ${name}`} onClick={onRemove} className="absolute right-0 top-0 grid h-11 w-11 place-items-start justify-items-end p-1.5"><span className="grid h-6 w-6 place-items-center rounded-full bg-background"><X className="h-4 w-4" /></span></button></span>;
}
