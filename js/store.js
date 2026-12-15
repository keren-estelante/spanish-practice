// Progress and settings, stored on this phone only (localStorage).

const KEY = 'sp.state.v1';

const blank = () => ({ profile: null, courses: {} });

export function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && typeof s === 'object') return Object.assign(blank(), s);
  } catch (e) { /* fall through */ }
  return blank();
}

export function save(state) {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* storage full or blocked */ }
}

/** Per-course progress: item states, the daily log and today's plan. */
export function courseData(state, id) {
  if (!state.courses[id]) state.courses[id] = { items: {}, log: {}, plan: null, page: 0 };
  return state.courses[id];
}

/** Ask the browser not to clear our storage under pressure. */
export function persist() {
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* ignore */ }
}
