// SPDX-License-Identifier: GPL-2.0-only
import { pitchShift } from './stretch.js';

self.onmessage = async ({ data: { channels, sampleRate, steps } }) => {
  try {
    const load = async () => {
      const response = await fetch(new URL('./vendor/rubberband.wasm', import.meta.url));
      if (!response.ok) throw new Error('Не удалось загрузить аудиодвижок. Обновите страницу.');
      return WebAssembly.compile(await response.arrayBuffer());
    };
    const pcm = await pitchShift(load, channels, sampleRate, steps,
      percent => self.postMessage({ type: 'progress', percent }));
    self.postMessage({ type: 'pcm', channels: pcm }, pcm.map(c => c.buffer));
  } catch (error) {
    self.postMessage({ type: 'error', message: error.message });
  }
};
