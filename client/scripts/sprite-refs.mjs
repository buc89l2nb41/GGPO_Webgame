// Prints every sprite file that SpriteSystem.ts loads, one per line (relative to public/sprites).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const source = readFileSync(
  fileURLToPath(new URL('../src/game/engine/SpriteSystem.ts', import.meta.url)),
  'utf8',
);
const start = source.indexOf('> = {', source.indexOf('const ANIMATION_CONFIG')) + 4;
const end = source.indexOf('\n};', start) + 2;
const config = new Function(`return (${source.slice(start, end).replace(/CharacterState\.\w+/g, '0')});`)();

const pad = (n) => String(n).padStart(2, '0');
const files = new Set();
for (const c of Object.values(config)) {
  const first = c.startFrame ?? 0;
  const indices = c.frameIndices ?? Array.from({ length: c.frameCount }, (_, i) => first + i);
  indices.forEach((i) => files.add(`${c.folder}/${c.folder}_${pad(i)}.png`));
  if (c.activeFrameFile) files.add(`${c.folder}/${c.activeFrameFile}`);
  if (c.startupFrameFile) files.add(`${c.startupFrameFolder ?? c.folder}/${c.startupFrameFile}`);
  if (c.recoveryFrameFile) files.add(`${c.recoveryFrameFolder ?? c.folder}/${c.recoveryFrameFile}`);
  const recoveryFolder = c.recoveryFrameFolder ?? c.folder;
  (c.recoveryFrameIndices ?? []).forEach((i) => files.add(`${recoveryFolder}/${recoveryFolder}_${pad(i)}.png`));
  const startupFolder = c.startupFrameFolder ?? c.folder;
  (c.startupFrameIndices ?? []).forEach((i) => files.add(`${startupFolder}/${startupFolder}_${pad(i)}.png`));
}
console.log([...files].sort().join('\n'));
