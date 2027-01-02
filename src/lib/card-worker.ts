import * as ort from "onnxruntime-web/wasm";
import engine from "../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm?url";
import loader from "../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs?url";
import { readPhoto, type Model, type Pic } from "./card-ocr";

// Its own thread, so the screen never freezes while a card is read.
ort.env.wasm.numThreads = 1; ort.env.wasm.wasmPaths = { wasm: engine, mjs: loader };
const load = async (name: string): Promise<Model> => { const s = await ort.InferenceSession.create(`/card-reader/${name}.onnx`, { executionProviders: ["wasm"] }); return async (x, size) => { const a = (await s.run({ [s.inputNames[0]]: new ort.Tensor("float32", x, size) }))[s.outputNames[0]]; return { data: a.data as Float32Array, dims: a.dims }; }; };
let models: Promise<[Model, Model]> | null = null;
const ready = () => (models ??= Promise.all([load("find"), load("read")]).catch((e) => { models = null; throw e; }));
self.onmessage = async (e: MessageEvent<{ id: number; pic?: Pic }>) => {
  const { id, pic } = e.data;
  try { const [find, read] = await ready(); postMessage({ id, ready: true }); if (pic) postMessage({ id, lines: await readPhoto(pic, find, read, (part) => postMessage({ id, part })) }); }
  catch (x: any) { postMessage({ id, error: String(x?.message ?? x) }); }
};
