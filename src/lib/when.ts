/** Dates and times as people say them: "after a month's time", "next Friday morning", "end of the month", "in half an hour". */
const WORDS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, fifty: 50 };
export const NUM = `(?:\\d[\\d,]*(?:\\.\\d+)?|${Object.keys(WORDS).join("|")})`;
export const num = (s: string) => WORDS[s.toLowerCase()] ?? Number(s.replace(/,/g, ""));

const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const UNIT = "(?:minutes?|mins?|hours?|hrs?|days?|weeks?|fortnights?|months?|years?)";
const AMOUNT = `(?:(?:one|1|two|2|three|3) and a half|(?:a )?couple of|(?:a )?few|half an?|${NUM})`;
const SPAN = `(?:(?:a|one) ${UNIT} and a half|${AMOUNT} ${UNIT})(?:'s|')?(?: time)?`;
const PART = "(?:early|late|mid|middle|beginning|start|end|(?:first|second|third|fourth|last) week|(?:first|second) half)";
/** How far ahead, with "in" or "after" in front. */
export const AHEAD = `(?:in|after|within) (?:(?:about|around|another|exactly|the next|next) )*${SPAN}`;
export const WHEN = `(?:day after tomorrow|tomorrow|tonight|(?:later |sometime )?today|this (?:morning|afternoon|evening)|(?:week after next|next to next week)|(?:the )?${PART}(?:[ -](?:of|in))?[ -](?:the )?(?:this |next |coming )?(?:week|month|${MONTH})|(?:this |next |the )?month[- ]end|(?:the |this |next |coming )*week ?end|(?:sometime )?(?:this|next) (?:week|month)|next year|${AHEAD}|${SPAN} (?:later|from now|from today)|(?:this |next |coming )?(?:${DAYS.join("|")})|\\d{1,2}(?:st|nd|rd|th)?(?: of)? ${MONTH}(?:,? 20\\d\\d)?|${MONTH} \\d{1,2}(?:st|nd|rd|th)?(?:,? 20\\d\\d)?|\\d{1,2}[/-]\\d{1,2}(?:[/-]\\d{2,4})?|in ${MONTH}|\\d{1,2}(?:st|nd|rd|th)(?: of (?:this|next) month)?)`;

export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const amount = (s: string) => { const h = s.match(/^(one|1|two|2|three|3) and a half$/); return h ? num(h[1]) + 0.5 : /couple/.test(s) ? 2 : /few/.test(s) ? 3 : /^half/.test(s) ? 0.5 : num(s); };
const span = (s: string): [number, string] | null => {
  const half = s.match(new RegExp(`\\b(?:a|one) (${UNIT}) and a half`)), m = half ? null : s.match(new RegExp(`(?:^|\\s)(${AMOUNT}) (${UNIT})(?![a-z])`));
  return half ? [1.5, half[1]] : m ? [amount(m[1]), m[2]] : null;
};

/** A day in the phone's own time zone, YYYY-MM-DD. A weekday means the next one to come; a month with no day, its 1st; day first in "5/2". */
export function spokenDate(text: string, now = new Date()): string | undefined {
  const s = text.toLowerCase().trim().replace(/[’`]/g, "'"), Y = now.getFullYear(), M = now.getMonth(), D = now.getDate(), today = new Date(Y, M, D);
  const at = (y: number, m: number, d: number) => { const x = new Date(y, m, d); return x.getDate() === d ? x : undefined; };
  const plus = (n: number) => isoDay(new Date(Y, M, D + n)), lastOf = (y: number, m: number) => new Date(y, m + 1, 0).getDate();
  const months = (n: number) => isoDay(new Date(Y, M + n, Math.min(D, lastOf(Y, M + n))));
  if (/today$|^tonight$|^this (?:morning|afternoon|evening)$/.test(s)) return plus(0);
  if (s === "tomorrow") return plus(1);
  if (s === "day after tomorrow") return plus(2);
  if (/^week after next$|^next to next week$/.test(s)) return plus(14);

  const part = s.match(new RegExp(`(${PART})(?:[ -](?:of|in))?[ -](?:the )?(this |next |coming )?(week|month|${MONTH})$`)) ?? s.match(/^(?:the )?(?:(this |next ))?month[- ](end)$/);
  if (part) {
    const end = part[2] === "end", p = end ? "end" : part[1], which = (end ? part[1] : part[2]) ?? "", unit = end ? "month" : part[3];
    if (unit === "week") { // Monday to Friday
      const d = /early|begin|start|first/.test(p) ? 1 : /mid/.test(p) ? 3 : 5, n = d - ((now.getDay() + 6) % 7 + 1) + (/next|coming/.test(which) ? 7 : 0); return plus(n < 0 ? n + 7 : n);
    }
    const day = (y: number, m: number) => (/^(?:early|begin|start|first)/.test(p) ? 1 : /^second week/.test(p) ? 8 : /^mid|^third/.test(p) ? 15 : /^second half/.test(p) ? 16 : /^fourth/.test(p) ? 22 : /^last week/.test(p) ? lastOf(y, m) - 6 : lastOf(y, m));
    const named = MONTHS.indexOf(unit.slice(0, 3)), from = unit === "month" ? M + (/next|coming/.test(which) ? 1 : 0) : named, step = unit === "month" ? 1 : 12;
    for (const k of [0, step]) { const a = new Date(Y, from + k, 1), x = new Date(a.getFullYear(), a.getMonth(), day(a.getFullYear(), a.getMonth())); if (x >= today) return isoDay(x); }
    return undefined;
  }
  if (/week ?end$/.test(s)) { const n = (6 - now.getDay() + 7) % 7; return plus(/next/.test(s) ? n + 7 : n); }
  if (/this week$/.test(s)) return plus(Math.max(0, 5 - now.getDay()));
  if (/this month$/.test(s)) return isoDay(new Date(Y, M + 1, 0));
  if (/^(?:sometime )?next week$/.test(s)) return plus(7);
  if (/^(?:sometime )?next month$/.test(s)) return months(1);
  if (s === "next year") return isoDay(new Date(Y + 1, 0, 1));
  const a = span(s);
  if (a) {
    const [n, u] = a;
    if (/^(?:min|h)/.test(u)) return isoDay(new Date(now.getTime() + n * (u[0] === "m" ? 6e4 : 36e5)));
    if (u[0] === "y" || u.startsWith("month")) { const all = u[0] === "y" ? n * 12 : n, whole = Math.floor(all), d = new Date(`${months(whole)}T00:00`); return isoDay(new Date(d.getFullYear(), d.getMonth(), d.getDate() + Math.round((all - whole) * 30))); }
    return plus(Math.round(n * (u[0] === "w" ? 7 : u[0] === "f" ? 14 : 1)));
  }
  const day = DAYS.findIndex((d) => s.endsWith(d));
  if (day >= 0) return plus((day - now.getDay() + 7) % 7 || 7);
  const slash = s.match(/^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?$/), dm = s.match(new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?(?: of)? (${MONTH})(?:,? (20\\d\\d))?$`)), md = dm ? null : s.match(new RegExp(`(${MONTH}) (\\d{1,2})(?:st|nd|rd|th)?(?:,? (20\\d\\d))?$`));
  if (slash || dm || md) {
    const d = Number(slash ? slash[1] : dm ? dm[1] : md![2]), mo = slash ? Number(slash[2]) - 1 : MONTHS.indexOf((dm ? dm[2] : md![1]).slice(0, 3)), year = (slash ?? dm ?? md)![3];
    for (const y of year ? [Number(year.length === 2 ? `20${year}` : year)] : [Y, Y + 1]) { const x = mo >= 0 && mo < 12 ? at(y, mo, d) : undefined; if (x && x >= today) return isoDay(x); }
    return undefined;
  }
  const only = s.match(new RegExp(`^in (${MONTH})$`));
  if (only) { const mo = MONTHS.indexOf(only[1].slice(0, 3)); return isoDay(new Date(mo > M ? Y : Y + 1, mo, 1)); }
  const nth = s.match(/^(\d{1,2})(?:st|nd|rd|th)( of next month)?/);
  if (nth) for (let i = nth[2] ? 1 : 0; i < 3; i++) { const b = new Date(Y, M + i, 1), x = at(b.getFullYear(), b.getMonth(), Number(nth[1])); if (x && x >= today) return isoDay(x); }
  return undefined;
}

const PARTDAY = "(?:,? (?:in the |at )?(?:early |late )?(?:morning|afternoon|evening|night))";
const NOT_COUNT = "(?! ?(?:\\d|%|\\/|(?:st|nd|rd|th|sq|lakh|crore|[a-z]{3,}s)\\b))"; // "about 50 bags", "after 5 days"
/** "morning at 11", "4:30 pm", "around 5", "at half past 4", "in the evening", "at noon" */
export const TIME = `(?:${PARTDAY}?(?:,? (?:(?:at|around|about|by|before|after|say) )+(?:(?:half past|quarter past|quarter to) )?\\d{1,2}(?:[:.]\\d{2})?(?: ?(?:[ap]\\.?m\\b\\.?|o'?clock))?${NOT_COUNT}${PARTDAY}?|,? \\d{1,2}(?:[:.]\\d{2})? ?[ap]\\.?m\\b\\.?|,? \\d{1,2}:\\d{2}${PARTDAY}?|,? (?:at |around )?(?:noon|midday))|${PARTDAY})?`;
const USUAL: [RegExp, string][] = [[/early morning/, "08:00"], [/morning/, "10:00"], [/afternoon/, "14:00"], [/evening/, "18:00"], [/night/, "20:00"]];
/** The clock time in a piece of speech, as HH:MM. With no am or pm, 8 to 11 is the morning and the rest the afternoon. "In the evening" alone becomes 6 pm, and so on. */
export function spokenTime(text: string): string | undefined {
  const s = text.toLowerCase(); if (/\b(?:noon|midday)\b/.test(s.replace(/afternoon/g, ""))) return "12:00";
  const m = s.match(new RegExp(`\\b(?:at|around|about|by|before|after|say) (?:(half past|quarter past|quarter to) )?(\\d{1,2})(?:[:.](\\d{2}))?(?: ?([ap])\\.?m|(?: ?o'?clock)?${NOT_COUNT})`)) ?? s.match(/(?:^|\s)()(\d{1,2})(?:[:.](\d{2}))? ?([ap])\.?m\b/) ?? s.match(/(?:^|\s)()(\d{1,2}):(\d{2})()/);
  if (!m) return USUAL.find(([re]) => re.test(s))?.[1];
  let h = Number(m[2]), min = Number(m[3] ?? 0);
  if (h < 1 || h > 23 || min > 59) return undefined;
  const half = m[4] || (/morning/.test(s) ? "a" : /afternoon|evening|night/.test(s) ? "p" : h >= 8 && h < 12 ? "a" : "p");
  if (h <= 12) h = (h % 12) + (half === "p" ? 12 : 0);
  if (m[1] === "half past") min = 30; else if (m[1] === "quarter past") min = 15; else if (m[1] === "quarter to") { min = 45; h = (h + 23) % 24; }
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

/** Day and time together. `around` is the sentence the day was found in, where the time is looked for. */
export function spokenWhen(when: string, around: string, now = new Date()): { date: string; time?: string } | undefined {
  const date = spokenDate(when, now); if (!date) return undefined;
  const a = span(when.toLowerCase().replace(/[’`]/g, "'"));
  if (a && /^(?:min|h)/.test(a[1])) { const d = new Date(Math.ceil((now.getTime() + a[0] * (a[1][0] === "m" ? 6e4 : 36e5)) / 3e5) * 3e5); return { date: isoDay(d), time: `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` }; }
  const part = when.match(/\b(?:morning|afternoon|evening)\b|night/i)?.[0] ?? "", time = spokenTime(`${around.replace(when, " ")} ${part}`);
  return { date, time };
}
