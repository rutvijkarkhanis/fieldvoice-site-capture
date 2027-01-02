/* Finds and reads the text on a photo of a card, on the phone. Nothing is sent anywhere. Two small models do the seeing: one marks where
   text is, the other reads each marked line. This file is the arithmetic around them; the models run in card-worker.ts. */
import { LETTERS } from "./card-letters";
import type { Line } from "./card-parse";

export type Pic = { data: Uint8ClampedArray; width: number; height: number };
type P = [number, number];
/** Gives a model a picture (values, and its size) and returns its answer. */
export type Model = (x: Float32Array, size: [number, number, number, number]) => Promise<{ data: Float32Array; dims: readonly number[] }>;
const H = 48; // the reading model takes lines 48 high

/** The part of the photo inside four corners (top left, top right, bottom right, bottom left), straightened, as values from -1 to 1 in layers. */
export function lift(pic: Pic, [a, b, c, d]: P[], w: number, h: number, flip = false): Float32Array {
  const out = new Float32Array(3 * w * h), { data, width, height } = pic, n = w * h, steps = Math.max(1, Math.min(3, Math.round(Math.hypot(d[0] - a[0], d[1] - a[1]) / h)));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = flip ? (h - 1 - y) * w + (w - 1 - x) : y * w + x; let r = 0, g = 0, bl = 0;
    for (let k = 0; k < steps * steps; k++) { // averages when the photo has more detail than is needed
      const u = (x + ((k % steps) + 0.5) / steps) / w, v = (y + (Math.floor(k / steps) + 0.5) / steps) / h;
      const sx = (a[0] * (1 - u) + b[0] * u) * (1 - v) + (d[0] * (1 - u) + c[0] * u) * v - 0.5, sy = (a[1] * (1 - u) + b[1] * u) * (1 - v) + (d[1] * (1 - u) + c[1] * u) * v - 0.5;
      const x0 = Math.min(width - 1, Math.max(0, Math.floor(sx))), y0 = Math.min(height - 1, Math.max(0, Math.floor(sy))), x1 = Math.min(width - 1, x0 + 1), y1 = Math.min(height - 1, y0 + 1), fx = Math.min(1, Math.max(0, sx - x0)), fy = Math.min(1, Math.max(0, sy - y0));
      const i = (y0 * width + x0) * 4, j = (y0 * width + x1) * 4, p = (y1 * width + x0) * 4, q = (y1 * width + x1) * 4, A = (1 - fx) * (1 - fy), B = fx * (1 - fy), C = (1 - fx) * fy, E = fx * fy;
      r += data[i] * A + data[j] * B + data[p] * C + data[q] * E; g += data[i + 1] * A + data[j + 1] * B + data[p + 1] * C + data[q + 1] * E; bl += data[i + 2] * A + data[j + 2] * B + data[p + 2] * C + data[q + 2] * E;
    }
    const s = steps * steps * 127.5; out[o] = bl / s - 1; out[n + o] = g / s - 1; out[2 * n + o] = r / s - 1; // the models were taught blue first
  }
  return out;
}

/** The tightest tilted box around some points. */
function tightBox(pts: P[]): { c: P; u: P; w: number; h: number } | null {
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cross = (o: P, a: P, b: P) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (s: P[]) => { const h: P[] = []; for (const p of s) { while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); } h.pop(); return h; };
  const hull = [...half(pts), ...half([...pts].reverse())]; if (hull.length < 3) return null;
  let best: { c: P; u: P; w: number; h: number } | null = null, area = Infinity;
  for (let i = 0; i < hull.length; i++) {
    const p = hull[i], q = hull[(i + 1) % hull.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; let u: P = [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; if (Math.abs(u[0]) < Math.abs(u[1])) u = [-u[1], u[0]]; if (u[0] < 0) u = [-u[0], -u[1]];
    let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity; for (const [x, y] of hull) { const s = x * u[0] + y * u[1], t = -x * u[1] + y * u[0]; a = Math.min(a, s); b = Math.max(b, s); c = Math.min(c, t); d = Math.max(d, t); }
    if ((b - a) * (d - c) < area) { area = (b - a) * (d - c); const s = (a + b) / 2, t = (c + d) / 2; best = { c: [s * u[0] - t * u[1], s * u[1] + t * u[0]], u, w: b - a, h: d - c }; }
  }
  return best;
}

/** From the first model's map (how much each point looks like text) to boxes on the photo. */
export function boxes(map: Float32Array, w: number, h: number, sx: number, sy: number): P[][] {
  const on = new Uint8Array(w * h), out: P[][] = []; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (map[y * w + x] > 0.3) { on[y * w + x] = 1; if (x + 1 < w) on[y * w + x + 1] ||= 1; if (y + 1 < h) on[(y + 1) * w + x] ||= 1; }
  const stack: number[] = [];
  for (let s = 0; s < on.length; s++) if (on[s] === 1) {
    const edge: P[] = []; let sum = 0, n = 0; stack.push(s); on[s] = 2;
    while (stack.length) { const i = stack.pop()!, x = i % w, y = (i / w) | 0; let inner = true; sum += map[i]; n++; for (const [X, Y] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1], [x + 1, y + 1], [x - 1, y - 1], [x + 1, y - 1], [x - 1, y + 1]]) { if (X < 0 || Y < 0 || X >= w || Y >= h || !on[Y * w + X]) { inner = false; continue; } const j = Y * w + X; if (on[j] === 1) { on[j] = 2; stack.push(j); } } if (!inner) edge.push([x, y]); }
    if (n < 12 || sum / n < 0.5) continue; const b = tightBox(edge); if (!b || Math.min(b.w, b.h) < 3) continue;
    const grow = ((b.w + 1) * (b.h + 1) * 1.6) / (2 * (b.w + b.h + 2)), W = b.w / 2 + grow, K = b.h / 2 + grow, v: P = [-b.u[1], b.u[0]];
    out.push(([[-W, -K], [W, -K], [W, K], [-W, K]] as P[]).map(([p, q]) => [(b.c[0] + p * b.u[0] + q * v[0] + 0.5) * sx, (b.c[1] + p * b.u[1] + q * v[1] + 0.5) * sy]));
  }
  return out;
}

const len = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** The second model's answer for one line, as text. Gaps are checked on the picture itself, because the model often forgets spaces. */
export function spell(ans: { data: Float32Array; dims: readonly number[] }, row: number, strip: Float32Array, w: number, full: number): { text: string; sure: number } {
  const [, T, K] = ans.dims, at = row * T * K, got: { ch: string; x: number }[] = []; let last = 0, sum = 0;
  for (let t = 0; t < T; t++) { let best = 0, p = ans.data[at + t * K]; for (const [i] of LETTERS) { const v = ans.data[at + t * K + i]; if (v > p) { p = v; best = i; } } if (best && best !== last) { got.push({ ch: NAMES_OF.get(best)!, x: ((t + 0.5) * full) / T }); sum += p; } last = best; }
  const n = w * H, grey = new Float32Array(n); let lo = 9, hi = -9; for (let i = 0; i < n; i++) { const g = (strip[i] + strip[n + i] * 2 + strip[2 * n + i]) / 4; grey[i] = g; lo = Math.min(lo, g); hi = Math.max(hi, g); }
  const mid = (lo + hi) / 2; let dark = 0; for (let i = 0; i < n; i++) if (grey[i] < mid) dark++; const ink = (g: number) => (dark > n / 2 ? g > mid : g < mid), gaps: number[] = [];
  for (let x = 0, from = 0; x <= w; x++) { let c = 0; if (x < w) for (let y = 4; y < H - 4; y++) if (ink(grey[y * w + x])) c++; if (x === w || c >= 2) { if (x - from >= 12 && from > 0 && x < w) gaps.push((x + from) / 2); from = x + 1; } }
  let text = ""; got.forEach((g, i) => { const b = got[i - 1]; if (b && g.ch !== " " && b.ch !== " " && gaps.some((m) => m > b.x && m < g.x)) text += " "; text += g.ch; });
  return { text: text.replace(/\s+/g, " ").trim(), sure: got.length ? sum / got.length : 0 };
}
const NAMES_OF = new Map(LETTERS);

const turned = (p: Pic): Pic => { const o = new Uint8ClampedArray(p.data.length), a = new Uint32Array(p.data.buffer, p.data.byteOffset, p.width * p.height), b = new Uint32Array(o.buffer); for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) b[x * p.height + (p.height - 1 - y)] = a[y * p.width + x]; return { data: o, width: p.height, height: p.width }; };

export async function readPhoto(pic: Pic, find: Model, read: Model, say: (part: number) => void = () => {}): Promise<Line[]> {
  const look = async (p: Pic) => { const k = Math.min(1, 1280 / Math.max(p.width, p.height)) * Math.max(1, 640 / Math.min(p.width, p.height)), w = Math.max(32, Math.round((p.width * k) / 32) * 32), h = Math.max(32, Math.round((p.height * k) / 32) * 32); const a = await find(lift(p, [[0, 0], [p.width, 0], [p.width, p.height], [0, p.height]], w, h), [1, 3, h, w]); return boxes(a.data, w, h, p.width / w, p.height / h); };
  const line = async (p: Pic, b: P[], flip: boolean) => { const w = Math.max(16, Math.min(1600, Math.ceil((H * Math.max(len(b[0], b[1]), len(b[3], b[2]))) / Math.max(1, (len(b[0], b[3]) + len(b[1], b[2])) / 2)))), full = Math.max(320, Math.ceil(w / 8) * 8), s = lift(p, b, w, H, flip), x = new Float32Array(3 * full * H); for (let c = 0; c < 3; c++) for (let y = 0; y < H; y++) x.set(s.subarray((c * H + y) * w, (c * H + y + 1) * w), (c * H + y) * full); return spell(await read(x, [1, 3, H, full]), 0, s, w, full); };
  let found = await look(pic); say(0.25);
  const wide = (b: P[]) => len(b[0], b[1]) / Math.max(1, len(b[1], b[2])), upright = found.filter((b) => wide(b) < 0.67).length; if (upright > found.length / 2 && upright > 2) { pic = turned(pic); found = await look(pic); } // the card lies on its side
  const edge = found.filter((b) => wide(b) < 0.4 && len(b[0], b[1]) > 8).slice(0, 8); // printed sideways along the edge of the card
  found = found.filter((b) => wide(b) >= 0.67 && len(b[1], b[2]) > 8).slice(0, 80);
  // upside down? a few long lines tell
  const long = [...found].sort((a, b) => wide(b) - wide(a)).slice(0, 4); let up = 0, down = 0; for (const b of long) { const r = await line(pic, b, false); up += r.sure; if (r.sure < 0.9) down += (await line(pic, b, true)).sure; else down += 0.5; }
  const flip = long.length > 0 && down > up + 0.05 * long.length, out: Line[] = [], W = pic.width, K = pic.height;
  found.sort((a, b) => a[0][1] - b[0][1]);
  for (const [i, b] of found.entries()) { const r = await line(pic, b, flip), xs = b.map((p) => p[0]), ys = b.map((p) => p[1]); say(0.3 + (0.7 * (i + 1)) / found.length); if (!r.text || r.sure < 0.5) continue; const box = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }; out.push({ ...r, ...(flip ? { x0: W - box.x1, x1: W - box.x0, y0: K - box.y1, y1: K - box.y0 } : box) }); }
  for (const [a, b, c, d] of edge) { const r = await line(pic, [d, a, b, c], false), q = r.sure < 0.9 ? await line(pic, [d, a, b, c], true) : r, t = q.sure > r.sure ? q : r; if (t.sure > 0.8 && t.text.length > 3) { const x = Math.min(a[0], d[0]), y = Math.min(a[1], b[1]); out.push({ ...t, x0: x, y0: y, x1: x + len(a, d), y1: y + len(a, b) }); } }
  return out.sort((a, b) => { const same = Math.abs(a.y0 + a.y1 - b.y0 - b.y1) < (a.y1 - a.y0); return same ? a.x0 - b.x0 : a.y0 + a.y1 - b.y0 - b.y1; });
}
