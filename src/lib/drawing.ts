/** Architect's perspective drawings of buildings, worked out from real boxes in space. Pure geometry: returns SVG path strings. */
type P = [number, number, number];
export type Box = { x: number; z: number; w: number; d: number; y?: number; h: number; floors: number; bays: number; lit?: number; /** share of the height that is built; the rest is only outlined */ built?: number; faint?: boolean };
export type Face = { glass: string; lines: string; edge: string; lit: string; warm: string; plan: string; side: boolean; faint?: boolean };
export type Scene = { faces: Face[]; box: [number, number, number, number]; ground: number };

const hash = (a: number, b: number, c: number) => { const s = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return s - Math.floor(s); };

export function draw(boxes: Box[], o: { yaw: number; dist: number; eye: number }): Scene {
  const c = Math.cos(o.yaw), s = Math.sin(o.yaw), F = 1000, min = [1e9, 1e9], max = [-1e9, -1e9];
  const view = ([x, y, z]: P): P => [x * c - z * s, y - o.eye, x * s + z * c + o.dist];
  const at = (p: P, count = true): string => { const [x, y, z] = view(p), a = (F * x) / z, b = (-F * y) / z; if (count) { min[0] = Math.min(min[0], a); max[0] = Math.max(max[0], a); min[1] = Math.min(min[1], b); max[1] = Math.max(max[1], b); } return `${a.toFixed(1)} ${b.toFixed(1)}`; };
  const faces: Face[] = [];
  [...boxes].sort((a, b) => view([b.x, 0, b.z])[2] - view([a.x, 0, a.z])[2]).forEach((b, n) => {
    const y0 = b.y ?? 0, [x0, x1, z0, z1] = [b.x - b.w / 2, b.x + b.w / 2, b.z - b.d / 2, b.z + b.d / 2], built = b.built ?? 1, top = Math.round(b.floors * built);
    const sides: [[number, number], [number, number], boolean][] = [[[x0, z0], [x1, z0], false], [[x0, z1], [x0, z0], true], [[x1, z0], [x1, z1], true]];
    sides.forEach(([p, q, side], k) => {
      const a = view([p[0], 0, p[1]]), e = view([q[0], 0, q[1]]);
      if (a[0] / a[2] >= e[0] / e[2]) return; // turned away from the eye
      const bays = side ? Math.max(1, Math.round((b.bays * b.d) / b.w)) : b.bays;
      const pt = (u: number, f: number): P => [p[0] + ((q[0] - p[0]) * u) / bays, y0 + (b.h * f) / b.floors, p[1] + ((q[1] - p[1]) * u) / bays];
      const quad = (u0: number, u1: number, f0: number, f1: number) => `M${at(pt(u0, f0), !b.faint)}L${at(pt(u1, f0), !b.faint)}L${at(pt(u1, f1), !b.faint)}L${at(pt(u0, f1), !b.faint)}Z`;
      const line = (u0: number, f0: number, u1: number, f1: number) => `M${at(pt(u0, f0), !b.faint)}L${at(pt(u1, f1), !b.faint)}`;
      let lines = "", lit = "", warm = "", plan = "";
      for (let f = 1; f < top; f++) lines += line(0, f, bays, f);
      for (let u = 1; u < bays; u++) if (top) lines += line(u, 0, u, top);
      if (b.lit) for (let f = 0; f < top; f++) for (let u = 0; u < bays; u++) {
        const r = hash(u + k * 31, f, n + 1), on = f < b.lit * b.floors ? r < 0.8 : r < 0.03;
        if (on) { const w = quad(u + 0.1, u + 0.9, f + 0.14, f + 0.84); if (hash(f, u + k * 17, n + 5) < 0.55) lit += w; else warm += w; }
      }
      if (top < b.floors) { plan = quad(0, bays, top, b.floors); for (let f = top + 1; f < b.floors; f++) plan += line(0, f, bays, f); }
      faces.push({ glass: top ? quad(0, bays, 0, top) : "", edge: top ? quad(0, bays, 0, top) : "", lines, lit, warm, plan, side, faint: b.faint });
    });
  });
  return { faces, box: [min[0], min[1], max[0] - min[0], max[1] - min[1]], ground: (F * o.eye) / o.dist };
}

/** The day's drawing: two towers joined by sky bridges. `lit` is the share of today's people already reached. */
export const towers = (lit: number) => draw([
  ...[-96, -66, -44, 52, 78, 104].map((x, i): Box => ({ x, z: 90 + (i % 3) * 22, w: 16 + (i % 2) * 8, d: 16, h: [46, 70, 38, 58, 84, 44][i], floors: [12, 18, 10, 15, 22, 11][i], bays: 4, faint: true })),
  { x: -13, z: 0, w: 17, d: 17, h: 104, floors: 32, bays: 7, lit }, { x: 15, z: 6, w: 17, d: 17, h: 84, floors: 26, bays: 7, lit },
  { x: 1, z: 2, w: 12, d: 7, y: 42, h: 6.5, floors: 2, bays: 5, lit: lit > 0.45 ? 1 : 0 }, { x: 1, z: 2, w: 12, d: 7, y: 68, h: 6.5, floors: 2, bays: 5, lit: lit > 0.75 ? 1 : 0 },
  { x: 1, z: -2, w: 58, d: 26, h: 7, floors: 2, bays: 18, lit: lit > 0 ? 1 : 0 },
], { yaw: 0.5, dist: 120, eye: 7 });

const STAGE_BUILT: Record<string, [number, number]> = { Excavation: [0, 0], Foundation: [0.08, 0], "RCC Structure": [0.5, 0], Brickwork: [0.75, 0], Plaster: [1, 0], Waterproofing: [1, 0], "Electrical Rough-In": [1, 0.15], "Plumbing Rough-In": [1, 0.15], Flooring: [1, 0.3], Ceiling: [1, 0.4], Painting: [1, 0.5], "Interior Fit-Out": [1, 0.7], "Façade Installation": [1, 0.8], "Final Finishing": [1, 0.9], Handover: [1, 1] };
/** One lead's building: as tall as its floors, built as far as its stage. Nothing known yet: an outline. */
export function site(stage?: string | null, floors?: number | null) {
  const n = Math.min(40, Math.max(3, floors || 6)), [built, lit] = STAGE_BUILT[stage ?? ""] ?? [0, 0], h = n * 3.4, w = n > 12 ? 20 : n > 5 ? 22 : 14;
  // A house is not a squat tower: main block, lower wing with a terrace, taller stair core.
  if (n <= 5) return draw([{ x: 0, z: 0, w, d: 11, h, floors: n, bays: 5, built, lit }, { x: 11.5, z: 1, w: 9, d: 9, h: Math.max(3.4, h - 3.4 * Math.ceil(n / 2)), floors: Math.max(1, n - Math.ceil(n / 2)), bays: 4, built, lit }, { x: -8.5, z: 2, w: 3, d: 5, h: h + 2.4, floors: n, bays: 1, built, lit }], { yaw: 0.5, dist: 46, eye: 4 });
  return draw([{ x: 0, z: 0, w, d: w * 0.8, h, floors: n, bays: n > 12 ? 7 : 8, built, lit }, { x: w * 0.72, z: 3, w: w * 0.5, d: w * 0.6, h: Math.max(3.4, h * 0.6), floors: Math.max(1, Math.round(n * 0.6)), bays: 4, built, lit }], { yaw: 0.55, dist: Math.max(70, h * 1.7), eye: 5 });
}
