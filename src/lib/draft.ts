/** Small things kept on the phone so an interruption (a call, a reload, no signal) never loses what was said. */
const read = <T,>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(k) ?? "null"); } catch { return null; } };
const write = (k: string, v: unknown) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };

export type Draft = { user: string; text: string; typed: Record<string, string>; picks: Record<string, boolean>; source?: string; card?: Record<string, string> };
export const loadDraft = (user?: string) => { const d = read<Draft>("crm-draft"); return d && user && d.user === user ? d : null; };
export const saveDraft = (d: Draft | null) => write("crm-draft", d);

/** Where cards are being collected today, so it is typed once per event. */
export const metToday = () => { const m = read<{ at: string; day: string }>("crm-met-at"); return m && m.day === new Date().toDateString() ? m.at : ""; };
export const setMetToday = (at: string) => write("crm-met-at", at ? { at, day: new Date().toDateString() } : null);

/** A message or call that was started but whose outcome is not known yet. */
export type Opened = { user: string; lead: string; name: string; kind: "message" | "call"; text: string; next: string; saved?: { id: string; media: { path: string; type: string; name: string }[] } };
export const openedContact = (user?: string) => { const o = read<Opened>("crm-opened"); return o && user && o.user === user ? o : null; };
export const setOpened = (o: Opened | null) => { write("crm-opened", o); window.dispatchEvent(new Event("crm-opened")); };
