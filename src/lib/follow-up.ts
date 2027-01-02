import { isoDay } from "./voice-parse";

/** Days without contact after which a lead with no follow-up date is shown as going quiet. Finished leads never are. */
export const QUIET_AFTER: Record<string, number> = { New: 2, Qualified: 4, "Quotation Sent": 3, Negotiation: 2, "Follow-Up": 5 };
export const addDays = (n: number, now = new Date()) => isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n));

export const quietDays = (lead: { status: string; created_at: string }, last: string | undefined, now = new Date()): number | null => {
  const after = QUIET_AFTER[lead.status]; if (!after) return null;
  const days = Math.floor((now.getTime() - new Date(last ?? lead.created_at).getTime()) / 86_400_000);
  return days >= after ? days : null;
};

export const first = (n?: string | null) => { const w = (n ?? "").replace(/^(?:mr|mrs|ms|dr|mister|shri|smt|sh)\.?\s+/i, "").trim().split(/\s+/)[0]; return w || null; };
/** A short message that fits where the lead is now. Always shown for editing before it is sent. */
export function followUpMessage(l: { status: string; site_name?: string | null; contact_name?: string | null; architect_name?: string | null; met_at?: string | null }): string {
  const name = first(l.contact_name ?? l.architect_name), person = [l.contact_name, l.architect_name].filter(Boolean);
  const site = l.site_name && !person.includes(l.site_name) && l.site_name !== "Untitled" ? l.site_name : null, hi = name ? `Hi ${name},` : "Hi,", at = site ? ` for ${site}` : "";
  const body = l.status === "Quotation Sent" ? `did you get a chance to look at the quotation${at}? Happy to go through it or adjust anything.`
    : l.status === "Negotiation" ? `checking in on the order${at}. Is there anything left to settle from our side?`
    : l.status === "New" && l.met_at ? `this is Rutvij from Cunstruct. We have your card from ${l.met_at}. Would a free BOQ be useful for something you are working on? Send me the drawings or requirement and we'll prepare it.`
    : l.status === "New" ? `this is Rutvij from Cunstruct. Would a free BOQ${at} be useful? Send me your drawings or requirement and we'll prepare it.`
    : `Rutvij from Cunstruct here. How is the work going${site ? ` at ${site}` : ""}? Let me know if you need any material or rates.`;
  return `${hi} ${body}`;
}

export function boqOffer(l: { site_name?: string | null; contact_name?: string | null; architect_name?: string | null; site_address?: string | null; exact_requirement?: string | null }, products: string[]): string {
  const name = first(l.contact_name ?? l.architect_name), site = l.site_name && l.site_name !== "Untitled" && l.site_name !== l.contact_name && l.site_name !== l.architect_name ? l.site_name : null;
  return [
    name ? `Hi ${name},` : "Hi,", "", site ? `It was good to see *${site}*${l.site_address ? ` at ${l.site_address}` : ""}.` : "It was good to speak with you.", "As discussed, I can prepare a *free Bill of Quantities (BOQ)* for your project, with no commitment.",
    ...(products.length ? ["", "*Materials you asked about:*", ...products.map((p) => `• ${p}`)] : []), ...(l.exact_requirement ? ["", "*Your requirement:*", l.exact_requirement] : []), "", "Shall I go ahead with the BOQ?", "", "Rutvij, Cunstruct",
  ].join("\n");
}
