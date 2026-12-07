import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';

// Ship corresponding upstream sources alongside the distributed binaries on Pages.
const archives = [
  ['rubberband-wasm-3.3.0.tar.gz', 'https://codeload.github.com/Daninet/rubberband-wasm/tar.gz/ecb2028a6af90804e79d91f72973f460c6d3c77b', 'bab46de86694f45dc21a91e8db0869afa70074963c68c57e70759758b1d2dc22'],
  ['rubberband-3.3.0.tar.gz', 'https://codeload.github.com/breakfastquay/rubberband/tar.gz/refs/tags/v3.3.0', '2bb837fe00932442ca90e185af8a468f7591df0c002b4a9e27a1bced1563ac84'],
  ['lamejs-1.2.7.tar.gz', 'https://codeload.github.com/shijinyu/lamejs/tar.gz/1fb0ef5fa177413107e2e107d054a9b994e3f79c', 'af8f08f0ff9a13777f2ffff737b48e40019b53a4b21db270dd62e829574e2b83'],
];
const out = new URL('../public/source/', import.meta.url);
await mkdir(out, { recursive: true });
for (const [filename, url, hash] of archives) {
  const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`Failed to download ${filename}: ${response.status}`);
  const data = Buffer.from(await response.arrayBuffer());
  if (createHash('sha256').update(data).digest('hex') !== hash) throw new Error(`Unexpected checksum for ${filename}`);
  await writeFile(new URL(filename, out), data);
}
