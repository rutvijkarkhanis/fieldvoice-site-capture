/**
 * Turns natural speech about a site visit or a call into CRM fields, on the phone itself (no AI service, no cost, works offline).
 * Grown from the contact dictation in Alex V-Cards. Rules: never invent a value; anything not recognised stays in the transcript,
 * which is always saved on the lead's timeline; the person sees and can change every field before saving.
 */
import { PRODUCTS, PROJECT_TYPES, STAGES, STATUSES, BOQ_STATUSES, PRIORITIES } from "./constants";

export type Source = "Field Visit" | "Architect Visit" | "Meta Ads";
export type Spoken = {
  source?: Source;
  site_name?: string; contact_name?: string; contact_phone?: string; alternate_phone?: string;
  company_name?: string; architect_name?: string; contractor_name?: string;
  site_address?: string; landmark?: string; city?: string;
  project_type?: (typeof PROJECT_TYPES)[number]; project_size_sqft?: number; num_floors?: number; estimated_budget?: number;
  stage?: (typeof STAGES)[number]; status?: (typeof STATUSES)[number]; priority?: (typeof PRIORITIES)[number];
  boq_status?: (typeof BOQ_STATUSES)[number]; followup_date?: string; followup_time?: string; projects_handled?: string; exact_requirement?: string; notes?: string;
  products: string[];
};

const WORDS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, fifty: 50 };
const NUM = `(?:\\d[\\d,]*(?:\\.\\d+)?|${Object.keys(WORDS).join("|")})`;
const num = (s: string) => WORDS[s.toLowerCase()] ?? Number(s.replace(/,/g, ""));
const money = (n: string, unit = "") => Math.round(num(n) * (/^(l|lakh|lakhs|lac|lacs)$/i.test(unit) ? 1e5 : /^(cr|crore|crores)$/i.test(unit) ? 1e7 : /^(k|thousand)$/i.test(unit) ? 1e3 : 1));

// ------------------------------------------------------------------ dates
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const WHEN = `(?:day after tomorrow|tomorrow|today|next week|next month|(?:in|after) ${NUM} (?:days?|weeks?|months?)|${NUM} (?:days?|weeks?|months?) (?:later|from now)|(?:this |next |coming )?(?:${DAYS.join("|")})|\\d{1,2}(?:st|nd|rd|th)?(?: of)? ${MONTH}|${MONTH} \\d{1,2}(?:st|nd|rd|th)?|\\d{1,2}(?:st|nd|rd|th))`;

export const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** "tomorrow", "next Tuesday", "in 3 days", "15 January" -> YYYY-MM-DD in the phone's own time zone. A weekday means the next one to come. */
export function spokenDate(text: string, now = new Date()): string | undefined {
  const s = text.toLowerCase().trim();
  const at = (y: number, m: number, d: number) => { const x = new Date(y, m, d); return x.getDate() === ((d - 1) % 31) + 1 || d > 31 || d < 1 ? x : undefined; };
  const plus = (n: number) => isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n));
  const months = (n: number) => { const last = new Date(now.getFullYear(), now.getMonth() + n + 1, 0); return isoDay(new Date(last.getFullYear(), last.getMonth(), Math.min(now.getDate(), last.getDate()))); };
  if (s === "today") return plus(0);
  if (s === "tomorrow") return plus(1);
  if (s === "day after tomorrow") return plus(2);
  if (s === "next week") return plus(7);
  if (s === "next month") return months(1);
  let m = s.match(new RegExp(`(${NUM}) (day|week|month)`));
  if (m) { const n = num(m[1]); return m[2] === "month" ? months(n) : plus(n * (m[2] === "week" ? 7 : 1)); }
  const day = DAYS.findIndex((d) => s.endsWith(d));
  if (day >= 0) return plus((day - now.getDay() + 7) % 7 || 7);
  m = s.match(new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?(?: of)? (${MONTH})`)) ?? null;
  const r = m ? null : s.match(new RegExp(`(${MONTH}) (\\d{1,2})`));
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (m || r) {
    const d = Number(m ? m[1] : r![2]), mo = MONTHS.indexOf((m ? m[2] : r![1]).slice(0, 3));
    for (const y of [now.getFullYear(), now.getFullYear() + 1]) { const x = at(y, mo, d); if (x && x >= today) return isoDay(x); }
    return undefined;
  }
  m = s.match(/^(\d{1,2})(?:st|nd|rd|th)$/);
  if (m) for (let i = 0; i < 3; i++) { const x = at(now.getFullYear(), now.getMonth() + i, Number(m[1])); if (x && x >= today) return isoDay(x); }
  return undefined;
}

/** "morning at 11", "4:30 pm", "around 5" */
const TIME = "(?:(?: ?,)? (?:in the )?(?:early )?(?:morning|afternoon|evening|night))?(?:(?: (?:at|around|about|by))+ \\d{1,2}(?:[:.]\\d{2})?(?: ?(?:[ap]\\.?m\\b\\.?|o'?clock))?(?: in the (?:morning|afternoon|evening))?| \\d{1,2}(?:[:.]\\d{2})? ?[ap]\\.?m\\b\\.?)?";
/** The clock time in a piece of speech, as HH:MM. With no am or pm, 1 to 7 is taken as the afternoon. */
export function spokenTime(text: string): string | undefined {
  const s = text.toLowerCase(), m = s.match(/(?:\b(?:at|around|about|by) (\d{1,2})(?:[:.](\d{2}))?(?! ?(?:\d|days?|weeks?|months?|st\b|nd\b|rd\b|th\b))(?: ?([ap])\.?m)?|\b(\d{1,2})(?:[:.](\d{2}))? ?([ap])\.?m\b)/);
  if (!m) return undefined;
  let h = Number(m[1] ?? m[4]); const min = m[2] ?? m[5] ?? "00", half = m[3] ?? m[6] ?? (/morning/.test(s) ? "a" : /afternoon|evening|night/.test(s) ? "p" : h >= 8 && h < 12 ? "a" : "p");
  if (h < 1 || Number(min) > 59 || h > 23) return undefined;
  if (h <= 12) h = (h % 12) + (half === "p" ? 12 : 0);
  return `${String(h).padStart(2, "0")}:${min}`;
}

// ------------------------------------------------------------------ vocabulary
const SQFT = "(?:square (?:feet|foot|ft)|sq\\.? ?(?:feet|foot|ft)|sqft|(?:ft|feet)\\.? ?(?:²|\\^2|2(?!\\d))|square)(?![a-z])";
const FIRM = "(?:designs?|designers|studios?|architects|associates|builders|developers|interiors|constructions?|infra(?:tech|structure)?|consultants|enterprises|industries|realty|estates|homes|ventures|group|projects|pvt\\.? ltd\\.?|private limited|limited|llp)";
const PLAIN = "(?:i|we|he|she|they|it|this|that|there|the|a|an|my|our|his|her|their|one|two|three|four|five|many|some|few|both|other|another|new|old|big|all|no|and|or|but|so|with|from|for|of|to|at|in|on|by|is|was|are|were|has|have|had|need|needs|want|wants|do|does|doing|did|met|visited|spoke|spoken|called|call|talked|followed|went|just|today|yesterday|tomorrow|interior|exterior|residential|commercial|site|under|ongoing|current|multiple|several|hello|hi|ok|okay|yes|also|then|who|which|where|when|please|add|note|name|company|firm|architect|contractor|builder|working|looking|make|making|good|home|kitchen|final|structural|landscape)";
const CAP = `(?:(?!(?:He|She|They|It|This|That|There|Who|What|Which|I|We|You|The|A|An|And|But|So|Then|Today|Yesterday|Tomorrow|Our|My|His|Her|Their|One|Site|Client|Owner|Architect|Contractor|Builder|Manager|Contact|POC|WhatsApp|Whatsapp|BOQ|TMT|ACP|WPC|RCC|PPE|Instagram|Facebook|Meta|Sector|Phase|Plot|Block|DLF|India|Diwali|Holi|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|February|March|April|May|June|July|August|September|October|November|December|Met|Visited|Spoke|Called|Went|Call|Meet|Sent|Need|Needs|Visit|Project|Projects|Budget|Delhi|Noida|Gurgaon|Gurugram|Bangalore|Bengaluru|Mumbai|Pune|Jaipur|Hyderabad|Chennai|Kolkata)\\b|${FIRM}\\b)[A-Z][A-Za-z'.]*)`.replace(FIRM, FIRM.replace(/(?<=[(|])([a-z])/g, (c) => `[${c}${c.toUpperCase()}]`));
const PERSON = `(${CAP}(?: ${CAP}){0,2})(?![A-Za-z]| (?:${FIRM.replace(/(?<=[(|])([a-z])/g, (c) => `[${c}${c.toUpperCase()}]`)})\\b)`;
const ROLE = "(?:the |a |an |our |my |their |main |site |purchase |project |interior )*(poc|p\\.? ?o\\.? ?c|point of contact|contact(?: person)?|owner|client|manager|supervisor|engineer|in ?charge|architect|designer|contractor|builder)".replace(/poc\|p/, "[Pp][Oo][Cc]|[Pp]").replace("? ?o", "? ?[Oo]").replace("? ?c|", "? ?[Cc]|");
const ERRAND = "(?:call|give (?:him|her|them|[a-z]+) a (?:call|ring)|ring|meet|visit|speak|talk|follow[- ]?up|get back|connect|go|send|share)";
const STAGE_WORDS: [string, (typeof STAGES)[number]][] = [
  ["excavation|digging", "Excavation"], ["foundation|plinth", "Foundation"], ["rcc(?: structure)?|structure|slab|casting", "RCC Structure"], ["brick ?work|block ?work", "Brickwork"],
  ["plaster(?:ing)?", "Plaster"], ["water ?proofing", "Waterproofing"], ["electrical(?: rough[- ]?in)?|wiring", "Electrical Rough-In"], ["plumbing(?: rough[- ]?in)?", "Plumbing Rough-In"],
  ["flooring|tiling", "Flooring"], ["false ceiling|ceiling", "Ceiling"], ["painting", "Painting"], ["interiors?(?: fit[- ]?out)?|fit[- ]?out", "Interior Fit-Out"], ["fa[cç]ade(?: installation)?|cladding|elevation", "Façade Installation"],
  ["final finishing|finishing", "Final Finishing"], ["handover", "Handover"],
];
const ANY_STAGE = STAGE_WORDS.map(([w]) => w).join("|");
const PRODUCT_WORDS: [RegExp, (typeof PRODUCTS)[number]][] = [
  [/\bwhite cement\b/i, "White Cement"], [/\b(?<!white )cement\b/i, "Cement"], [/\b(tmt|steel|sariya|saria|rebars?)\b/i, "TMT Bars"], [/\b(bricks?|aac|blocks)\b/i, "Bricks & Blocks"],
  [/\b(sand|aggregates?|rodi|bajri|gravel)\b/i, "Sand & Aggregates"], [/\bwater ?proofing\b/i, "Waterproofing"], [/\b(adhesives?|sealants?|fevicol)\b/i, "Adhesives & Sealants"], [/\b(tiles?)\b/i, "Tiles"],
  [/\b(plumbing|pipes?|cp fittings?|sanitary ?ware)\b/i, "Plumbing"], [/\b(electricals?|wires?|cables?|switches)\b/i, "Electrical"], [/\b(lighting|lights)\b/i, "Lighting"], [/\bfans?\b/i, "Fans"], [/\bdoors?\b/i, "Doors"],
  [/\b(plywood|ply)\b/i, "Plywood"], [/\blaminates?\b/i, "Laminates"], [/\b(acp|a c p)\b/i, "ACP"], [/\b(wpc|w p c)\b/i, "WPC"], [/\b(hardware|hinges|handles)\b/i, "Hardware"], [/\bpaints?\b/i, "Paints"], [/\b(ppe|safety (?:shoes|helmets?|gear))\b/i, "Safety PPE"],
];
const CITIES = ["Greater Noida", "New Delhi", "Delhi", "Gurugram", "Gurgaon", "Noida", "Ghaziabad", "Faridabad", "Sonipat", "Panipat", "Chandigarh", "Jaipur", "Lucknow", "Mumbai", "Navi Mumbai", "Pune", "Bengaluru", "Bangalore", "Hyderabad", "Chennai", "Kolkata", "Ahmedabad", "Surat", "Indore"];

type Key = Exclude<keyof Spoken, "products"> | "skip";
type Hit = { start: number; end: number; apply?: (o: Spoken) => void; key?: Key };

/** Said as not having happened: "not converted", "haven't sent the quotation". */
const negated = (t: string, at: number) => /\b(?:not|no|never|haven'?t|hasn'?t|didn'?t|don'?t|isn'?t|yet to|will|to be|once|if|when|before)\b(?:\s+\S+){0,3}\s*$/i.test(t.slice(Math.max(0, at - 40), at));

// Values recognised wherever they are said; they also end the field being spoken before them.
const PATTERNS: [RegExp, (m: RegExpExecArray, o: Spoken, now: Date, t: string) => void][] = [
  [/(?:\b(?:(?:his|her|their|alternate|mobile|phone|contact|whatsapp)\s+)*(?:number|no|mobile|phone|whatsapp)\.?\s*(?:is|:)?\s*)?(?<!\d)(?:\+?91[\s-]?|0)?[6-9](?:[\s-]?\d){9}(?!\d)/gi, (m, o) => {
    const d = m[0].replace(/\D/g, "").slice(-10);
    if (!o.contact_phone) o.contact_phone = d; else if (o.contact_phone !== d && !o.alternate_phone) o.alternate_phone = d;
  }],
  [new RegExp(`\\b(?:(?:so |and |please |i(?: wi|')ll |i have to |need to |have to |(?:i )?am (?:supposed|going) to |should |must )*(?:follow(?:ing)?[- ]?up|(?:a )?call(?: back)?|call(?: (?:him|her|them|(?!(?:was|is|has|had|went|from|today|tomorrow|dropped|ended|done|cut|made|connected|got|not|didn|log|list)\\b)[a-z]+(?: [a-z]+)?))?(?: back)?|give (?:him|her|them|[a-z]+) a (?:call|ring)|(?:speak|talk|ring|meet|meeting)(?: (?:(?:to|with) )?(?:him|her|them|[a-z]+))?(?: again)?|remind me|visit(?: again)?|get back|connect(?: again)?)(?: (?:date|with|to|him|her|them|is|again|by|back|scheduled|fixed))*${TIME}(?: (?:on|for|by|at))?(?: the)?) (${WHEN})${TIME}(?![a-z])`, "gi"), setNext],
  [new RegExp(`\\b(${WHEN})${TIME},? (?:i|we)(?: (?:have|need|want|am supposed|are supposed|am going|plan) to| will|'ll| should| must)(?: [a-z]+)? ${ERRAND}\\b(?!(?: [a-z]+){0,3}${TIME} ${WHEN})`, "gi"), setNext],
  [new RegExp(`\\b${PERSON}(?: (?:is|was|will be)|'s) (?=${ROLE}\\b)`, "g"), (m, o) => {
    const k = /architect|designer/.test(m[2]) ? "architect_name" : /contractor|builder/.test(m[2]) ? "contractor_name" : "contact_name"; if (!o[k]) o[k] = m[1];
  }],
  [new RegExp(`\\b(?:[Ff]ollowed[- ]up|[Ss]poken|[Cc]onnected|(?:[Hh]ad|[Hh]aving) a (?:call|meeting|chat|word)|[Cc]all|[Mm]eeting) with (?:them |the team |their team )?(?:with )?${PERSON}`, "g"), (m, o) => { if (!o.contact_name) o.contact_name = m[1]; }],
  // "Simran is handling this", "Meera said", "Divya from Urban Nest called", "sent WhatsApp to Neeraj Bhatia"
  [new RegExp(`(?<!\\b(?:from|of|at|visited|called|[Aa]rchitect|[Cc]ontractor|[Bb]uilder|with|to|[Mm]et) (?:${CAP} ){0,2})\\b${PERSON}(?= (?:(?:is|was) (?:handling|looking after|managing|in charge|taking care)|(?:has |had )?(?:said|says|told|asked|called|confirmed|replied|mentioned|wants|needs)\\b|(?:from|of|at) [A-Z]))`, "g"), (m, o) => { if (!o.contact_name) o.contact_name = m[1]; }],
  [new RegExp(`\\b(?:[Ss]ent|[Ss]hared|[Gg]ave|[Mm]essaged|[Tt]exted|[Ww]hats[Aa]pped|[Ee]mailed)(?: (?:a |the |our )?[A-Za-z]+){0,2}? (?:to |with )?${PERSON}`, "g"), (m, o) => { if (!o.contact_name && !/^(?:WhatsApp|BOQ|TMT|ACP|WPC|PPE|RCC|I)$/i.test(m[1].split(" ")[0])) o.contact_name = m[1]; }],
  [/\b(?:poc|p\.? ?o\.? ?c\.?|point of contact)(?: (?:there|here|for (?:this|them|the site)))?(?: name)? (?:is|was|name is)? ?((?!(?:there|here|is|was|for|and|i|he|she|they|his|her|number|not|at|in)\b)[a-z]+(?: (?!(?:and|her|his|she|he|they|i|is|was|number|phone|mobile|from|who|at|in|on|will|has|have|they|we|for|today|tomorrow|call|said|wants?|needs?|give|one|two|three|please|so|but|phone|contact|met|followed|there|again|next|with|whose|budget|stage|address|number|meet|visit|send|also|then)\b)[a-z]+)?)/gi, (m, o) => { if (!o.contact_name) o.contact_name = titled(m[1]); }],
  [new RegExp(`(?<!\\b(?:visited|visited the|site|name|name is|called|project|from|for|at|near|opposite|to the|owner of|is|architect|contractor|builder|firm|company) )(?:^|(?<=[,.;?!] )|\\b(?=[A-Z]))((?:(?!${PLAIN}\\b)[a-z][\\w&.'-]* ){1,3}?${FIRM}(?: ${FIRM})*)(?![\\w])`, "gi"), (m, o, _n, t) => {
    const w = m[1].split(" "), first = m.index === 0 || /[,.;?!] $/.test(t.slice(0, m.index)); if (!o.company_name && (first || /^[A-Z]/.test(w[0]))) o.company_name = titled(m[1]);
  }],
  [new RegExp(`\\bbudget(?: (?:is|of|around|about|approximately|roughly|near|nearly|rs|rupees))*[\\s₹:]*(${NUM})\\s*(lakhs?|lacs?|crores?|cr|thousand|k)?(?: rupees)?\\b`, "gi"), (m, o) => { o.estimated_budget = money(m[1], m[2]); }],
  [new RegExp(`(?:₹\\s*)?\\b(${NUM})\\s*(lakhs?|lacs?|crores?|cr)(?: rupees)? (?:ka )?budget\\b`, "gi"), (m, o) => { o.estimated_budget = money(m[1], m[2]); }],
  [new RegExp(`\\b(?:(?:size|area|plot|built[- ]?up)(?: (?:is|of|around|about|area))* )?(${NUM}) ?${SQFT}`, "gi"), (m, o) => { o.project_size_sqft = Math.round(num(m[1])); }],
  [new RegExp(`\\b(${NUM})[- ](?:floors?|store?ys?|storied)\\b`, "gi"), (m, o) => { o.num_floors = num(m[1]); }],
  [/\b(?:g|ground)\s*(?:\+|plus)\s*(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\b/gi, (m, o) => { o.num_floors = 1 + num(m[1]); }],
  [new RegExp(`\\b(?:(?:current |construction )?stage(?: (?:is|of|at))*|(?:they(?: a|')re |it(?: i|')s |site is |currently |now |right now )+(?:at|in|on|doing)(?: the)?) (${ANY_STAGE})(?: (?:stage|work))?\\b`, "gi"), setStage],
  [new RegExp(`\\b(?:(?:they(?: a|')re |it(?: i|')s |site is |currently )*(?:at|in|on|doing) )?(?:the )?(${ANY_STAGE}) (?:stage|(?:work )?(?:is |has )?(?:going on|in progress|started|ongoing|underway|running))\\b`, "gi"), setStage],
  [/\b(?:(?:it(?: i|')s|he(?: i|')s|she(?: i|')s|this is) )?(?:an? )?(?:very )?(hot|warm|cold) (?:lead|client|prospect|customer|priority)\b|\bpriority (?:is )?(hot|warm|cold|high|medium|low)\b|\b(high priority|very urgent|urgent)\b/gi, (m, o) => {
    const w = (m[1] ?? m[2] ?? "high").toLowerCase(); o.priority = w === "hot" || w === "high" ? "Hot" : w === "cold" || w === "low" ? "Cold" : "Warm";
  }],
  [/\bb ?o ?q (?:is |has been |was )?(sent|accepted|rejected|offered|approved)\b|\b(sent|offered) (?:him |her |them )?(?:the |a )?(?:free )?b ?o ?q\b/gi, (m, o, _n, t) => {
    if (negated(t, m.index)) return; const w = (m[1] ?? m[2]).toLowerCase(); o.boq_status = w === "sent" ? "Sent" : w === "offered" ? "Offered" : w === "rejected" ? "Rejected" : "Accepted";
  }],
  [/\b(?:quotation|quote|estimate) (?:is |has been |was )?(?:sent|shared|given)\b|\b(?:sent|shared|gave) (?:him |her |them )?(?:the |a |our )?(?:quotation|quote|estimate)\b/gi, (m, o, _n, t) => { if (!negated(t, m.index)) o.status = "Quotation Sent"; }],
  [/\b(?:negotiating|in negotiation|negotiation (?:is )?(?:going on|started))\b/gi, (m, o, _n, t) => { if (!negated(t, m.index)) o.status = "Negotiation"; }],
  [/\b(?:order (?:is )?(?:confirmed|received|placed)|deal (?:is )?(?:closed|done|won)|(?:lead|client) (?:is )?converted|(?:has |have )?placed (?:the |an )?order)\b/gi, (m, o, _n, t) => { if (!negated(t, m.index)) o.status = "Converted"; }],
  [/\b(?:not interested(?: anymore)?|(?:lead|deal) (?:is )?lost|lost the (?:lead|deal)|(?:bought|purchased|buying) from (?:someone|somewhere|somebody) else)\b/gi, (_m, o) => { o.status = "Lost"; }],
];
function setNext(m: RegExpExecArray, o: Spoken, now: Date) { const d = spokenDate(m[1], now); if (d) { o.followup_date = d; const at = spokenTime(m[0].replace(m[1], " ")); if (at) o.followup_time = at; else delete o.followup_time; } }
/** Several projects in one breath: kept together in words, because a lead has room for only one size and one address. */
function setProjects(t: string, o: Spoken) {
  const count = t.match(new RegExp(`\\b(${NUM}|couple of)(?: (?:ongoing|running|current|new|live|big|small|more|different|upcoming))* (?:projects|sites)\\b`, "i")), pair = t.match(new RegExp(`\\b(${NUM})(?: ?${SQFT})? and (?:another|the other|the second|other)(?: one| project)?(?: is| was| of)* (${NUM}) ?${SQFT}`, "i"));
  const sizes = [...new Set([...(pair ? [num(pair[1]), num(pair[2])] : []), ...[...t.matchAll(new RegExp(`\\b(${NUM}) ?${SQFT}`, "gi"))].map((m) => num(m[1]))])].filter((n) => n >= 50);
  const n = count ? (/couple/i.test(count[1]) ? 2 : num(count[1])) : pair ? 2 : 0; if (n < 2) return;
  const one = t.match(new RegExp(`\\b((?:i (?:think|believe|guess)|maybe|probably|perhaps|not sure)\\b[^.,;]{0,15})?\\bone of (?:them|these|those|the projects|the sites)\\b[^.,;]{0,25}?\\b(${CITIES.join("|")})\\b`, "i"));
  const area = sizes.map((x) => `${x.toLocaleString("en-IN")} sq ft`), city = one && CITIES.find((c) => c.toLowerCase() === one[2].toLowerCase());
  o.projects_handled = [n !== area.length && `${n} projects`, area.length && area.join(" and "), city && `one ${one![1] ? "probably " : ""}in ${city}`].filter(Boolean).join(", ");
  if (sizes.length > 1) delete o.project_size_sqft;
  if (city) { delete o.city; if (o.site_address === city) delete o.site_address; }
}
function setStage(m: RegExpExecArray, o: Spoken) { const hit = STAGE_WORDS.find(([w]) => new RegExp(`^(?:${w})$`, "i").test(m[1])); if (hit) o.stage = hit[1]; }

const LABELS: [Key, RegExp][] = [
  ["site_name", /\b(?:site name is|site name|site is called|site called|name of the site is|project name is|project name|project is called|project called|(?:i |we )?(?:just )?visited(?: the)?(?: site (?:of|called|at))?|(?:he is |she is )?(?:the )?owner of(?= (?!the site|this|that|a )))(?=\s|$)/gi],
  ["architect_name", /\b(?:(?:the |their |his |an )?architect(?:'s)?(?: name)?(?: is| was)?)\b(?! visit)/gi],
  ["contractor_name", /\b(?:(?:the |their |his |a )?(?:contractor|builder|thekedar)(?:'s)?(?: name)?(?: is| was)?)\b/gi],
  ["contact_name", /\b(?:(?:i |we )?(?:just )?(?:met with|met|spoke (?:to|with)|talked (?:to|with)|called)(?: (?:the )?(?:owner|client|manager|purchase manager|supervisor|site engineer))?|(?:his|her|contact(?: person)?|client|owner|customer)(?:'s)? name(?: is)?|contact person(?: (?:is|was))?|contact(?= (?!number|no\b|person|details?|name|him|her|them|me|us|is|will|was|to|with|again|back|on)[a-z])|owner is|(?:client|customer|manager|supervisor|site engineer) (?:is|was)|name (?:is|was)|name|this is)\b/gi],
  ["company_name", /\b(?:(?:his |her |their )?(?:company|firm)(?: name)?(?: is)?|works (?:at|for|with)|from(?= (?!the |a |an |his |her |today|tomorrow|now|next|us|me|my |instagram|facebook|meta|someone|somewhere)))\b/gi],
  ["contact_phone", /\b(?:(?:mobile|phone|contact|whatsapp)(?: number)?(?: is)?|number is)\b/gi],
  ["landmark", /\b(?:landmark(?: is)?|near(?:by)?(?= (?!future))|opposite|next to)\b/gi],
  ["site_address", /\b(?:(?:site |office )?address(?: is)?|located (?:at|in)|location(?: is)?|(?:in|at)(?= (?:sector|block|phase|plot|house number|dlf|village)\b))/gi],
  ["city", /\bcity (?:name )?is\b|(?<=^|[,.;] ?)city\b/gi],
  ["exact_requirement", /\b(?:(?:his |her |their |exact |the )?requirements?(?: (?:is|are))?(?: (?:of|for))?|(?:he |she |they |and |client )*(?:needs?|wants?|requires?|is looking for|are looking for|looking for|interested in|asked for)(?! to\b))\b/gi],
  ["notes", /\b(?:notes?(?: that)?|remember(?: that)?|also note)\b/gi],
];
const NAME_KEYS = new Set<Key>(["contact_name", "architect_name", "contractor_name", "company_name", "city"]);
/** A name ends where ordinary speech starts again. */
const NAME_END = /\s*(?:[,.;?!]|\b(?:and|who|whose|he|she|they|his|her|their|is|was|are|at|on|for|about|said|says|told|today|yesterday|regarding|again|but|so|because|has|have|had|will|wants?|needs?|works?|there|here|in|i|we)\b)/i;
const NOT_A_NAME = /^(?:the|a|an|him|her|them|his|their|site|today|yesterday|tomorrow|me|us|it|this|that|again|visit|office|number|of|to|with|person|myself|someone|somebody|nobody)$/i;
const TRAIL = /[\s,.;:-]+(?:and|also|then|plus|the|a|an|his|her|their|he|she|they|i|we|so|is|who is|with|in|at|for)?\s*$/i;
const tidy = (s: string) => { let t = s.replace(/^[\s,.;:-]+/, "").replace(/\s+/g, " ").trim(), p; do { p = t; t = (t + " ").replace(TRAIL, "").trim(); } while (t !== p); return t; };
const titled = (s: string): string => s.replace(/(^|\s)([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase());

export function parseVoice(text: string, now = new Date()): Spoken {
  const out: Spoken = { products: [] };
  const t = text.replace(/[’`]/g, "'").replace(/\s+/g, " ").trim();
  if (!t) return out;
  const hits: Hit[] = [];
  for (const [re, fn] of PATTERNS) { re.lastIndex = 0; let m; while ((m = re.exec(t))) { const mm = m; hits.push({ start: m.index, end: m.index + m[0].length, apply: (o) => fn(mm, o, now, t) }); } }
  const free = (s: number, e: number) => !hits.some((h) => h.apply && s < h.end && e > h.start);
  for (const [key, re] of LABELS) { re.lastIndex = 0; let m; while ((m = re.exec(t))) if (free(m.index, m.index + m[0].length)) hits.push({ start: m.index, end: m.index + m[0].length, key }); }
  hits.sort((a, b) => a.start - b.start || b.end - a.end);
  const used: Hit[] = []; for (const h of hits) if (!used.length || h.start >= used[used.length - 1].end) used.push(h);

  let person: string | undefined; // the last person named, for "met Rahul, the contractor"
  used.forEach((h, i) => {
    if (h.apply) { h.apply(out); return; }
    const key = h.key!, raw = t.slice(h.end, used[i + 1]?.start ?? t.length).replace(/^\s*(?:is|are|:)\s+/i, "");
    if (NAME_KEYS.has(key) || key === "site_name") {
      // "site" and place names may contain "at/in"; the words after them are the address
      const joined = raw.replace(/\b([A-Za-z]) and ([A-Za-z])\b/g, "$1 & $2"); // "L and T" is one name
      const end = key === "site_name" ? raw.search(/\s*(?:[,.;?!]|\b(?:and|who|where|today|yesterday|they|he|she|i|we|is|was|in|at|for|on)\b)/i) : joined.search(NAME_END);
      const name = tidy(key === "site_name" ? (end >= 0 ? raw.slice(0, end) : raw) : end >= 0 ? joined.slice(0, end) : joined), rest = end >= 0 ? raw.slice(end) : "";
      if (key === "site_name" && !out.site_address) { const a = rest.match(/^\s*,?\s*(?:in|at)\s+([^,.;?!]+)/i); if (a && !/^(?:the morning|the evening|\d)/i.test(a[1])) out.site_address = tidy(a[1]); }
      const words = name.split(" ").filter(Boolean);
      if (!words.length) { if ((key === "contractor_name" || key === "architect_name") && person && !out[key]) out[key] = person; return; }
      if (NOT_A_NAME.test(words[0]) || words.length > (key === "contact_name" ? 4 : 6)) return;
      if (!out[key as "contact_name"]) out[key as "contact_name"] = titled(name);
      if (key === "contact_name" || key === "architect_name" || key === "contractor_name") person = titled(name);
      return;
    }
    const val = tidy(key === "exact_requirement" ? raw.replace(/\s+(?:around|about|approximately|roughly|with)\s*$/i, "") : raw); if (!val) return;
    if (key === "exact_requirement" && /^(?:(?:the|a|an|our|your|some|more)\s+)?(?:quotation|quote|estimate|time|b ?o ?q|meeting|call|rates?|discount)\b/i.test(val)) return; // an errand, not a material
    if (key === "contact_phone") { const d = val.replace(/\D/g, ""); if (d.length >= 8 && d.length <= 13 && /^[+\d\s-]+/.exec(val)![0].replace(/\D/g, "") === d && !out.contact_phone) out.contact_phone = d; return; }
    if (key === "exact_requirement" || key === "notes") { out[key] = [out[key], val[0].toUpperCase() + val.slice(1)].filter(Boolean).join("; "); return; }
    if (key === "landmark") { if (!out.landmark) out.landmark = titled(val.split(/[,.;]/)[0]); return; }
    if (key === "site_address" && !out.site_address) out.site_address = titled(val.split(/[.;]/)[0]);
  });
  if (!out.city) out.city = CITIES.find((c) => new RegExp(`\\b${c}\\b`, "i").test(t));
  if (out.city && !out.site_address) out.site_address = out.city;
  setProjects(t, out);

  const withoutStage = t.replace(new RegExp(`\\b(?:${ANY_STAGE}) (?:stage|work|is going on|going on|in progress)\\b|\\bstage (?:is )?(?:at )?(?:${ANY_STAGE})\\b`, "gi"), " ");
  for (const [re, p] of PRODUCT_WORDS) if (re.test(withoutStage)) out.products.push(p);

  out.project_type = /\b(residential|villa|bungalow|kothi|farm ?house|apartments?|builder floor)\b/i.test(t) ? "Residential" : /\b(hotel|resort|hospitality|restaurant)\b/i.test(t) ? "Hospitality" : /\b(showroom|retail|mall)\b/i.test(t) ? "Retail"
    : /\b(school|hospital|college|institutional|university)\b/i.test(t) ? "Institutional" : /\b(commercial|office (?:building|complex|tower))\b/i.test(t) ? "Commercial" : undefined;
  out.source = /\b(meta|facebook|instagram|insta) (?:ads?|lead|form)\b|\bfrom (?:facebook|instagram|meta)\b/i.test(t) ? "Meta Ads"
    : /\b(?:architect visit|(?:met|visited|spoke to|spoke with|meeting with) (?:the |an )?architect|architect'?s? office)\b/i.test(t) ? "Architect Visit" : undefined;
  for (const k of Object.keys(out) as (keyof Spoken)[]) if (out[k] === undefined) delete out[k];
  return out;
}

/** Digits for wa.me / tel. Ten digits is an Indian mobile, even one that itself starts with 91. */
export function phoneIntl(phone: string | null | undefined): string | null {
  let d = (phone ?? "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2); else if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return d.length === 10 ? `91${d}` : d.length >= 11 && d.length <= 15 ? d : null;
}
