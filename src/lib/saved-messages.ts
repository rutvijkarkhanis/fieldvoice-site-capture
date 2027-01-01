import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { first, followUpMessage, QUIET_AFTER } from "./follow-up";
import { compressImage } from "./image-utils";

export type Media = { path: string; type: string; name: string };
export type Saved = { id: string; title: string; body: string; after_days: number; status: string | null; media: Media[]; created_at: string };
type Person = { status: string; site_name?: string | null; contact_name?: string | null; architect_name?: string | null; company_name?: string | null; city?: string | null; project_kinds?: string[] | null };

// The generated types don't know these tables yet.
const db = supabase as unknown as { from: (t: "follow_up_messages" | "follow_up_sends") => any };
const files = () => supabase.storage.from("follow-up-media");
/** The tables are not in the database yet: everything else keeps working with the built-in messages. */
const missing = (e: any) => e?.code === "PGRST205" || e?.code === "42P01";

/** `null`: not switched on yet. */
export const useSavedMessages = () => useQuery({
  queryKey: ["saved-messages"], staleTime: 60_000, retry: 1, retryDelay: 400,
  queryFn: async (): Promise<Saved[] | null> => { const { data, error } = await db.from("follow_up_messages").select("*").order("after_days").order("created_at"); if (missing(error)) return null; if (error) throw error; return data; },
});
const useSent = (lead: string, on: boolean) => useQuery({
  queryKey: ["sent-messages", lead], enabled: on, retry: 1, retryDelay: 400,
  queryFn: async (): Promise<string[]> => { const { data, error } = await db.from("follow_up_sends").select("message_id").eq("lead_id", lead); if (error) throw error; return data.map((x: any) => x.message_id); },
});

/** Puts in what is known about the person: {name}, {site}, {company}, {city} and {work}. Where one isn't known, the words around it close up. */
export function fill(body: string, l: Person): string {
  const name = first(l.contact_name ?? l.architect_name), people = [l.contact_name, l.architect_name].filter(Boolean);
  const site = l.site_name && !people.includes(l.site_name) && l.site_name !== l.company_name && l.site_name !== "Untitled" ? l.site_name : null;
  const work = l.project_kinds?.length ? l.project_kinds.join(", ").toLowerCase().replace(/, ([^,]*)$/, " and $1") : null;
  const put = (t: string, tag: string, v: string | null | undefined) => t.replace(new RegExp(v ? `\\{${tag}\\}` : `[ \\t]*(?:\\b(?:at|for|of|on|in|from|like|with)[ \\t]+)?(?:\\byour[ \\t]+)?\\{${tag}\\}`, "gi"), () => v ?? "");
  return put(put(put(put(body.replace(name ? /\{name\}/gi : /[ \t]*\{name\}/gi, () => name ?? ""), "site", site), "company", l.company_name), "city", l.city), "work", work).trim();
}

/** The message for this long a silence that this person hasn't had: one written for their deal stage first, then the longest wait that has passed. */
export function pick(all: Saved[], status: string, days: number, sent: string[]): Saved | undefined {
  return all.filter((m) => m.after_days <= days && (!m.status || m.status === status) && !sent.includes(m.id))
    .sort((a, b) => Number(!!b.status) - Number(!!a.status) || b.after_days - a.after_days)[0];
}
/** Days until the next saved message in the row; the usual gap when there is none. */
export function gapAfter(all: Saved[], status: string, sent: string[], now?: Saved): number {
  const next = all.filter((m) => m.id !== now?.id && !sent.includes(m.id) && (!m.status || m.status === status) && m.after_days > (now?.after_days ?? 0)).sort((a, b) => a.after_days - b.after_days)[0];
  return now && next ? next.after_days : QUIET_AFTER[status] ?? 7;
}

/** What to offer this person. `ready` is false until it is known, so a message never changes under the thumb. */
export function useMessageFor(l: Person & { id: string }, days: number) {
  const { data: all, isPending, isError } = useSavedMessages(), some = !!all?.length, sent = useSent(l.id, some);
  const ready = isError || (!isPending && (!some || !sent.isPending)), had = sent.data ?? [];
  return { ready, all: all ?? [], had, best: some && sent.data ? pick(all!, l.status, days, had) : undefined, usual: followUpMessage(l) };
}

export async function recordSent(message: string, lead: string, user: string) {
  const { error } = await db.from("follow_up_sends").upsert({ message_id: message, lead_id: lead, owner_id: user, sent_at: new Date().toISOString() }, { onConflict: "message_id,lead_id" });
  // A message deleted after it was opened has nothing left to record against.
  if (error && error.code !== "23503" && error.code !== "42501") throw error;
}

export const TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "video/mp4", "video/quicktime", "application/pdf"], MAX = 50 * 1024 * 1024;
/** Says what is wrong with a chosen file, or nothing. */
export const refuse = (f: File) => (!TYPES.includes(f.type) ? `${f.name}: use a photo, an MP4 or iPhone video, or a PDF` : f.size > MAX ? `${f.name} is over 50 MB. Trim it first` : null);

export async function saveMessage(m: Omit<Saved, "id" | "created_at"> & { id?: string }, fresh: File[], dropped: Media[], user: string) {
  const added: Media[] = [];
  try {
    for (const file of fresh) {
      const f = await compressImage(file).catch(() => file), path = `${user}/${crypto.randomUUID()}.${f.name.split(".").pop()?.toLowerCase() ?? "bin"}`;
      const { error } = await files().upload(path, f, { contentType: f.type }); if (error) throw error;
      added.push({ path, type: f.type, name: f.name });
    }
    const row = { owner_id: user, title: m.title.trim(), body: m.body.trim(), after_days: m.after_days, status: m.status, media: [...m.media, ...added], updated_at: new Date().toISOString() };
    const { data, error } = await (m.id ? db.from("follow_up_messages").update(row).eq("id", m.id) : db.from("follow_up_messages").insert(row)).select("id");
    if (error) throw error; if (!data?.length) throw new Error("This message no longer exists.");
  } catch (e) { if (added.length) await files().remove(added.map((x) => x.path)).catch(() => {}); throw e; }
  if (dropped.length) await files().remove(dropped.map((x) => x.path)).catch(() => {}); // only after the message no longer points at them
}
export async function deleteMessage(m: Saved) {
  const { error } = await db.from("follow_up_messages").delete().eq("id", m.id); if (error) throw error;
  if (m.media.length) await files().remove(m.media.map((x) => x.path)).catch(() => {});
}
export async function addStarters(user: string) {
  const { error } = await db.from("follow_up_messages").insert(STARTERS.map((s) => ({ ...s, owner_id: user }))); if (error) throw error;
}
const STARTERS = [
  { title: "After we meet", after_days: 2, status: "New", body: "Hi {name}, good to meet you. Send me the drawings or the material list for {site} and I'll prepare a free BOQ." },
  { title: "Quotation check", after_days: 3, status: "Quotation Sent", body: "Hi {name}, did you get a chance to look at the quotation for {site}? Happy to go through it or adjust anything." },
  { title: "How is the site going?", after_days: 7, status: null, body: "Hi {name}, how is the work going at {site}? Tell me what you need next and I'll send rates." },
  { title: "Staying in touch", after_days: 21, status: null, body: "Hi {name}, it's been a while. Is anything coming up at {site} that we can help with?" },
];

/** Short-lived links to show the files; they are private. */
export const useMediaLinks = (media: Media[]) => useQuery({
  queryKey: ["media-links", ...media.map((m) => m.path)], enabled: media.length > 0, staleTime: 30 * 60_000,
  queryFn: async () => { const { data, error } = await files().createSignedUrls(media.map((m) => m.path), 3600); if (error) throw error; return Object.fromEntries(data.map((d) => [d.path, d.signedUrl])) as Record<string, string>; },
});
/** The files themselves, fetched ahead: the share sheet opens only straight after a tap. */
export const useMediaFiles = (media: Media[]) => useQuery({
  queryKey: ["media-files", ...media.map((m) => m.path)], enabled: media.length > 0, staleTime: Infinity, retry: 1,
  queryFn: () => Promise.all(media.map(async (m) => { const { data, error } = await files().download(m.path); if (error) throw error; return new File([data], m.name, { type: m.type }); })),
});
export const describe = (m: Media[]) => { const p = m.filter((x) => x.type.startsWith("image/")).length, v = m.filter((x) => x.type.startsWith("video/")).length, d = m.length - p - v, n = (c: number, w: string) => c && `${c} ${w}${c > 1 ? "s" : ""}`; return [n(p, "photo"), n(v, "video"), n(d, "PDF")].filter(Boolean).join(", "); };
