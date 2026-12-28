import * as ort from "onnxruntime-web/wasm";

ort.env.wasm.wasmPaths = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/";

self.onmessage = async (
  e: MessageEvent<{ model: ArrayBuffer; input: Float32Array; dims: number[]; threads: number }>,
) => {
  const { model, input, dims, threads } = e.data;
  try {
    ort.env.wasm.numThreads = threads;
    const session = await ort.InferenceSession.create(new Uint8Array(model), {
      executionProviders: ["wasm"],
    });
    const out = await session.run({ video: new ort.Tensor("float32", input, dims) });
    const bvp = Float32Array.from(out.bvp.data as Float32Array);
    await session.release();
    self.postMessage({ bvp }, { transfer: [bvp.buffer] });
  } catch (err) {
    self.postMessage({ error: err instanceof Error ? err.message : "ort_error" });
  }
};
