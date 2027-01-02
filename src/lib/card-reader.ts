import type { Pic } from "./card-ocr";
import type { Line } from "./card-parse";

// One reader for the whole app, started when it is first needed and let go after two quiet minutes, so the phone gets its memory back.
let worker: Worker | null = null, n = 0, idle: ReturnType<typeof setTimeout> | undefined;
const waiting = new Map<number, { say: (part: number) => void; done: (l: Line[]) => void; fail: (e: Error) => void }>();
const stop = (why?: Error) => { worker?.terminate(); worker = null; waiting.forEach((w) => w.fail(why ?? new Error("stopped"))); waiting.clear(); };
function reader() {
  clearTimeout(idle);
  if (!worker) {
    worker = new Worker(new URL("./card-worker.ts", import.meta.url), { type: "module" });
    worker.onerror = (e) => stop(new Error(e.message || "The card reader didn't start"));
    worker.onmessage = ({ data: m }) => { const w = waiting.get(m.id); if (!w) return; if (m.part != null) w.say(m.part); if (m.lines || m.error) { waiting.delete(m.id); if (!waiting.size) idle = setTimeout(stop, 120_000); if (m.error) w.fail(new Error(m.error)); else w.done(m.lines); } };
  }
  return worker;
}
/** Fetches the reader while the photo is being taken. */
export const warmReader = () => { try { reader().postMessage({ id: 0 }); idle = setTimeout(() => !waiting.size && stop(), 180_000); } catch { /* it is tried again with the photo */ } };

async function toPic(file: Blob): Promise<Pic> {
  const url = URL.createObjectURL(file), img = new Image();
  try {
    await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error("This photo can't be opened")); img.src = url; });
    const k = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas"); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
    const g = c.getContext("2d", { willReadFrequently: true })!; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); const d = g.getImageData(0, 0, c.width, c.height); c.width = c.height = 0;
    return { data: d.data, width: d.width, height: d.height };
  } finally { URL.revokeObjectURL(url); }
}
export async function readCardPhoto(file: Blob, say: (part: number) => void): Promise<Line[]> {
  const pic = await toPic(file), id = ++n;
  return new Promise<Line[]>((done, fail) => {
    const late = setTimeout(() => stop(new Error("It took too long")), 120_000), end = <T,>(f: (x: T) => void) => (x: T) => { clearTimeout(late); f(x); };
    waiting.set(id, { say, done: end(done), fail: end(fail) }); reader().postMessage({ id, pic }, [pic.data.buffer]);
  });
}
