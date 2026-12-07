import { SAMPLE_RATE, MAX_SECONDS, MAX_BYTES, MAX_STEPS, formatTime, outputName, signedSteps } from './audio-settings.js';

const $ = id => document.getElementById(id);
const ui = Object.fromEntries(['drop', 'file', 'file-name', 'file-info', 'pick', 'shift', 'shift-value', 'minus', 'plus',
  'status', 'progress', 'convert', 'cancel', 'result', 'result-info', 'player', 'download'].map(id => [id, $(id)]));
let selected = null;
let steps = Number(ui.shift.value);
let job = null;
let resultUrl = null;
const supported = Boolean(window.OfflineAudioContext || window.webkitOfflineAudioContext) &&
  typeof WebAssembly === 'object' && typeof Worker === 'function';

function status(text, error = false) {
  ui.status.classList.toggle('error', error);
  ui.status.textContent = text;
}

function sync() {
  const busy = Boolean(job);
  ui.convert.disabled = !supported || busy || !selected || steps === 0;
  ui.cancel.hidden = !busy;
  ui.progress.hidden = !busy;
  ui.pick.disabled = busy || !supported;
  ui.shift.disabled = busy || !supported;
  ui.minus.disabled = ui.shift.disabled || steps <= -MAX_STEPS;
  ui.plus.disabled = ui.shift.disabled || steps >= MAX_STEPS;
  ui.shift.value = String(steps);
  ui.shift.setAttribute('aria-valuetext', `${signedSteps(steps)} полутонов`);
  ui['shift-value'].value = signedSteps(steps);
}

function clearResult() {
  if (!resultUrl) return;
  ui.player.pause();
  ui.player.removeAttribute('src');
  ui.player.load();
  ui.download.removeAttribute('href');
  URL.revokeObjectURL(resultUrl);
  resultUrl = null;
  ui.result.hidden = true;
}

function readyStatus() {
  if (!supported) status('Этот браузер не поддерживает обработку аудио. Попробуйте обновить его.', true);
  else if (!selected) status('Выберите MP3, чтобы начать.');
  else if (steps === 0) status('Выберите сдвиг: 0 оставляет тональность без изменений.');
  else status('Файл выбран. Можно менять тональность.');
}

function setSteps(next) {
  if (job || !supported || next === steps) return;
  steps = Math.max(-MAX_STEPS, Math.min(MAX_STEPS, next));
  clearResult();
  sync();
  readyStatus();
}

function select(file) {
  if (!file || job || !supported) return;
  clearResult();
  let error;
  if (!/\.mp3$/i.test(file.name)) error = 'Выберите файл с расширением .mp3.';
  else if (file.size === 0) error = 'Файл пустой.';
  else if (file.size > MAX_BYTES) error = 'Файл больше 20 МБ. Выберите более короткую запись.';
  selected = error ? null : file;
  ui['file-name'].textContent = selected?.name ?? 'Перетащите MP3 сюда';
  ui['file-info'].textContent = selected ? `${(selected.size / 1024 / 1024).toLocaleString('ru', { maximumFractionDigits: 2 })} МБ · MP3` : 'До 20 МБ и 5 минут';
  ui.pick.textContent = selected ? 'Заменить файл' : 'Выбрать файл';
  sync();
  if (error) status(error, true);
  else readyStatus();
}

function decodeMp3(file) {
  return file.arrayBuffer().then(buffer => {
    const bytes = new Uint8Array(buffer, 0, Math.min(3, buffer.byteLength));
    const tag = bytes[0] === 73 && bytes[1] === 68 && bytes[2] === 51;
    const frame = bytes[0] === 255 && (bytes[1] & 224) === 224;
    if (!tag && !frame) throw new Error('В файле не найден заголовок MP3.');
    const Context = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    return new Context(1, 1, SAMPLE_RATE).decodeAudioData(buffer)
      .catch(() => { throw new Error('Не удалось прочитать MP3. Возможно, файл повреждён.'); });
  });
}

function showProgress(percent) {
  ui.progress.value = Math.max(ui.progress.value, Math.round(percent));
}

function runWorker(current, script, channels, responseType) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(script, import.meta.url), { type: 'module' });
    function finish() {
      worker.terminate();
      current.cancelWorker = null;
    }
    current.cancelWorker = () => { finish(); reject(new Error('Обработка отменена.')); };
    worker.onerror = () => {
      finish();
      reject(new Error('Не удалось запустить обработку. Обновите страницу или попробуйте другой браузер.'));
    };
    worker.onmessage = ({ data }) => {
      if (data.type === 'progress') showProgress(data.percent);
      else if (data.type === responseType) { finish(); resolve(data); }
      else if (data.type === 'error') { finish(); reject(new Error(data.message)); }
    };
    try {
      worker.postMessage({ channels, sampleRate: SAMPLE_RATE, steps: current.steps }, channels.map(pcm => pcm.buffer));
    } catch (error) {
      finish();
      reject(error);
    }
  });
}

async function convert() {
  if (ui.convert.disabled) return;
  clearResult();
  const current = job = { file: selected, steps, cancelWorker: null };
  ui.progress.value = 0;
  sync();
  try {
    status('Читаем запись…');
    const decoded = await decodeMp3(current.file);
    if (job !== current) return;
    if (decoded.duration > MAX_SECONDS) throw new Error('Запись длиннее 5 минут. Выберите более короткий MP3.');
    if (!decoded.length || decoded.numberOfChannels < 1 || decoded.numberOfChannels > 2) throw new Error('Нужна запись моно или стерео.');
    const channels = Array.from({ length: decoded.numberOfChannels }, (_, i) => decoded.getChannelData(i).slice());
    const duration = decoded.duration;
    showProgress(8);
    status('Меняем тональность…');
    const shifted = await runWorker(current, './pitch-worker.js', channels, 'pcm');
    if (job !== current) return;
    status('Сохраняем MP3…');
    const { blob } = await runWorker(current, './encode-worker.js', shifted.channels, 'mp3');
    if (job !== current) return;
    resultUrl = URL.createObjectURL(blob);
    ui.player.src = resultUrl;
    ui.download.href = resultUrl;
    ui.download.download = outputName(current.file.name, current.steps);
    ui['result-info'].textContent = `${signedSteps(current.steps)} пт · ${formatTime(duration)} · MP3`;
    ui.result.hidden = false;
    showProgress(100);
    status('Готово. Прослушайте или скачайте результат.');
  } catch (error) {
    if (job === current) status(error?.message || 'Не удалось обработать запись.', true);
  } finally {
    if (job === current) { job = null; sync(); }
  }
}

ui.pick.addEventListener('click', () => ui.file.click());
ui.file.addEventListener('change', () => { select(ui.file.files[0]); ui.file.value = ''; });
ui.drop.addEventListener('dragover', event => {
  event.preventDefault();
  if (!job && supported) ui.drop.classList.add('over');
});
ui.drop.addEventListener('dragleave', event => {
  if (!ui.drop.contains(event.relatedTarget)) ui.drop.classList.remove('over');
});
ui.drop.addEventListener('drop', event => {
  event.preventDefault();
  ui.drop.classList.remove('over');
  select(event.dataTransfer.files[0]);
});
for (const type of ['dragover', 'drop']) {
  window.addEventListener(type, event => {
    if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
  });
}
ui.shift.addEventListener('input', () => setSteps(Number(ui.shift.value)));
ui.minus.addEventListener('click', () => setSteps(steps - 1));
ui.plus.addEventListener('click', () => setSteps(steps + 1));
ui.convert.addEventListener('click', convert);
ui.cancel.addEventListener('click', () => {
  const current = job;
  job = null;
  current?.cancelWorker?.();
  sync();
  status('Обработка отменена.');
  ui.convert.focus();
});
sync();
readyStatus();
