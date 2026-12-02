// The kit entry already registers the Jarvis vector adapter. Keep the 240px
// voice overlay on the offline SVG path, without the optional WebGL bundle.
import { createLanesStore, createLoop, renderLaneOrbit } from '@lanes';
import { applyVoiceLanesFrame } from '../../src/lib/voice-lanes';
import { mountCallContext } from './context-host';

const root = document.getElementById('dash-lanes');
const { orb, theme, reduce, expanded } = JSON.parse(document.getElementById('dash-lanes-options').textContent);
root.dataset.lkTheme = theme;
root.dataset.orb = orb;
root.dataset.expanded = String(expanded);
const board = expanded ? mountCallContext(root, { orb, theme, reduce }) : null;
const store = createLanesStore({ clock: () => loop.clock() });
const media = matchMedia('(prefers-reduced-motion: reduce)');
let last = '';
const loop = !board && createLoop((t, orbitT) => {
  const still = reduce || media.matches;
  // Use a settled, repeatable pose with no animated tracks when motion is reduced.
  const html = renderLaneOrbit(store.view, still ? t + 2 : t, { orb, theme, orbitT, size: 240, reduce: still, compact: true });
  if (html !== last) root.innerHTML = last = html;
}, { fps: 60, reduce: reduce || 'auto' });
let previous;
function receive(message) {
  if (message?.kind !== 'dash.voice.lanes' || !message.frame) return;
  if (board) { board.update(message.frame, message.context); return; }
  applyVoiceLanesFrame(store, message.frame, previous);
  previous = message.frame;
  loop.kick();
}
// The native WebView injects serialized data directly into this function.
window.dashVoiceLanesReceive = receive;
// The sandboxed web frame only accepts messages from the embedding app.
window.addEventListener('message', event => { if (event.source === parent && parent !== window) receive(event.data); });
const motionChanged = () => { if (reduce || media.matches) { loop.stop(); loop.frame(); } else loop.start(); };
if (loop) media.addEventListener('change', motionChanged);
window.addEventListener('pagehide', event => {
  if (!event.persisted) { board?.destroy(); loop?.destroy?.(); media.removeEventListener('change', motionChanged); }
});
if (loop) loop.start();
