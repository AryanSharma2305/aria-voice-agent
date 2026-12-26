// The browser needs the voice-detection model as plain files it can download.
// They ship inside node_modules, so copy them to /public before dev and build.
import { copyFileSync, mkdirSync } from "node:fs";

const out = "public/vad";
mkdirSync(out, { recursive: true });
const files = [
  "node_modules/@ricky0123/vad-web/dist/vad.worklet.bundle.min.js",
  "node_modules/@ricky0123/vad-web/dist/silero_vad_v5.onnx",
  "node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm",
  "node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs",
];
for (const f of files) copyFileSync(f, `${out}/${f.split("/").pop()}`);
console.log(`Copied ${files.length} voice-detection files to ${out}`);
