// SPDX-License-Identifier: LGPL-3.0-only
import { Mp3Encoder } from './vendor/lame.js';

export function encodeMp3(channels, sampleRate, report = () => {}) {
  const encoder = new Mp3Encoder(channels.length, sampleRate, 192);
  const length = channels[0].length;
  let peak = 0;
  for (const pcm of channels) {
    for (let i = 0; i < length; i++) {
      const value = Math.abs(pcm[i]);
      if (!Number.isFinite(value)) throw new Error('Обнаружен некорректный аудиосигнал.');
      if (value > peak) peak = value;
    }
  }
  const gain = peak > 0.89125 ? 0.89125 / peak : 1;
  const block = 1152;
  const buffers = channels.map(() => new Int16Array(block));
  const chunks = [];
  for (let start = 0; start < length; start += block) {
    const size = Math.min(block, length - start);
    channels.forEach((pcm, channel) => {
      const buffer = buffers[channel];
      for (let i = 0; i < size; i++) buffer[i] = Math.round(pcm[start + i] * gain * 32767);
    });
    const encoded = encoder.encodeBuffer(buffers[0].subarray(0, size), buffers[1]?.subarray(0, size));
    if (encoded.length) chunks.push(encoded);
    if (start % (64 * block) === 0) report(81 + 18 * start / length);
  }
  const tail = encoder.flush();
  if (tail.length) chunks.push(tail);
  return new Blob(chunks, { type: 'audio/mpeg' });
}
