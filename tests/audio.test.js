import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { SAMPLE_RATE, pitchRatio, formatTime, outputName } from '../public/audio-settings.js';
import { pitchShift } from '../public/stretch.js';
import { encodeMp3 } from '../public/mp3.js';

const rate = SAMPLE_RATE;
let module;
const compile = async () => module ??= await WebAssembly.compile(
  await readFile(new URL('../public/vendor/rubberband.wasm', import.meta.url)));
const sine = (hz, length) => Float32Array.from({ length }, (_, i) => .4 * Math.sin(2 * Math.PI * hz * i / rate));
function estimateHz(pcm) {
  const left = Math.floor(pcm.length / 4);
  const right = Math.floor(pcm.length * 3 / 4);
  let first = 0, last = 0, crossings = 0;
  for (let i = left; i < right; i++) {
    if (pcm[i - 1] <= 0 && pcm[i] > 0) {
      const at = i - pcm[i] / (pcm[i] - pcm[i - 1]);
      if (!crossings) first = at;
      last = at;
      crossings++;
    }
  }
  return (crossings - 1) * rate / (last - first);
}

test('step scale, display and download name', () => {
  assert.equal(pitchRatio(0), 1);
  assert.equal(pitchRatio(6), Math.SQRT2);
  assert.throws(() => pitchRatio(12), RangeError);
  assert.throws(() => pitchRatio(0.5), RangeError);
  assert.equal(formatTime(141.3), '2:21');
  assert.equal(outputName('Каравелла.MP3', -2), 'Каравелла — −2 пт.mp3');
});

for (const [steps, count] of [[-2, 1], [2, 2]]) {
  test(`shift ${steps} semitones, keep PCM duration and ${count} channel(s)`, async () => {
    const length = rate + 123;
    const tones = [440, 523.25].slice(0, count);
    const input = tones.map(hz => sine(hz, length));
    const progress = [];
    const shifted = await pitchShift(compile, input, rate, steps, value => progress.push(value));
    assert.equal(shifted.length, count);
    assert.equal(progress.at(-1), 80);
    for (const [i, pcm] of shifted.entries()) {
      assert.equal(pcm.length, length);
      assert.ok(pcm.every(Number.isFinite));
      const expected = tones[i] * pitchRatio(steps);
      assert.ok(Math.abs(estimateHz(pcm) - expected) < 3, `expected ${expected} Hz, got ${estimateHz(pcm)}`);
    }
    const mp3 = encodeMp3(shifted, rate);
    const bytes = new Uint8Array(await mp3.arrayBuffer());
    assert.equal(mp3.type, 'audio/mpeg');
    assert.ok(bytes.length > 20000);
    assert.equal(bytes[0], 255);
    assert.equal(bytes[1] & 224, 224);
  });
}
