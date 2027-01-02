// Copies the MediaPipe vision Wasm runtime into public/ so the hand tracking mode
// can load it from the same site (no CDN needed). Runs before `dev` and `build`.
import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const target = join(root, 'public', 'mediapipe', 'wasm');

if (!existsSync(source)) {
  console.log('[copy-mediapipe] @mediapipe/tasks-vision is not installed; skipping Wasm copy.');
  process.exit(0);
}

mkdirSync(target, { recursive: true });
let copied = 0;
for (const name of readdirSync(source)) {
  // Only the vision runtime is used for hand tracking. The mask tracker files are not needed.
  if (!name.startsWith('vision_wasm_')) continue;
  copyFileSync(join(source, name), join(target, name));
  copied += 1;
}
console.log(`[copy-mediapipe] Copied ${copied} Wasm file(s) to public/mediapipe/wasm.`);
