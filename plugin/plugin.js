// Runs inside Penpot. It reads and changes the design; the panel (index.html) talks to Automatio.

/** @import { Shape, Text as TextShape } from '@penpot/plugin-types' */
/** @import { FromPanel, Layer } from './messages' */

const TEXT_WIDTH = 480;

penpot.ui.open('Automatio', 'index.html', { width: 340, height: 600 });

/** @returns {Layer[]} the text layers of the selection, also those inside boards and groups, from top to bottom */
function selectedTexts() {
  /** @type {Map<string, TextShape>} */
  const found = new Map();
  const collect = (/** @type {Shape} */ shape) => {
    if (shape.type === 'text') {
      if (shape.characters.trim()) found.set(shape.id, shape);
    } else if ('children' in shape && shape.children) {
      shape.children.forEach(collect);
    }
  };
  penpot.selection.forEach(collect);
  return [...found.values()].sort((a, b) => a.y - b.y || a.x - b.x).map(({ id, characters }) => ({ id, text: characters }));
}

const tellTheme = () => penpot.ui.sendMessage({ type: 'theme', theme: penpot.theme });
const tellSelection = () => penpot.ui.sendMessage({ type: 'selection', layers: selectedTexts() });

/** Everything done in `change` is one step in Penpot's history. */
function asOneStep(/** @type {() => void} */ change) {
  const block = penpot.history.undoBlockBegin();
  try {
    change();
  } finally {
    penpot.history.undoBlockFinish(block);
  }
}

/** @returns {string} what the panel tells the user */
function write(/** @type {Layer[]} */ layers) {
  let written = 0;
  asOneStep(() => {
    for (const { id, text } of layers) {
      const shape = penpot.currentPage?.getShapeById(id);
      if (shape?.type !== 'text') continue;
      shape.characters = text;
      written++;
    }
  });
  const missing = layers.length - written;
  return missing ? `${written} texts are in the design. ${missing} layers are not on this page any more.` : 'The new texts are in the design.';
}

/** Puts a shape into the middle of what the user sees, and selects it. */
function place(/** @type {Shape} */ shape) {
  const { center } = penpot.viewport;
  shape.x = center.x - shape.width / 2;
  shape.y = center.y - shape.height / 2;
  penpot.selection = [shape];
}

/** @returns {Promise<string>} */
async function handle(/** @type {FromPanel} */ message) {
  switch (message.type) {
    case 'write':
      return write(message.layers);
    case 'add-text':
      asOneStep(() => {
        const shape = penpot.createText(message.text);
        if (!shape) throw new Error('Penpot could not make the text.');
        shape.growType = 'auto-height';
        shape.resize(TEXT_WIDTH, shape.height);
        place(shape);
      });
      return 'The answer is in the design.';
    case 'add-picture': {
      const picture = await penpot.uploadMediaUrl(message.name, message.url);
      asOneStep(() => {
        const shape = penpot.createRectangle();
        shape.name = message.name;
        shape.resize(message.width, message.height);
        shape.fills = [{ fillOpacity: 1, fillImage: picture }];
        place(shape);
      });
      return 'The picture is in the design.';
    }
    default:
      return '';
  }
}

penpot.ui.onMessage(async (/** @type {FromPanel} */ message) => {
  if (message.type === 'ready') {
    tellTheme();
    tellSelection();
    return;
  }
  try {
    penpot.ui.sendMessage({ type: 'done', message: await handle(message) });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    penpot.ui.sendMessage({ type: 'refused', message: `Penpot did not make the change. ${reason}` });
  }
});

penpot.on('selectionchange', tellSelection);
penpot.on('themechange', tellTheme);
