import { supabase } from "@/integrations/supabase/client";

const db = supabase as any, FUNCTION = `${import.meta.env.VITE_SUPABASE_URL ?? "https://dkgjsobfljqoggalivzt.supabase.co"}/functions/v1/crm-push`;
export type Mine = { enabled: boolean; morning_at: string; last_error: string | null; email: boolean; devices: { endpoint: string; label: string; last_error: string | null }[] };
export const myReminders = async (): Promise<Mine> => { const { data, error } = await db.rpc("my_reminders"); if (error) throw error; return data; };

const ua = () => navigator.userAgent, apple = () => /iPhone|iPad|iPod/.test(ua()) || (/Mac/.test(ua()) && navigator.maxTouchPoints > 1);
export const onHomeScreen = () => matchMedia("(display-mode: standalone)").matches || (navigator as any).standalone === true;
export const canNotify = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
/** On an iPhone notifications exist only once the site is on the Home Screen. */
export const needsHomeScreen = () => apple() && !onHomeScreen();
const label = () => (/iPad/.test(ua()) ? "iPad" : apple() ? "iPhone" : /Android/.test(ua()) ? "Android phone" : /Mac/.test(ua()) ? "Mac" : "Computer");

const worker = async () => { await navigator.serviceWorker.register("/sw.js"); return navigator.serviceWorker.ready; };
export async function thisDevice(): Promise<string | null> { if (!canNotify()) return null; const r = await navigator.serviceWorker.getRegistration(); return (await r?.pushManager.getSubscription())?.endpoint ?? null; }

/** Call straight from a tap: the phone only asks then. */
export async function notifyHere(morning: string) {
  const answer = await Notification.requestPermission();
  if (answer !== "granted") throw new Error("Notifications are blocked. Allow them for Cunstruct in the phone's Settings, under Notifications.");
  const r = await fetch(FUNCTION), { key } = r.ok ? await r.json() : { key: null };
  if (!key) throw new Error("The notification service didn't answer. Try again in a minute.");
  const w = await worker(), wanted = Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  let s = await w.pushManager.getSubscription();
  const had = s?.options.applicationServerKey && new Uint8Array(s.options.applicationServerKey);
  if (s && had && had.join() !== wanted.join()) { await s.unsubscribe(); s = null; }
  s ??= await w.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: wanted });
  const k = s.toJSON().keys!, { error } = await db.rpc("add_device", { endpoint: s.endpoint, p256dh: k.p256dh, auth: k.auth, label: label(), morning });
  if (error) throw error;
}

/** Phones sometimes renew their address by themselves. If this one is signed up no more but may still notify, sign it up again. */
export async function keepDevice(mine: Mine) {
  if (!mine.enabled || !canNotify() || Notification.permission !== "granted") return false;
  const here = await thisDevice(); if (here && mine.devices.some((d) => d.endpoint === here)) return false;
  if (!here && !onHomeScreen()) return false;
  await notifyHere(mine.morning_at); return true;
}
