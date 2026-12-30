/** What the panel (panel.js) and the code inside Penpot (plugin.js) send each other. */

export interface Layer {
  id: string;
  text: string;
}

export type FromPanel =
  | { type: 'ready' }
  | { type: 'write'; layers: Layer[] }
  | { type: 'add-text'; text: string }
  | { type: 'add-picture'; name: string; url: string; width: number; height: number };

export type FromPenpot =
  | { type: 'selection'; layers: Layer[] }
  | { type: 'theme'; theme: string }
  | { type: 'done' | 'refused'; message: string };
