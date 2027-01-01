import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { AppShell } from "@/components/layout/AppShell";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/reminders")({
  head: () => ({ meta: [{ title: "Reminders — Cunstruct CRM" }] }),
  component: () => <AppShell title="Reminders"><Reminders /></AppShell>,
});

const db = supabase as any, box = "h-14 w-full rounded-2xl border border-input bg-card px-4 text-lg", big = "min-h-16 w-full rounded-full bg-primary text-xl font-semibold text-primary-foreground disabled:bg-secondary disabled:text-muted-foreground";
function Reminders() {
  const { user } = useAuth();
  const { data, isError, refetch } = useQuery({ queryKey: ["reminders"], retry: 1, queryFn: async () => { const { data, error } = await db.from("reminder_settings").select("morning_at, enabled, last_error").maybeSingle(); if (error) throw error; return { set: data as { morning_at: string; enabled: boolean; last_error: string | null } | null }; } });
  const [at, setAt] = useState("08:30"), [key, setKey] = useState(""), [busy, setBusy] = useState(false), on = !!data?.set?.enabled;
  useEffect(() => { if (data?.set) setAt(data.set.morning_at.slice(0, 5)); }, [data]);
  const call = async (fn: string, args: object | undefined, said: string) => { setBusy(true); const { data: ok, error } = await db.rpc(fn, args); if (error || ok === false) toast.error(error?.message ?? "No email key yet"); else { toast.success(said); setKey(""); } await refetch(); setBusy(false); };
  if (isError) return <p role="alert" className="py-10 text-lg">Couldn't load your reminders. <button type="button" className="min-h-11 underline" onClick={() => refetch()}>Try again</button></p>;
  if (!data) return <p className="py-10 text-center text-muted-foreground">Loading…</p>;
  return (
    <div className="space-y-6">
      <div><h2 className="text-3xl">{on ? "Reminders are on" : "Never miss a follow-up"}</h2><p className="mt-2 text-lg text-muted-foreground">An email to {user?.email} each morning with everyone to reach that day, and another about 20 minutes before any call with a set time. No email on days with nobody due.</p></div>
      {data.set?.last_error && <p role="alert" className="text-lg">The last reminder didn't go out: {data.set.last_error}</p>}
      <label className="block"><span className="mb-1.5 block text-muted-foreground">Morning list at</span><input type="time" value={at} onChange={(e) => setAt(e.target.value)} className={box} /></label>
      {!data.set && <div className="space-y-3">
        <ol className="list-decimal space-y-1 pl-6 text-lg"><li>Open <a href="https://resend.com/signup" target="_blank" rel="noreferrer" className="underline">resend.com</a> and sign up with {user?.email}. It's the service that sends the email.</li><li>Under API Keys, create a key and copy it.</li><li>Paste it here.</li></ol>
        <label className="block"><span className="mb-1.5 block text-muted-foreground">Resend key</span><input type="password" autoComplete="off" placeholder="re_…" value={key} onChange={(e) => setKey(e.target.value.trim())} className={box} /></label></div>}
      <button type="button" disabled={busy || !at || (!data.set && !key)} className={big} onClick={() => call("set_reminders", { turn_on: true, morning: at, ...(key ? { mail_key: key } : {}) }, "Reminders are on")}>{on ? "Save time" : "Turn on"}</button>
      {on && <div className="flex flex-wrap gap-x-6"><button type="button" disabled={busy} className="min-h-11 text-lg underline underline-offset-4" onClick={() => call("test_reminder", undefined, "Sent. Check your inbox, and spam the first time")}>Send me a test</button><button type="button" disabled={busy} className="min-h-11 text-lg underline underline-offset-4" onClick={() => call("set_reminders", { turn_on: false, morning: at }, "Reminders are off")}>Turn off</button></div>}
      {data.set && <details><summary className="min-h-11 cursor-pointer py-2 text-muted-foreground">Test never arrives? Change the key</summary><input type="password" aria-label="New Resend key" autoComplete="off" placeholder="re_…" value={key} onChange={(e) => setKey(e.target.value.trim())} className={box} /><p className="mt-2 text-muted-foreground">Then press the button above. The Resend account has to use {user?.email}.</p></details>}
    </div>
  );
}
