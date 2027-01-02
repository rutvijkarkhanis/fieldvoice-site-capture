import { NAMES } from "./names";

/** One line of text as the reader saw it. Places are in pixels of the photo. */
export type Line = { text: string; x0: number; y0: number; x1: number; y1: number; sure: number; side?: number };
export type Card = Partial<Record<"contact_name" | "person_role" | "company_name" | "firm_type" | "contact_phone" | "alternate_phone" | "email" | "city" | "site_address" | "notes", string>>;

/* Turns the text of a business card into details. Same rule as for speech: nothing is made up. What is unclear stays empty or is for the
   person to correct, and the card itself is kept as a photo. */
const CITY = ["Greater Noida", "New Delhi", "Navi Mumbai", "Gurugram", "Noida", "Ghaziabad", "Faridabad", "Delhi", "Sonipat", "Panipat", "Karnal", "Ambala", "Yamunanagar", "Chandigarh", "Mohali", "Panchkula", "Ludhiana", "Jalandhar", "Amritsar", "Patiala", "Bathinda", "Pathankot", "Jammu", "Srinagar", "Shimla", "Dehradun", "Haridwar", "Roorkee", "Haldwani", "Meerut", "Moradabad", "Bareilly", "Aligarh", "Agra", "Mathura", "Lucknow", "Kanpur", "Prayagraj", "Varanasi", "Gorakhpur", "Jhansi", "Najibabad", "Jaipur", "Jodhpur", "Udaipur", "Kota", "Ajmer", "Ahmedabad", "Surat", "Vadodara", "Rajkot", "Gandhinagar", "Mumbai", "Thane", "Pune", "Nashik", "Nagpur", "Aurangabad", "Indore", "Bhopal", "Gwalior", "Jabalpur", "Raipur", "Bengaluru", "Mysuru", "Mangaluru", "Hubli", "Hyderabad", "Vijayawada", "Visakhapatnam", "Chennai", "Coimbatore", "Madurai", "Kochi", "Thiruvananthapuram", "Kolkata", "Siliguri", "Patna", "Ranchi", "Jamshedpur", "Bhubaneswar", "Cuttack", "Guwahati", "Goa", "Nawada"];
const ALSO: Record<string, string> = { Gurgaon: "Gurugram", Bangalore: "Bengaluru", Allahabad: "Prayagraj", Mohal: "Mohali", Baroda: "Vadodara", Mysore: "Mysuru", Cochin: "Kochi", Calcutta: "Kolkata", Vizag: "Visakhapatnam" };
const PINS: [RegExp, string][] = [[/^110/, "New Delhi"], [/^12200|^1221/, "Gurugram"], [/^12100|^1210/, "Faridabad"], [/^201(?:30[1-7])/, "Noida"], [/^201(?:30[89]|31)/, "Greater Noida"], [/^2010/, "Ghaziabad"], [/^25000/, "Meerut"], [/^400/, "Mumbai"], [/^411/, "Pune"], [/^560/, "Bengaluru"], [/^500/, "Hyderabad"], [/^600/, "Chennai"], [/^700/, "Kolkata"], [/^3800/, "Ahmedabad"], [/^3020/, "Jaipur"], [/^2260/, "Lucknow"]];

const ROLE: [RegExp, string][] = [
  [/\bprincipal\b.*\b(?:architect|designer)|\bfounder\b.*\barchitect|^\W*principal\W*$/i, "Principal architect"], [/\binterior designer|\bcreative director|\bfounder\b.*\bdesigner|\bdesign(?:er)?\b.*\binteriors?\b/i, "Interior designer"],
  [/\bco-?\s?founders?\b|\bfounder|\bowner\b|\bproprietor|\bpartner\b|\bc\.?e\.?o\b/i, "Owner or partner"], [/\b(?:procurement|purchase|sourcing)/i, "Purchase"], [/\bproject (?:manager|head|lead)/i, "Project manager"], [/\bsite engineer/i, "Site engineer"],
  [/\bsupervisor/i, "Site supervisor"], [/\bdirector\b|\bchairman|\bpresident\b(?!.*\bcg\b)/i, "Director"], [/\barchitect\b(?!s)/i, "Architect"], [/\bcontractor\b/i, "Contractor"], [/\bconsultant\b(?!s)/i, "Consultant"], [/\baccount(?:s|ant)\b(?! manager)/i, "Accounts"],
  [/\b(?:manager|head|lead|executive|officer|engineer|designer|specialist|sales|marketing|operations|agm|dgm|gm|president|cmo|coo|cfo|cto)\b/i, "Other"]];
const GENERIC = /^(?:gmail|googlemail|yahoo|ymail|hotmail|outlook|live|rediffmail|icloud|aol|protonmail|msn)$/, TLD = "com|co\\.in|in|net|org|co|biz|info|studio|design|io|ae|sg|asia|me|site|online|store";
const FIRM_WORD = /\b(?:architects?|architecture|studios?|designn?s?|interiors?|associates|consultants?|consultancy|projects?|developers?|builders?|constructions?|enterprises?|industries|group|corp(?:oration)?|company|co|pvt|private|ltd|limited|llp|inc|surfaces?|solutions?|services|infra(?:tech|structure)?|traders?|properties|realty|buildmart|lighting|glass|decors?|spaces?|layouts?|atelier|works|ventures|international|distribution|sons)\b/i;
const SERVICE = /\b(?:architect(?:s|ure|ural)?|interiors?(?: design(?:ing|ers?)?)?|exterior|landscap\w*|planning|planners?|engineers?|designers?|construction|renovation|turnkey|vaa?stu|structur\w*|elevation|furniture|flooring|ceiling|cladding|louvers?|panels?|plumbing|electrical|consultation|contracts?|management|supervision|hospitality|residential|commercial|products?|tiles?|bathware|sanitaryware|lights?|solutions?|master ?planning|documentation|visuali[sz]ation|approvals?|retail|exhibitions?|events|wardrobes?|hardware|locks?)\b/gi;
const PLACE = /\b(?:road|rd|street|nagar|floor|flr|plot|sector|sec|tower|building|bldg|complex|estate|phase|marg|lane|colony|plaza|chowk|near|opp|opposite|behind|dist|block|house no|h\.? ?no|flat|market|highway|hwy|enclave|vihar|puram|kunj|extn?|extension|society|mall|metro|hospital|hotel|india|haryana|maharashtra|gujarat|punjab|rajasthan|karnataka|bihar|odisha|u\.?p\.?|shop|centre|center|park|office|corporate|arcade)\b/i;
const JUNK = /\b(?:scan|qr|follow us|website|instagram|linkedin|whatsapp|since|email|e-mail|phone|mobile|mob|tel|fax|gstin|toll free|our services|deals in|b\.? ?arch|m\.? ?arch|diploma|alumni|unit of|we are|with|your|save contact|reach out|branch office|address|contact)\b/i;
const HONOUR = /^(?:ar|er|id|dr|mr|mrs|ms|md|mohd|shri|smt|sh)\.?\s+(?=[a-z])/i;

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const STOPS: Record<string, string> = { "：": ":", "（": "(", "）": ")", "！": "!", "，": ",", "·": "·", "。": ".", "｜": "|" };
/** "C P  K U K R E J A" and "S WAM I P R O J E C T S" are printed with wide gaps; the gaps are not word ends. */
export function tidy(t: string) {
  t = t.replace(/[：（）！，。｜]/g, (c) => STOPS[c]).replace(/[^\x20-\x7e·•–’]/g, " ").replace(/\s+/g, " ").trim();
  const w = t.split(" ").filter((x) => /[a-z]/i.test(x)); if (w.length >= 4 && w.filter((x) => x.length <= 2).length / w.length >= 0.6 && !/[a-z]{2}/.test(t)) return t.replace(/ /g, "");
  return /^[a-z]+$/i.test(t) ? t : t.replace(/([a-z])([A-Z][a-z]{2})/g, (m, a, b, i, all) => (/[@/]|www|\.(?:com|in)/i.test(all) ? m : `${a} ${b}`)).replace(/,(?=[a-z])/gi, ", ");
}
const nice = (s: string) => { const t = s.replace(/^[^a-z0-9]+|[^a-z0-9.)]+$/gi, "").trim(); return /[a-z]/.test(t.replace(HONOUR, "")) ? t : t.toLowerCase().replace(/(^|[\s.&/(-])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/\b(Pvt|Ltd)\b/g, "$1"); };

export function phones(text: string): string[] {
  const out: string[] = [], t = text.replace(/\bfax\b[^a-z]*|\(f\)[^a-z]*/gi, " ").replace(/\b\d{2}[A-Z]{5}\d{4}\w{4}\b/g, " ");
  for (const m of t.replace(/(?<!\d)[1-8]\d{2} ?\d{3}(?= *[,(]|\s*$)/g, (m, i) => (i > 0 && /\d[\s-]*$/.test(t.slice(0, i)) ? m : " ")).matchAll(/(?:\+|\(\+?)?\d[\d\s().+–-]{7,}\d/g)) for (const part of m[0].split(/\.\s+|(?<=\d{5,})\s+(?:1\s?)?(?=\+)|\s{2,}/)) {
    let d = part.replace(/\D/g, ""); const found: string[] = [];
    while (d.length >= 10) { const x = (d.length >= 12 && d.match(/^(?:00|0|1)?91(\d{10})/)) || d.match(/^0?([1-9]\d{9})/); if (!x) break; found.push(`+91${x[1]}`); d = d.slice(x[0].length); }
    out.push(...found);
  }
  return [...new Set(out)];
}
const mobile = (p: string) => /^\+91[6-9]/.test(p);

export function readCard(raw: Line[]): Card {
  const lines = raw.map((l, i) => ({ ...l, i, text: tidy(l.text), h: l.y1 - l.y0 })).filter((l) => l.text.length > 1), all = lines.map((l) => l.text).join("\n"), out: Card = {};
  const emails = [...new Set(lines.flatMap((l) => [...l.text.replace(/^\s*(?:e-?mail|mail|e)\s*[:.-]\s*/i, "").matchAll(new RegExp(`([a-z0-9][\\w.+-]*)\\s*@\\s*([a-z0-9-]+(?:\\s*\\.\\s*[a-z0-9-]+)*\\s*\\.\\s*(?:${TLD}))\\b`, "gi"))].map((m) => `${m[1]}@${m[2]}`.replace(/\s/g, "").toLowerCase())))];
  const sites = [...new Set(lines.flatMap((l) => (/@/.test(l.text) && !/www/i.test(l.text) ? [] : [...l.text.matchAll(new RegExp(`(?:www\\s*\\.\\s*)?([a-z0-9][a-z0-9-]{2,}(?:\\.[a-z0-9-]+)*\\.(?:${TLD}))(?![a-z@])`, "gi"))].filter((m) => !/@/.test(l.text.slice(Math.max(0, m.index! - 2), m.index))).map((m) => m[1].toLowerCase()))))];
  const host = (e: string) => e.split("@")[1].split(".")[0], own = [...sites.map((s) => s.split(".")[0]), ...emails.map(host).filter((h) => !GENERIC.test(h))].filter((s) => s.length > 2), locals = emails.map((e) => squash(e.split("@")[0]).replace(/\d+$/, "")), keys = [...own.map(squash), ...emails.filter((e) => GENERIC.test(host(e))).map((e) => squash(e.split("@")[0]).replace(/\d+$/, ""))];
  const nums = [...new Set(lines.flatMap((l) => phones(l.text.replace(/\S+@\S+/g, " "))))]; nums.sort((a, b) => Number(mobile(b)) - Number(mobile(a)));
  [out.contact_phone, out.alternate_phone] = nums;

  const services = (t: string) => (t.match(SERVICE) ?? []).length, used = (t: string) => /@|www\.|\d{5}/.test(t) || new RegExp(`\\.(?:${TLD})\\b`, "i").test(t);
  const isTitle = (l: (typeof lines)[0]) => !used(l.text) && l.text.split(" ").length <= 7 && !/^(?:we|our)\b/i.test(l.text) && !(services(l.text) > 1 && /[|,·&]|\bI\b/.test(l.text) && !/^\(/.test(l.text)) && ROLE.find(([r]) => r.test(l.text));
  const titles = lines.filter(isTitle);

  // the person
  const inMail = (w: string) => w.length > 3 && locals.some((x) => x.includes(w.toLowerCase()));
  const person = lines.map((l) => {
    let t = l.text.split(/\s*[|,]\s*|\sI\s/)[0].replace(/^[^a-z]+|[^a-z.]+$/gi, ""); const glued = t.match(/^([A-Z][a-z]{2,})([A-Z][a-z]{2,})$/); if (glued && glued.slice(1).some((x) => NAMES.has(x.toLowerCase()))) t = `${glued[1]} ${glued[2]}`;
    const hon = HONOUR.test(t), w = t.replace(HONOUR, "").split(/[\s.]+/).filter(Boolean);
    if (used(l.text) || /\d/.test(t) || !w.length || w.length > 4 || (w.length === 1 && !hon && !NAMES.has(w[0].toLowerCase())) || !w.every((x) => /^[a-z'-]+$/i.test(x)) || w.every((x) => x.length < 3) || (FIRM_WORD.test(t) && !hon) || services(t) || PLACE.test(t) || JUNK.test(t) || isTitle(l)) return null;
    const known = w.filter((x) => NAMES.has(x.toLowerCase())).length, near = titles.find((k) => (k.side ?? 0) === (l.side ?? 0) && Math.abs(k.y0 - l.y0) < 3.2 * Math.max(k.h, l.h) && k.x0 < l.x1 + l.h * 4 && l.x0 < k.x1 + l.h * 4);
    const firm = keys.some((k) => k.length > 3 && squash(t) === k) && !hon && w.length > 1;
    const score = (hon ? 5 : 0) + known * 3 + (near ? (near.y0 >= l.y0 ? 3 : 1.5) : 0) + (w.some(inMail) ? 3 : 0) + (w.every((x) => /^[A-Z]/.test(x)) ? 1 : -2) + (w.length > 1 ? 1 : 0) + (l.sure - 0.9) * 8 - (firm ? 6 : 0);
    return { l, t, score, near };
  }).filter((x): x is NonNullable<typeof x> => !!x).sort((a, b) => b.score - a.score || a.l.i - b.l.i);
  const who = person[0]?.score >= 3 ? person[0] : undefined; if (who) out.contact_name = nice(who.t);
  const title = (who?.near ?? titles.find((t) => !FIRM_WORD.test(t.text)) ?? (who ? titles[0] : undefined))?.text.replace(/^[^a-z]+|[^a-z)]+$/gi, "").replace(/\)$/, "");
  const role = title && ROLE.find(([r]) => r.test(title))?.[1]; if (role) out.person_role = role; else if (who && /^ar\.?\s/i.test(who.t)) out.person_role = "Architect";

  // the firm: the line that the email address or the website is named after, or one that reads like a firm
  const firms: { text: string; score: number }[] = [], like = (t: string) => { const s = squash(t), core = squash(t.replace(/\b(?:pvt|private|ltd|limited|llp|india|the)\b/gi, "")); return Math.max(0, ...keys.map((k) => (core.length < 3 ? 0 : k === core || k === s ? 9 : k.length > 4 && core.length > 4 && (k.startsWith(core) || core.startsWith(k)) ? 7 : core.length > 4 && k.includes(core) ? 6 : k.length > 4 && s.includes(k) ? 6 : /^[a-z]{3,}/i.test(t) && k.startsWith(squash(t.split(" ")[0])) && FIRM_WORD.test(t) ? 5 : 0))); };
  const top = Math.max(...lines.map((l) => l.h), 1), okFirm = (t: string) => !used(t) && /[a-z]{3}/i.test(t) && t.split(" ").length <= 7 && !/^@/.test(t) && !/[:]/.test(t);
  lines.forEach((l, n) => {
    if (l === who?.l || HONOUR.test(l.text)) return; const t = l.text.replace(/^(?:for|m\/s\.?)\s+/i, ""), m = like(t); if (!okFirm(t) || !squash(t.replace(/\b(?:pvt|private|ltd|limited|industries|company|co|group|services|design|studio|projects?|interiors?|architects?|consultants?|solutions|enterprises|the|and|our)\b/gi, "")) || (isTitle(l) && m < 7)) return;
    const list = services(t) > 1 && /[|,·&/]|\bI\b/.test(t) ? 5 : 0, all1 = !list && services(t) && !squash(t.replace(SERVICE, "").replace(/\b(?:and|design|our)\b/gi, "")) ? 4 : 0;
    firms.push({ text: t, score: m + (FIRM_WORD.test(t) ? 2.5 : 0) + (/\b(?:pvt|private|ltd|limited|llp)\b/i.test(t) ? 2 : 0) + (l.h / top) * (l.sure > 0.93 ? 1.5 : 0) + (l.sure - 0.93) * 10 - list - all1 * (m >= 7 ? 0 : 1) - (PLACE.test(t) && m < 6 ? 4 : 0) - (JUNK.test(t) ? 4 : 0) });
    // a name over two lines: "BEYOND" and "LAYOUTS"
    for (const o of lines.filter((o) => o !== l && o !== who?.l && (o.side ?? 0) === (l.side ?? 0) && o.y0 > l.y0 && o.y0 - l.y1 < 1.6 * Math.max(l.h, o.h) && okFirm(o.text)).slice(0, 3)) { const two = `${t} ${o.text}`, k = like(two); if (k >= 7 && k > m) firms.push({ text: two, score: k + 1 + (FIRM_WORD.test(two) ? 2.5 : 0) + Math.min(0, (Math.min(l.sure, o.sure) - 0.93) * 10) }); }
    void n;
  });
  firms.sort((a, b) => b.score - a.score || b.text.length - a.text.length);
  if (firms[0]?.score >= 3) out.company_name = nice(firms[0].text);
  else if (own[0]) out.company_name = nice(own[0].replace(/-/g, " ").toUpperCase());

  const has = (r: RegExp) => r.test(all) || r.test(keys.join(" ")), arch = has(/architect|\bar\. /i), sells = has(/\b(?:tiles?|sanitaryware|bathware|laminates?|veneers?|hardware|glass|lighting|surfaces|louvers?|acp|hpl|gypsum|plywood|ply|adhesives?|paints?|faucet|shutter|mattress|leather|cement|manufactur\w*|dealers?|distribut\w*|deals in)\b/i), co = out.company_name ?? "";
  out.firm_type = /architect/i.test(co) ? "Architecture firm" : /\b(?:developers?|builders?|properties|realty|promoters?)\b/i.test(co) ? "Builder or developer" : sells && !/architect/i.test(out.person_role ?? "") && !/architects\b/i.test(all) ? "Supplier or dealer" : arch ? "Architecture firm" : has(/promoters|developers/i) ? "Builder or developer" : has(/interior/i) ? "Interior design firm" : has(/construct|contractor/i) ? "Contractor" : undefined;

  const where = lines.filter((l) => !phones(l.text).length && !used(l.text.replace(/\b\d{6}\b|\b\d{3} \d{3}\b/g, "")) && l !== who?.l && !titles.includes(l) && nice(l.text) !== out.company_name && (/\b[1-8]\d{2}\s?\d{3}\b/.test(l.text) || (PLACE.test(l.text) && (/\d|,/.test(l.text) || l.text.split(" ").length > 2)) || /^#?[a-z]?-?\d+[\w/-]*,/i.test(l.text)) && services(l.text) < 2);
  if (where.length) out.site_address = where.map((l) => l.text.replace(/^(?:corp(?:orate)?\.?|branch|head)?\s*(?:office|off|address)\s*[:-]\s*/i, "").replace(/[,\s]+$/, "")).join(", ");
  const pin = all.match(/(?<!\d)([1-8]\d{2})\s?(\d{3})(?!\d)/g)?.map((p) => p.replace(/\D/g, "")).find((p) => PINS.some(([r]) => r.test(p))), spot = `${out.site_address ?? ""}\n${all}`;
  const at = [...CITY, ...Object.keys(ALSO)].map((c) => ({ c, i: spot.search(new RegExp(`${c.length > 4 ? c.replace(" ", "\\s?") : `\\b${c}\\b`}(?!\\s*(?:road|rd|highway|expressway)\\b)`, "i")) })).filter((x) => x.i >= 0).sort((a, b) => a.i - b.i || b.c.length - a.c.length)[0]?.c;
  const city = (pin && PINS.find(([r]) => r.test(pin))?.[1]) || (at && (ALSO[at] ?? at)); if (city) out.city = city === "Delhi" ? "New Delhi" : city;
  out.email = emails.find((e) => who && who.t.toLowerCase().split(/[\s.]+/).some((w) => w.length > 2 && e.includes(w))) ?? emails[0];
  const same = title && role && squash(title) === squash(role);
  out.notes = [title && !same ? nice(title) : "", sites.find((s) => !GENERIC.test(s.split(".")[0])) ? `www.${sites.find((s) => !GENERIC.test(s.split(".")[0]))}` : ""].filter(Boolean).join("\n");
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v)) as Card;
}
