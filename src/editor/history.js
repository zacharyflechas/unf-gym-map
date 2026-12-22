/**
 * Undo/redo for the layout editor. The editor's whole document ({ items, source }) lives in this
 * reducer, so every change goes through one place and can be undone.
 *
 * Grouping, so one undo step matches one thing you did:
 *   - changes with the same `group` close together in time merge into one step
 *     (typing in a field, repeated arrow-key nudges of one item)
 *   - groups starting with "drag-" merge for the whole drag, however long it takes
 *   - a change with no group is always its own step (add, delete, discard…)
 */
export const COALESCE_MS = 1000;
export const HISTORY_LIMIT = 200; // undo steps kept

export const initialHistory = (doc) => ({ doc, past: [], future: [], group: null, at: 0 });

/**
 * Actions:
 *   { type: 'change', update: (doc) => doc, group?, now }  – `update` must return the same doc for "no change"
 *   { type: 'undo' } · { type: 'redo' }
 */
export function historyReducer(state, action) {
  switch (action.type) {
    case 'change': {
      const doc = action.update(state.doc);
      if (doc === state.doc) return state;
      const { group = null, now = 0 } = action;
      const merge = group !== null && group === state.group && (group.startsWith('drag-') || now - state.at < COALESCE_MS);
      return {
        doc,
        past: merge ? state.past : [...state.past, state.doc].slice(-HISTORY_LIMIT),
        future: [],
        group,
        at: now,
      };
    }
    case 'undo':
      if (state.past.length === 0) return state;
      return { doc: state.past.at(-1), past: state.past.slice(0, -1), future: [state.doc, ...state.future], group: null, at: 0 };
    case 'redo':
      if (state.future.length === 0) return state;
      return { doc: state.future[0], past: [...state.past, state.doc], future: state.future.slice(1), group: null, at: 0 };
    default:
      return state;
  }
}
