// Draws a small product card, so that the test has texts inside a board.
const board = penpot.createBoard();
board.name = 'Product card';
board.resize(360, 420);
board.x = penpot.viewport.center.x - 330;
board.y = penpot.viewport.center.y - 210;
board.borderRadius = 16;
board.fills = [{ fillColor: '#ffffff' }];

/** @param {string} content @param {number} y @param {string} size @param {string} weight @param {string} color */
function text(content, y, size, weight, color) {
  const shape = penpot.createText(content);
  if (!shape) return;
  shape.growType = 'auto-height';
  shape.resize(296, 20);
  shape.fontSize = size;
  shape.fontWeight = weight;
  shape.fills = [{ fillColor: color }];
  board.appendChild(shape);
  shape.x = board.x + 32;
  shape.y = board.y + y;
}

text('Choose your size', 336, '16', '700', '#ffffff');
text('Stand up when you want to', 40, '30', '700', '#1f1147');
text('A desk that moves from 62 to 127 cm in 15 seconds, and remembers four heights.', 140, '16', '400', '#4b4660');
const button = penpot.createRectangle();
button.name = 'Button';
button.resize(296, 52);
button.borderRadius = 10;
button.fills = [{ fillColor: '#6911d4' }];
board.appendChild(button);
button.x = board.x + 32;
button.y = board.y + 320;
penpot.closePlugin();
