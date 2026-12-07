import { cp, mkdir, writeFile } from 'node:fs/promises';

const output = new URL('../public/', import.meta.url);
const vendor = new URL('vendor/', output);
await mkdir(vendor, { recursive: true });
await cp(new URL('../src/', import.meta.url), output, { recursive: true });
const files = {
  'rubberband-wasm/dist/index.esm.js': 'rubberband.js',
  'rubberband-wasm/dist/rubberband.wasm': 'rubberband.wasm',
  'rubberband-wasm/LICENSE': 'rubberband-COPYING.txt',
  '@breezystack/lamejs/dist/lamejs.js': 'lame.js',
  '@breezystack/lamejs/LICENSE': 'lame-NOTICE.txt',
};
for (const [source, target] of Object.entries(files)) {
  await cp(new URL(`../node_modules/${source}`, import.meta.url), new URL(target, vendor));
}
await writeFile(new URL('.nojekyll', output), '');
await mkdir(new URL('licenses/', output), { recursive: true });
await cp(new URL('../LICENSES/', import.meta.url), new URL('licenses/', output), { recursive: true });
await cp(new URL('../LICENSE', import.meta.url), new URL('licenses/MIT.txt', output));
if (process.argv.includes('--with-sources')) await import('./collect-sources.mjs');
