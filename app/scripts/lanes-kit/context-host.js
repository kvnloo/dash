import { contextTimeline, createLanesStore, inferRole, mountLanesPanel, registerOrbAdapter } from '@lanes';
import { applyVoiceLanesFrame } from '../../src/lib/voice-lanes';

// Ask and playback events use the kit reducer. Dash's inbox carries editorial finals, not a
// verifier quorum: represent these as accepted conclusions without a confidence or checkmark.
export function projectContext(events, config, epochMs) {
  const timeline = contextTimeline();
  for (const event of events) {
    const at = (event.at - epochMs) / 1000;
    const { id } = event;
    if (event.type === 'ask') {
      timeline.append({ at, type: 'topic', id, title: event.text });
      timeline.append({ at, type: 'ask', id, text: event.text });
      timeline.append({ at, type: 'slot', id, question: event.text, label: 'Answer' });
    } else if (event.type === 'answer') {
      const before = timeline.at(at).cards.find(card => card.id === id);
      if (!before) continue;
      // Push an immutable kit snapshot at the result's arrival, including any previous wording.
      timeline.append({ at, type: 'read' });
      const snapshot = timeline.snaps.at(-1);
      const state = snapshot.state;
      const heard = before.version > 0 && before.heardVersion === before.version;
      const lane = config.find(item => item.id === event.lane);
      const prior = before.version ? [{ text: before.text, until: at, support: before.support }] : [];
      snapshot.state = { ...state, cards: state.cards.map(card => card.id !== id ? card : {
        ...card, claim: event.version, text: event.text, version: event.version, speakingAt: null,
        promotedAt: before.promotedAt ?? at,
        changedAt: heard || (before.changedAt != null && (before.heardAt == null || before.heardAt < before.changedAt)) ? at : null,
        revisedAt: before.version ? at : null, history: [...before.history, ...prior],
        support: event.lane ? [{ lane: event.lane, label: lane?.label, role: inferRole(event.lane), at }] : [],
      }) };
    } else {
      timeline.append({ at, type: event.type, ids: [id] });
    }
  }
  return timeline;
}

export function mountCallContext(root, { orb, theme, reduce }) {
  const start = performance.now();
  const epoch = Date.now();
  const clock = () => (performance.now() - start) / 1000;
  const store = createLanesStore({ clock });
  // Classic's core is drawn by Dash, on the kit's orb slot, so it keeps its own renderer.
  registerOrbAdapter('dash-classic', { marks: () => '' });
  let panel, previous, priorEvents, priorConfig, timeline, priorCaption;
  const media = matchMedia('(prefers-reduced-motion: reduce)');
  let view;
  const redraw = () => { if (view) panel.render(view, null); };
  media.addEventListener('change', redraw);
  return {
    update(frame, context) {
      if (!context) return;
      panel ??= mountLanesPanel(root, { orb: context.classic ? 'dash-classic' : orb, theme, reduce: reduce || 'auto', layout: 'phone', board: 'v2', fps: 60, phoneSize: 176 });
      applyVoiceLanesFrame(store, frame, previous);
      previous = frame;
      const events = JSON.stringify(context.events);
      const config = JSON.stringify(frame.config);
      if (events !== priorEvents || config !== priorConfig) {
        timeline = projectContext(context.events, frame.config, epoch);
        priorEvents = events; priorConfig = config;
      }
      const caption = JSON.stringify([context.heard, context.said, context.lead]);
      if (caption !== priorCaption) {
        // Dash already received these words; don't start a second fake streaming animation.
        const old = clock() - 300;
        store.setCall(frame.call, { heard: context.heard, said: context.said, heardAt: old + (context.lead === 'user' ? 1 : 0), saidAt: old + (context.lead === 'assistant' ? 1 : 0) });
        priorCaption = caption;
      }
      if (context.status === 'Muted') root.dataset.muted = 'true';
      else delete root.dataset.muted;
      view = { ...store.view, context: timeline, epoch: timeline.at(clock()).epoch };
      redraw();
    },
    destroy() { media.removeEventListener('change', redraw); panel?.destroy(); }
  };
}
