import { expect, it } from "vitest";
import { boxes, lift } from "./card-ocr";
import { LETTERS } from "./card-letters";

it("finds the two lines marked on the map, grown a little, in photo pixels", () => {
  const w = 128, h = 64, m = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x >= 20 && x < 100 && ((y >= 10 && y < 18) || (y >= 40 && y < 48))) m[y * w + x] = 0.9;
  const b = boxes(m, w, h, 2, 2); expect(b).toHaveLength(2); const [tl, , br] = b[0]; expect(tl[0]).toBeGreaterThan(20); expect(tl[0]).toBeLessThan(40); expect(br[0]).toBeGreaterThan(200); expect(br[1] - tl[1]).toBeGreaterThan(18); expect(br[1] - tl[1]).toBeLessThan(50);
});
it("lifts a part of the photo, and turns it over when asked", () => {
  const d = new Uint8ClampedArray(8 * 4 * 4).fill(255); for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) d.set([0, 0, 0, 255], (y * 8 + x) * 4);
  const pic = { data: d, width: 8, height: 4 }, all: [number, number][] = [[0, 0], [8, 0], [8, 4], [0, 4]], a = lift(pic, all, 8, 4), b = lift(pic, all, 8, 4, true); expect([a[0], a[7], b[0], b[7]]).toEqual([-1, 1, 1, -1]);
});
it("knows digits, letters, @ and the space", () => { const s = LETTERS.map(([, c]) => c).join(""); for (const c of "0123456789abcxyzABCXYZ@.+- ") expect(s).toContain(c); });
