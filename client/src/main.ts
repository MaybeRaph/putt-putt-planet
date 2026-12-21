// Bundled locally so the game paints instantly and works offline (desktop/iOS apps).
import '@fontsource/baloo-2/500.css';
import '@fontsource/baloo-2/700.css';
import '@fontsource/baloo-2/800.css';
import '@fontsource/lilita-one/400.css';
import './styles.css';
import './cases.css';
import './hudWorld.css';
import './shell.css';
import './prestige.css';
import './hopperCards.css';
import './tricks.css';
import './clubCards.css';
import './weather.css';
import { Game } from './core/Game';

// Fast clicks (opening cases, putting) count as double and triple clicks, and those
// could select the whole page: the game turned blue until the window lost focus.
// Only text fields and the connect code may hold a selection.
const editable = (t: EventTarget | null) => t instanceof Element && !!t.closest('input, textarea, [contenteditable], .code-box');
document.addEventListener('selectstart', (e) => {
  if (!editable(e.target)) e.preventDefault();
});
document.addEventListener(
  'mousedown',
  (e) => {
    if (e.detail > 1 && !editable(e.target)) e.preventDefault();
  },
  true,
);
document.addEventListener('selectionchange', () => {
  const sel = document.getSelection();
  if (sel && !sel.isCollapsed && !editable(sel.anchorNode?.parentElement ?? null) && !editable(document.activeElement)) sel.removeAllRanges();
});

const game = new Game(document.getElementById('app')!);
void game.start();
// Exposed for debugging in the console / automated checks.
(window as unknown as { game: Game }).game = game;
