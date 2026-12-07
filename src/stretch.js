// SPDX-License-Identifier: GPL-2.0-only
import { RubberBandInterface, RubberBandOption as Options } from './vendor/rubberband.js';
import { pitchRatio } from './audio-settings.js';

const BLOCK = 4096;
const flags = Options.RubberBandOptionProcessOffline | Options.RubberBandOptionEngineFiner |
  Options.RubberBandOptionThreadingNever | Options.RubberBandOptionChannelsTogether |
  Options.RubberBandOptionFormantPreserved;

// One study pass followed by one processing pass. Only block-sized PCM buffers enter WASM.
export async function pitchShift(compile, channels, rate, steps, report = () => {}) {
  const ratio = pitchRatio(steps);
  if (steps === 0) return channels;
  const engine = await RubberBandInterface.initialize(await compile());
  const length = channels[0].length;
  const output = channels.map(() => new Float32Array(length));
  const state = engine.rubberband_new(rate, channels.length, flags, 1, ratio);
  if (!state) throw new Error('Не удалось запустить аудиодвижок.');
  const allocations = [];
  function alloc(size) {
    const ptr = engine.malloc(size);
    if (!ptr) throw new Error('Не хватило памяти для обработки файла.');
    allocations.push(ptr);
    return ptr;
  }
  try {
    const table = alloc(4 * channels.length);
    const buffers = channels.map((_, i) => {
      const ptr = alloc(BLOCK * 4);
      engine.memWritePtr(table + 4 * i, ptr);
      return ptr;
    });
    engine.rubberband_set_expected_input_duration(state, length);
    engine.rubberband_set_max_process_size(state, BLOCK);
    let written = 0;
    for (const [pass, run] of [[0, 'rubberband_study'], [1, 'rubberband_process']]) {
      for (let start = 0; start < length; start += BLOCK) {
        const end = Math.min(start + BLOCK, length);
        channels.forEach((pcm, i) => engine.memWrite(buffers[i], pcm.subarray(start, end)));
        engine[run](state, table, end - start, Number(end === length));
        if (pass === 1) {
          let ready;
          while ((ready = engine.rubberband_available(state)) > 0) {
            const got = engine.rubberband_retrieve(state, table, Math.min(ready, BLOCK));
            if (!got) throw new Error('Не удалось получить обработанные отсчёты.');
            const copy = Math.min(got, length - written);
            if (copy > 0) output.forEach((pcm, i) => pcm.set(engine.memReadF32(buffers[i], copy), written));
            written += got;
          }
        }
        if (start % (16 * BLOCK) === 0 || end === length) {
          report(pass === 0 ? 8 + 22 * end / length : 30 + 50 * end / length);
        }
      }
    }
    // Tiny tail differences are trimmed or zero-padded, never stretched.
    if (Math.abs(length - written) > rate / 10) throw new Error('Длительность результата не совпала.');
    return output;
  } finally {
    engine.rubberband_delete(state);
    allocations.forEach(ptr => engine.free(ptr));
  }
}
