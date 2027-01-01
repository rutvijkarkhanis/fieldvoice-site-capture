import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/AppShell";
import { MediaTile } from "@/components/app/MediaTile";
import { useAuth } from "@/lib/auth";
import { addStarters, useMediaLinks, useSavedMessages, type Saved } from "@/lib/saved-messages";

export const Route = createFileRoute("/messages/")({
  head: () => ({ meta: [{ title: "Saved messages — Cunstruct CRM" }] }),
  component: () => <AppShell title="Saved messages"><Messages /></AppShell>,
});

const when = (m: Saved) => `After ${m.after_days} quiet day${m.after_days === 1 ? "" : "s"}${m.status ? `, ${m.status}` : ""}`;
function Messages() {
  const { data, isPending, error, refetch } = useSavedMessages(), { user } = useAuth(), qc = useQueryClient(), [busy, setBusy] = useState(false);
  if (isPending) return <p className="py-16 text-center text-muted-foreground">Loading…</p>;
  if (error) return <p role="alert" className="py-16 text-center text-lg">Couldn't load your messages. <button className="min-h-11 underline" onClick={() => refetch()}>Try again</button></p>;
  if (data === null) return <p className="py-16 text-center text-lg text-muted-foreground">Saved messages aren't switched on yet.</p>;
  const starters = async () => { if (!user) return; setBusy(true); try { await addStarters(user.id); await qc.invalidateQueries({ queryKey: ["saved-messages"] }); } catch (e: any) { toast.error(`Not added: ${e.message ?? "please try again"}`); } finally { setBusy(false); } };
  return (
    <div className="space-y-4">
      <p className="px-1 text-lg text-muted-foreground">The right one is picked by how long someone has been quiet. Nobody gets the same one offered twice.</p>
      {data!.map((m) => <Card key={m.id} m={m} />)}
      <Link to="/messages/$id/edit" params={{ id: "new" }} className="grid min-h-16 place-items-center rounded-full bg-primary text-xl font-semibold text-primary-foreground">New message</Link>
      {!data!.length && <button type="button" disabled={busy} onClick={starters} className="min-h-14 w-full rounded-full bg-secondary text-lg font-semibold">{busy ? "Adding…" : "Start with four ready ones"}</button>}
    </div>
  );
}
function Card({ m }: { m: Saved }) {
  const { data: links } = useMediaLinks(m.media);
  return (
    <Link to="/messages/$id/edit" params={{ id: m.id }} className="block rounded-3xl bg-card p-5">
      <span className="block text-primary">{when(m)}</span><span className="mt-0.5 block text-2xl font-semibold tracking-tight">{m.title}</span><span className="mt-1 line-clamp-3 whitespace-pre-wrap text-lg leading-snug text-muted-foreground">{m.body}</span>
      {m.media.length > 0 && <span className="mt-3 flex gap-2">{m.media.map((x) => <MediaTile key={x.path} {...x} url={links?.[x.path]} className="h-16 w-16 rounded-xl" />)}</span>}
    </Link>
  );
}
