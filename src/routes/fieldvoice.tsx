import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/AppShell";
import { useAuth } from "@/lib/auth";
import { copyOld, readOld, useCopied, type Old } from "@/lib/fieldvoice";
import { callName } from "@/lib/today";

export const Route = createFileRoute("/fieldvoice")({
  head: () => ({ meta: [{ title: "Copy from FieldVoice — Cunstruct CRM" }] }),
  component: () => <AppShell title="Copy from FieldVoice"><Copy /></AppShell>,
});

const box = "h-14 w-full rounded-2xl border border-input bg-card px-4 text-lg", big = "min-h-16 w-full rounded-full bg-primary text-xl font-semibold text-primary-foreground disabled:bg-secondary disabled:text-muted-foreground";
function Copy() {
  const { user } = useAuth(), { data: copied } = useCopied(), qc = useQueryClient(), nav = useNavigate();
  const [email, setEmail] = useState(user?.email ?? ""), [password, setPassword] = useState(""), [found, setFound] = useState<Old | null>(null), [doing, setDoing] = useState(""), [problem, setProblem] = useState("");
  const look = async (e: FormEvent) => {
    e.preventDefault(); setProblem(""); setDoing("Looking…");
    try { setFound(await readOld(email.trim(), password)); setPassword(""); }
    catch (x: any) { setProblem(/didn't accept/.test(x?.message) ? x.message : "FieldVoice's database isn't answering. It goes to sleep when it isn't used. Open the FieldVoice project in Lovable to wake it, wait a few minutes, then try again."); }
    setDoing("");
  };
  const copy = async () => {
    if (!found || !user) return; setProblem("");
    try {
      const { photosMissed } = await copyOld(found, user.id, setDoing); await qc.invalidateQueries();
      if (photosMissed) { setProblem(`Everything is copied except ${photosMissed} photo${photosMissed > 1 ? "s" : ""}. Copy again to try ${photosMissed > 1 ? "them" : "it"} once more.`); setDoing(""); return; }
      toast.success(`${found.leads.length} leads copied`); nav({ to: "/leads" });
    } catch (x: any) { setProblem(`It stopped part way: ${x?.message ?? "no connection"}. Copy again; it carries on and adds nothing twice.`); setDoing(""); }
  };
  const fresh = found && copied ? found.leads.filter((l) => !copied.has(l.id)).length : 0;
  return (
    <div className="space-y-5">
      {!found ? (
        <form onSubmit={look} className="space-y-4">
          <p className="text-lg text-muted-foreground">Sign in with your old FieldVoice email and password. It is only read; nothing there is changed. The password isn't kept.</p>
          <label className="block"><span className="mb-1.5 block text-muted-foreground">FieldVoice email</span><input type="email" required autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} className={box} /></label>
          <label className="block"><span className="mb-1.5 block text-muted-foreground">FieldVoice password</span><input type="password" required autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} className={box} /></label>
          {problem && <p role="alert" className="text-lg">{problem}</p>}
          <button disabled={!!doing} className={big}>{doing || "Show my old leads"}</button>
        </form>
      ) : !found.leads.length ? <p className="py-10 text-center text-lg">This FieldVoice account has no leads. Try the other email if you had two. <button type="button" className="min-h-11 underline" onClick={() => setFound(null)}>Go back</button></p> : (
        <>
          <h2 className="text-3xl">{found.leads.length} {found.leads.length === 1 ? "lead" : "leads"} found</h2>
          <p className="text-lg text-muted-foreground">With {found.activities.length} notes, {found.followups.length} follow-up dates and {found.photos.length} photos. They get their own FieldVoice list and stay out of your day until you set a new date.{fresh < found.leads.length ? ` ${found.leads.length - fresh} are already here and won't be changed.` : ""}</p>
          <ul aria-label="Old leads" className="max-h-[38svh] divide-y divide-border overflow-y-auto rounded-3xl bg-card px-5">{found.leads.map((l) => <li key={l.id} className="py-3"><span className="block text-lg font-semibold">{callName(l as any)}</span><span className="block text-muted-foreground">{[callName(l as any) !== l.site_name && l.site_name, l.contact_phone, l.status].filter(Boolean).join(", ")}</span></li>)}</ul>
          {problem && <p role="alert" className="text-lg">{problem}</p>}
          <button type="button" disabled={!!doing || !copied} onClick={copy} className={big}>{doing || "Copy them here"}</button>
          {doing && <p className="text-center text-muted-foreground">Keep this page open.</p>}
        </>)}
    </div>
  );
}
