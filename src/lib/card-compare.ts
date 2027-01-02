import type { Card } from "./card-parse";
import { phones } from "./card-parse";

/* The card of somebody already here, set beside what was noted earlier (often by voice, so names and numbers can be a little off).
   It only proposes: what is missing and what differs. Nothing that was noted is changed without being shown first. */
export type Known = { id?: string; site_name?: string | null; contact_name?: string | null; architect_name?: string | null; contact_phone?: string | null; alternate_phone?: string | null; company_name?: string | null; email?: string | null } & Record<string, unknown>;
export type CardKey = "contact_name" | "person_role" | "company_name" | "firm_type" | "contact_phone" | "alternate_phone" | "email" | "city" | "site_address" | "met_at" | "notes";
/** `now`: what is noted today, empty if nothing. `use`: whether the card's value is the likelier one. */
export type CardRow = { key: CardKey; now: string; value: string; use: boolean };

const plain = (s: unknown) => String(s ?? "").toLowerCase().replace(/^\s*(?:ar|er|id|dr|mr|mrs|ms|shri|smt)\.?\s+/, "").replace(/[^a-z0-9]+/g, " ").trim();
const firm = (s: unknown) => plain(s).replace(/\b(?:pvt|private|ltd|limited|llp|india|the|and|inc)\b/g, "").replace(/ /g, "");
const ten = (s: unknown) => String(s ?? "").replace(/\D/g, "").slice(-10), isPhone = (s: string) => s.length === 10;
const apart = (a: string, b: string) => { let row = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + Number(a[i - 1] !== b[j - 1])); row = next; } return row[b.length]; };
/** 1 is the same, 0 nothing alike. */
export const alike = (a: string, b: string) => (a && b ? 1 - apart(a, b) / Math.max(a.length, b.length) : 0);
const words = (s: unknown) => plain(s).split(" ").filter((w) => w.length > 1);
/** How much of the shorter name is in the longer one, allowing for the spelling of a name that was only heard: Mira and Meera. */
export const sameName = (a: unknown, b: unknown) => { const [x, y] = [words(a), words(b)].sort((p, q) => p.length - q.length); return x.length ? x.filter((w) => y.some((v) => alike(w, v) >= 0.6 && w[0] === v[0])).length / x.length : 0; };
const sameFirm = (a: unknown, b: unknown) => { const x = firm(a), y = firm(b); return x.length > 2 && y.length > 2 && (x.includes(y) || y.includes(x) || alike(x, y) >= 0.75); };

/** Who on the list this card could belong to, likeliest first. */
export function whose<T extends Known>(people: T[], card: { contact_name?: string; company_name?: string; contact_phone?: string; alternate_phone?: string; email?: string }, most = 4): T[] {
  const nums = [card.contact_phone, card.alternate_phone].map(ten).filter(isPhone), mail = card.email?.toLowerCase();
  return people.map((p) => {
    const number = [p.contact_phone, p.alternate_phone].map(ten).some((n) => isPhone(n) && nums.includes(n)) || (!!mail && p.email?.toLowerCase() === mail), who = p.contact_name || p.architect_name, theirs = p.company_name || (p.site_name !== who ? p.site_name : "");
    const name = sameName(who, card.contact_name), full = Math.min(words(who).length, words(card.contact_name).length) > 1, f = sameFirm(theirs, card.company_name), clash = !!p.company_name && !!card.company_name && !f;
    return { p, score: number ? 10 + name : name === 1 && (full || !clash) ? 4 + Number(full) + Number(f) * 3 : f && (!who || !card.contact_name || name >= 0.5) ? 3 + name : 0 };
  }).filter((x) => x.score).sort((a, b) => b.score - a.score).slice(0, most).map((x) => x.p);
}

/** The card names someone who doesn't look like this person. */
export const someoneElse = (p: Known, card: Card) => { const who = p.contact_name || p.architect_name; return !!who && !!card.contact_name && sameName(who, card.contact_name) < 0.5 && !(isPhone(ten(card.contact_phone)) && [p.contact_phone, p.alternate_phone].map(ten).includes(ten(card.contact_phone))); };

export function compareCard(p: Known, card: Card, met = "", faint = false): CardRow[] {
  const rows: CardRow[] = [], stranger = someoneElse(p, card), has = (k: string) => String(p[k] ?? "").trim();
  const row = (key: CardKey, now: string, value: string | undefined, use = true) => { if (value?.trim()) rows.push({ key, now, value: value.trim(), use: use && !stranger }); };
  const who = has("contact_name") || has("architect_name"); if (!who || plain(who) !== plain(card.contact_name)) row("contact_name", who, card.contact_name);
  // a kind of role or firm is our own reading of the card, so what was said stays unless it's ticked
  if (has("person_role") !== card.person_role && !(has("person_role") && card.person_role === "Other")) row("person_role", has("person_role"), card.person_role, !has("person_role"));
  const co = has("company_name"); if (!co || firm(co) !== firm(card.company_name)) row("company_name", co, card.company_name, !co || sameFirm(co, card.company_name));
  if (has("firm_type") !== card.firm_type) row("firm_type", has("firm_type"), card.firm_type, !has("firm_type"));
  // numbers: one or two digits apart is a slip; otherwise it's another number of theirs
  const main = has("contact_phone"), other = has("alternate_phone"), fresh = [card.contact_phone, card.alternate_phone].filter((n): n is string => !!n && ten(n) !== ten(main) && ten(n) !== ten(other));
  const slip = main ? fresh.find((n) => !isPhone(ten(main)) || (apart(ten(n), ten(main)) <= 3)) : fresh[0]; if (slip) row("contact_phone", main, slip, !main || !faint);
  const second = fresh.filter((n) => n !== slip)[0]; if (second) row("alternate_phone", other, second, !other);
  const mail = has("email"); if (mail.toLowerCase() !== card.email?.toLowerCase()) row("email", mail, card.email, !mail || !faint);
  if (plain(has("city")) !== plain(card.city)) row("city", has("city"), card.city, !has("city"));
  if (plain(has("site_address")) !== plain(card.site_address)) row("site_address", has("site_address"), card.site_address, !has("site_address"));
  if (!has("met_at")) row("met_at", "", met);
  const notes = has("notes"); row("notes", "", card.notes?.split("\n").filter((l) => l.trim() && !notes.toLowerCase().includes(l.trim().toLowerCase())).join("\n"));
  return rows;
}

/** What to write for the rows that were kept, and a line for the timeline that says what changed and what it was before. */
export function applyCard(p: Known, rows: { key: CardKey; now: string; value: string }[], label: (k: CardKey) => string): { patch: Record<string, string>; said: string } {
  const patch: Record<string, string> = {}, added: string[] = [], fixed: string[] = [];
  for (const { key, now, value } of rows) {
    const v = value.trim(); if (!v) continue;
    if (key === "notes") patch.notes = [String(p.notes ?? "").trim(), v].filter(Boolean).join("\n"); else patch[key] = (key === "contact_phone" || key === "alternate_phone") ? phones(v)[0] ?? v : v;
    if (now) fixed.push(`${label(key)}: ${patch[key]} (was ${now})`); else added.push(label(key).toLowerCase());
    if (now && (key === "contact_name" || key === "company_name") && p.site_name === now) patch.site_name = v; // the heading was only a copy of it
    if (now && key === "contact_name" && p.architect_name === now) patch.architect_name = v;
  }
  return { patch, said: [added.length ? `Added ${added.join(", ")}` : "", ...fixed].filter(Boolean).join("\n") };
}
