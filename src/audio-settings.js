export const SAMPLE_RATE = 44100;
export const MAX_SECONDS = 300;
export const MAX_BYTES = 20 * 1024 * 1024;
export const MAX_STEPS = 6;

export function pitchRatio(steps) {
  if (!Number.isInteger(steps) || Math.abs(steps) > MAX_STEPS) {
    throw new RangeError('Недопустимый сдвиг тональности.');
  }
  return 2 ** (steps / 12);
}

export function signedSteps(steps) {
  return steps < 0 ? `−${-steps}` : steps > 0 ? `+${steps}` : '0';
}

export function outputName(name, steps) {
  const base = name.replace(/\.mp3$/i, '').trim() || 'Аудио';
  return `${base} — ${signedSteps(steps)} пт.mp3`;
}

export function formatTime(seconds) {
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
