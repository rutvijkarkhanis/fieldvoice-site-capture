import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/AppShell";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import { canNotify, myReminders, needsHomeScreen, notifyHere, thisDevice } from "@/lib/push";

export const Route = createFileRoute("/reminders")({
  head: () => ({ meta: [{ title: "Reminders — Cunstruct CRM" }] }),
  component: () => <AppShell title="Reminders"><Reminders /></AppShell>,
});

const db = supabase as any, box = "h-14 w-full rounded-2xl border border-input bg-card px-4 text-lg", big = "min-h-14 w-full rounded-full bg-primary text-lg font-semibold text-primary-foreground disabled:bg-secondary disabled:text-muted-foreground", small = "min-h-11 underline underline-offset-4";
function Reminders() {
  const { user } = useAuth(), qc = useQueryClient();
  const { data, isError, refetch } = useQuery({ queryKey: ["reminders"], retry: 1, queryFn: async () => ({ mine: await myReminders(), here: await thisDevice() }) });
  const [at, setAt] = useState("08:30"), [key, setKey] = useState(""), [busy, setBusy] = useState(false), m = data?.mine;
  useEffect(() => { if (m) setAt(m.morning_at); }, [m]);
  const run = async (f: () => Promise<unknown>, said: string) => { setBusy(true); try { await f(); toast.success(said); setKey(""); } catch (e: any) { toast.error(e.message ?? "That didn't work. Try again."); } await refetch(); qc.invalidateQueries({ queryKey: ["reminders-on"] }); setBusy(false); };
  const call = async (fn: string, args?: object) => { const { data: ok, error } = await db.rpc(fn, args); if (error) throw error; if (ok === false) throw new Error("Nowhere to send it yet"); };
  if (isError) return <p role="alert" className="py-10 text-lg">Couldn't load your reminders. <button type="button" className={small} onClick={() => refetch()}>Try again</button></p>;
  if (!data || !m) return <p className="py-10 text-center text-muted-foreground">Loading…</p>;
  const mine = m.devices.find((d) => d.endpoint === data.here), on = m.enabled && (m.devices.length > 0 || m.email), where = [...new Set(m.devices.map((d) => d.label)), ...(m.email ? ["email"] : [])].join(", "), wrong = m.last_error ?? m.devices.find((d) => d.last_error)?.last_error;
  return (
    <div className="space-y-6">
      <div><h2 className="text-3xl">{on ? "Reminders are on" : "Never miss a follow-up"}</h2><p className="mt-2 text-muted-foreground">{on ? `They go to: ${where}. ` : ""}Each morning, who to reach that day. Then a nudge about 20 minutes before any call with a set time. Nothing on days with nobody due.</p></div>
      {wrong && <p role="alert">The last reminder didn't go out: {wrong}</p>}
      <label className="block"><span className="mb-1.5 block text-muted-foreground">Morning list at</span><input type="time" value={at} onChange={(e) => setAt(e.target.value)} onBlur={() => on && at && at !== m.morning_at && run(() => call("set_reminders", { turn_on: true, morning: at }), "Time changed")} className={box} /></label>

      {!mine || !m.enabled ? (needsHomeScreen() ? (
        <section aria-label="On your iPhone" className="rounded-3xl bg-card p-5"><h3 className="text-xl">Get them on this iPhone, free</h3>
          <ol className="mt-3 list-decimal space-y-2 pl-5"><li>In Safari, tap the Share button. It may be behind the three dots.</li><li>Choose “Add to Home Screen”, then Add.</li><li>Open Cunstruct from its new icon and sign in once.</li><li>Tap “Turn on” on the home page, then allow notifications.</li></ol></section>
      ) : canNotify() ? <button type="button" disabled={busy || !at} className={big} onClick={() => run(() => notifyHere(at), "Reminders are on")}>{busy ? "One moment…" : "Turn on notifications here"}</button>
        : <p className="text-muted-foreground">This browser can't show notifications. Use your phone, or the email below.</p>) : null}

      {on && <div className="flex flex-wrap gap-x-6"><button type="button" disabled={busy} className={small} onClick={() => run(() => call("test_reminder"), "On its way")}>Send me a test</button><button type="button" disabled={busy} className={small} onClick={() => run(() => call("set_reminders", { turn_on: false, morning: at }), "Reminders are off")}>Turn off</button></div>}

      <details><summary className="min-h-11 cursor-pointer py-2 text-muted-foreground">{m.email ? "Email is on too. Change its key" : "By email as well"}</summary>
        <p className="text-muted-foreground">Emails go to {user?.email} through resend.com. Sign up there with that address, make a key under API Keys, and paste it here. Its free plan allows 100 emails a day.</p>
        <label className="mt-3 block"><span className="mb-1.5 block text-muted-foreground">Resend key</span><input type="password" autoComplete="off" placeholder="re_…" value={key} onChange={(e) => setKey(e.target.value.trim())} className={box} /></label>
        <button type="button" disabled={busy || !key} className={`${small} mt-2 disabled:text-muted-foreground`} onClick={() => run(() => call("set_reminders", { turn_on: true, morning: at, mail_key: key }), "Email is on")}>Use this key</button></details>
    </div>
  );
}
