import { AutomatioError, call, pictureOf, questionGoal, readTexts, resultOf, startTask, taskUrl, textOnly, textsGoal, toWebAddress } from './automatio.js';

/** @import { FromPanel, FromPenpot, Layer } from './messages' */
/** A task that is still working, kept so that closing the panel does not lose it. @typedef {{ jobId: string, layers?: Layer[] }} Waiting */

const KEY = 'automatio-key';
const WAITING = 'automatio-waiting';
const TABS = ['texts', 'ask', 'page'];
/** A picture is this wide in the design at most; Penpot scales it. */
const WIDEST_PICTURE = 1920;

/** @template {HTMLElement} T @param {string} id @returns {T} */
const byId = (id) => /** @type {T} */ (document.getElementById(id));
const field = (/** @type {string} */ id) => /** @type {HTMLInputElement | HTMLTextAreaElement} */ (byId(id));

/** @type {Layer[]} */
let selection = [];
let isBusy = false;

const toPenpot = (/** @type {FromPanel} */ message) => parent.postMessage(message, '*');
const key = () => localStorage.getItem(KEY) ?? '';

function say(/** @type {string} */ text, isBad = false, /** @type {string} */ jobId = '') {
  const place = byId('message');
  place.textContent = text;
  place.classList.toggle('bad', isBad);
  if (!jobId) return;
  const link = Object.assign(document.createElement('a'), { href: taskUrl(jobId), target: '_blank', rel: 'noreferrer', textContent: 'Open the task' });
  place.append(' ', link);
}

function showView() {
  byId('key-view').hidden = Boolean(key());
  byId('work-view').hidden = !key();
}

function showTab(/** @type {string} */ name) {
  for (const tab of TABS) {
    byId(tab).hidden = tab !== name;
    const button = byId(`tab-${tab}`);
    button.setAttribute('aria-selected', String(tab === name));
    button.tabIndex = tab === name ? 0 : -1;
  }
}

function showSelection() {
  const count = selection.length;
  byId('selected').textContent = count ? (count === 1 ? 'the selected text' : `the ${count} selected texts`) : 'the selected texts';
}

/** Runs one thing at a time, and shows what went wrong. */
async function busy(/** @type {string} */ text, /** @type {() => Promise<void>} */ work) {
  if (isBusy) return;
  isBusy = true;
  for (const button of document.querySelectorAll('.main')) /** @type {HTMLButtonElement} */ (button).disabled = true;
  say(text);
  try {
    await work();
  } catch (error) {
    if (error instanceof AutomatioError && error.status === 401) localStorage.removeItem(KEY);
    /** @type {Waiting | null} */
    const waiting = JSON.parse(localStorage.getItem(WAITING) ?? 'null');
    localStorage.removeItem(WAITING);
    say(error instanceof Error ? error.message : String(error), true, waiting?.jobId);
    showView();
  } finally {
    isBusy = false;
    for (const button of document.querySelectorAll('.main')) /** @type {HTMLButtonElement} */ (button).disabled = false;
  }
}

/** Follows the task and shows its result, now or after the panel was closed. */
async function finish(/** @type {Waiting} */ { jobId, layers }) {
  const result = await resultOf(key(), jobId);
  if (layers) {
    showNewTexts(layers, readTexts(result, layers.length));
  } else {
    field('answer').value = textOnly(result);
    byId('answer-form').hidden = false;
  }
  localStorage.removeItem(WAITING);
  say('');
}

/** @param {string} goal @param {Layer[]} [layers] the layers that get new texts */
async function runTask(goal, layers) {
  const { jobId } = await startTask(key(), goal, crypto.randomUUID());
  const waiting = { jobId, layers };
  localStorage.setItem(WAITING, JSON.stringify(waiting));
  await finish(waiting);
}

function showNewTexts(/** @type {Layer[]} */ layers, /** @type {string[]} */ texts) {
  byId('new-texts-list').replaceChildren(
    ...layers.map(({ id, text }, index) => {
      const row = document.createElement('li');
      const label = Object.assign(document.createElement('label'), { htmlFor: `new-${index}`, textContent: text });
      const box = Object.assign(document.createElement('textarea'), { id: `new-${index}`, value: texts[index], rows: Math.min(6, texts[index].split('\n').length + Math.floor(texts[index].length / 45)) });
      box.dataset.layer = id;
      row.append(label, box);
      return row;
    }),
  );
  byId('new-texts').hidden = false;
}

function onSubmit(/** @type {string} */ id, /** @type {() => void} */ work) {
  byId(id).addEventListener('submit', (event) => {
    event.preventDefault();
    work();
  });
}

onSubmit('key-view', async () => {
  const typed = field('key').value.trim();
  const button = /** @type {HTMLButtonElement} */ (byId('key-view').querySelector('button'));
  button.disabled = true;
  byId('key-error')?.remove();
  try {
    await call(typed, '/api/v1/me');
    localStorage.setItem(KEY, typed);
    field('key').value = '';
    say('Your key works and is saved in this browser.');
    showView();
  } catch (error) {
    const place = Object.assign(document.createElement('p'), { id: 'key-error', role: 'alert', textContent: error instanceof Error ? error.message : String(error) });
    byId('key-view').append(place);
  } finally {
    button.disabled = false;
  }
});

onSubmit('texts-form', () => {
  if (!selection.length) return say('Select text layers first, or a board or group with texts in it.', true);
  const layers = selection;
  byId('new-texts').hidden = true;
  busy('Automatio is writing. You can go on working in the design.', () => runTask(textsGoal(field('instruction').value.trim(), layers.map(({ text }) => text)), layers));
});

onSubmit('new-texts', () => {
  const boxes = /** @type {NodeListOf<HTMLTextAreaElement>} */ (document.querySelectorAll('#new-texts-list textarea'));
  toPenpot({ type: 'write', layers: Array.from(boxes, (box) => ({ id: box.dataset.layer ?? '', text: box.value })) });
});

onSubmit('ask-form', () => {
  byId('answer-form').hidden = true;
  busy('Automatio is working on it. You can go on working in the design.', () => runTask(questionGoal(field('question').value.trim())));
});

onSubmit('answer-form', () => toPenpot({ type: 'add-text', text: field('answer').value }));

onSubmit('page-form', () => {
  const url = toWebAddress(field('address').value);
  if (!url) return say('Type a web address, for example example.com', true);
  busy('Automatio is opening the page.', async () => {
    const picture = await pictureOf(key(), url, /** @type {HTMLInputElement} */ (byId('whole-page')).checked);
    const image = new Image();
    image.src = picture.url;
    await image.decode();
    const scale = Math.min(1, WIDEST_PICTURE / image.naturalWidth);
    say('Penpot is loading the picture.');
    toPenpot({ type: 'add-picture', name: picture.title, url: picture.url, width: image.naturalWidth * scale, height: image.naturalHeight * scale });
  });
});

byId('change-key').addEventListener('click', () => {
  localStorage.removeItem(KEY);
  showView();
});

TABS.forEach((name, index) => {
  const button = byId(`tab-${name}`);
  button.addEventListener('click', () => showTab(name));
  button.addEventListener('keydown', ({ key: pressed }) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[pressed];
    if (!step) return;
    const next = TABS[(index + step + TABS.length) % TABS.length];
    showTab(next);
    byId(`tab-${next}`).focus();
  });
});

window.addEventListener('message', (event) => {
  if (event.source !== parent) return;
  /** @type {FromPenpot} */
  const data = event.data;
  if (data.type === 'selection') {
    selection = data.layers;
    showSelection();
  } else if (data.type === 'theme') {
    document.documentElement.dataset.theme = data.theme;
  } else if (data.type === 'done' || data.type === 'refused') {
    if (data.type === 'done') byId('new-texts').hidden = true;
    say(data.message, data.type === 'refused');
  }
});

showTab('texts');
showView();
toPenpot({ type: 'ready' });

/** @type {Waiting | null} */
const waiting = JSON.parse(localStorage.getItem(WAITING) ?? 'null');
if (waiting && key()) {
  showTab(waiting.layers ? 'texts' : 'ask');
  busy('Automatio is still working on your last task.', () => finish(waiting));
}
