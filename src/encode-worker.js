// SPDX-License-Identifier: LGPL-3.0-only
import { encodeMp3 } from './mp3.js';

self.onmessage = ({ data: { channels, sampleRate } }) => {
  try {
    const blob = encodeMp3(channels, sampleRate, percent => self.postMessage({ type: 'progress', percent }));
    self.postMessage({ type: 'mp3', blob });
  } catch (error) {
    self.postMessage({ type: 'error', message: error.message });
  }
};
