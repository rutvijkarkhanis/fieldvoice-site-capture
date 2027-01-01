/** Small things kept on the phone so an interruption (a call, a reload, no signal) never loses what was said. */
const read = <T,>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(k) ?? "null"); } catch { return null; } };
const write = (k: string, v: unknown) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };

export type Draft = { user: string; text: string; typed: Record<string, string>; picks: Record<string, boolean>; source?: string };
export const loadDraft = (user?: string) => { const d = read<Draft>("crm-draft"); return d && user && d.user === user ? d : null; };
export const saveDraft = (d: Draft | null) => write("crm-draft", d);

/** Words spoken on the Add page that turn out to belong to a lead that exists. */
export const handOver = (lead: string, text: string) => write("crm-handover", { lead, text });
export const takeHandover = (lead: string) => { const h = read<{ lead: string; text: string }>("crm-handover"); if (h?.lead !== lead) return null; write("crm-handover", null); return h.text; };

/** A WhatsApp message that was opened but not yet confirmed as sent. */
export type Opened = { user: string; lead: string; name: string; text: string; next: string };
export const openedMessage = (user?: string) => { const o = read<Opened>("crm-opened"); return o && user && o.user === user ? o : null; };
export const setOpened = (o: Opened | null) => write("crm-opened", o);
