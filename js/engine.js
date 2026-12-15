// Learning engine: spaced repetition, the daily session, practice rounds, "known".
import { isGood } from './check.js';

export const DAILY_TARGET = 10;   // about 10 cards a day
export const DAILY_CEILING = 18;  // when behind, grow gradually up to this
export const NEW_PER_DAY = 2;     // small daily batches of new items
export const ROUND_SIZE = 10;     // practice rounds
export const KNOWN_GAP = 6;       // "about a week later"
const PERSON_ORDER = [0, 1, 2, 5, 3, 4];

/** Local calendar day as an integer. */
export const dayNum = (d = new Date()) => Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 864e5);

export const verbKey = (v, p) => `v|${v.inf}|${p}`;
export const nounKey = (n, dir) => `n|${n.word}|${dir}`;

/** Everything in play: Include ticked and Page ≤ the phone's page. */
export function inPlay(content, page) {
  const verbs = content.verbs.filter(v => v.include && v.page > 0 && v.page <= page);
  const nouns = content.nouns.filter(n => n.include && n.page > 0 && n.page <= page);
  const forms = [];
  for (const v of verbs) v.forms.forEach((f, p) => { if (f) forms.push({ type: 'verb', v, p, key: verbKey(v, p) }); });
  return { verbs, nouns, forms };
}

/** A verb belongs to a regular group only if that is its only tag; reflexive verbs sit under Reflexive. */
export const inGroup = (v, id) => ['ar', 'er', 'ir'].includes(id) ? (v.groups.length === 1 && v.groups[0] === id) : v.groups.includes(id);

// ---------- cards ----------

const verbCard = (x, kind) => ({ type: 'verb', v: x.v, p: x.p, key: x.key, kind });
const nounCard = (n, dir, kind) => ({ type: 'noun', n, dir, key: nounKey(n, dir), kind });

/** Is this noun past its recognition step (production is scheduled)? */
const introduced = (items, n) => !!items[nounKey(n, 'prod')];

/** Scheduled items (verb forms and words) with their state. */
function scheduled(play, items) {
  const out = [];
  for (const x of play.forms) { const st = items[x.key]; if (st && st.due != null) out.push({ card: verbCard(x, 'Review'), st }); }
  for (const n of play.nouns) {
    const prod = items[nounKey(n, 'prod')];
    if (prod) { out.push({ card: nounCard(n, 'prod', 'Review'), st: prod }); continue; }
    const rec = items[nounKey(n, 'rec')];
    if (rec && rec.due != null) out.push({ card: nounCard(n, 'rec', 'New word'), st: rec });
  }
  return out;
}

/** New items in book order, alternating verb forms and words, mixing categories. */
export function pickNew(play, items, count, avoid = new Set()) {
  const verbsLeft = play.verbs
    .map(v => ({ v, ps: PERSON_ORDER.filter(p => v.forms[p] && !items[verbKey(v, p)] && !avoid.has(verbKey(v, p))) }))
    .filter(x => x.ps.length);
  const nounsLeft = play.nouns.filter(n => !items[nounKey(n, 'rec')] && !introduced(items, n) && !avoid.has(nounKey(n, 'rec')));
  // keep book order (page, then sheet order)
  verbsLeft.sort((a, b) => a.v.page - b.v.page);
  nounsLeft.sort((a, b) => a.page - b.page);
  const out = [], usedVerbs = new Set(), usedCats = [];
  let turn = 0;
  while (out.length < count && (verbsLeft.length || nounsLeft.length)) {
    const wantVerb = (turn++ % 2 === 0 && verbsLeft.length) || !nounsLeft.length;
    if (wantVerb) {
      let i = verbsLeft.findIndex(x => !usedVerbs.has(x.v.inf));
      if (i < 0) i = 0;
      const x = verbsLeft[i], p = x.ps.shift();
      usedVerbs.add(x.v.inf);
      if (!x.ps.length) verbsLeft.splice(i, 1);
      out.push(verbCard({ v: x.v, p, key: verbKey(x.v, p) }, 'New form'));
    } else {
      // don't drill one semantic group: take the earliest word from a category not used yet
      let i = nounsLeft.findIndex(n => !usedCats.includes(n.cat));
      if (i < 0) i = 0;
      const n = nounsLeft.splice(i, 1)[0];
      usedCats.push(n.cat);
      out.push(nounCard(n, 'rec', 'New word'));
    }
  }
  return out;
}

const groupOf = c => c.type === 'verb' ? 'v:' + c.v.inf : 'n:' + c.n.cat;
/** Shuffle, then avoid back-to-back cards from the same verb or the same word category. */
export function arrange(cards, rng = Math.random) {
  const pool = cards.slice();
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const out = [];
  while (pool.length) {
    const prev = out[out.length - 1];
    let i = prev ? pool.findIndex(c => groupOf(c) !== groupOf(prev)) : 0;
    if (i < 0) i = 0;
    out.push(pool.splice(i, 1)[0]);
  }
  return out;
}

const byUrgency = (a, b) => (a.st.due - b.st.due) || ((a.st.ivl || 0) - (b.st.ivl || 0));

/**
 * Today's plan: due reviews (most overdue first), plus a few new items when not behind.
 * Behind: the session grows gradually up to the ceiling; new items pause.
 */
export function planToday(play, items, today, rng = Math.random) {
  const sched = scheduled(play, items);
  const due = sched.filter(x => x.st.due <= today).sort(byUrgency);
  let reviews, fresh = [];
  if (due.length > DAILY_TARGET) {
    const size = Math.min(DAILY_CEILING, DAILY_TARGET + Math.ceil((due.length - DAILY_TARGET) / 2));
    reviews = due.slice(0, size).map(x => x.card);
  } else {
    reviews = due.map(x => x.card);
    const nNew = Math.max(NEW_PER_DAY, Math.min(5, DAILY_TARGET - reviews.length));
    fresh = pickNew(play, items, nNew);
    // still short of ~10: pull upcoming reviews forward, then more new items
    let short = DAILY_TARGET - reviews.length - fresh.length;
    if (short > 0) {
      const upcoming = sched.filter(x => x.st.due > today).sort(byUrgency).slice(0, short).map(x => x.card);
      reviews = reviews.concat(upcoming);
      short -= upcoming.length;
    }
    if (short > 0) fresh = fresh.concat(pickNew(play, items, short, new Set(fresh.map(c => c.key))));
  }
  const cards = arrange(reviews.concat(fresh), rng);
  const nReview = reviews.filter(c => c.kind === 'Review').length;
  return { cards, nReview, nNew: cards.length - nReview };
}

/** After the daily session: pull upcoming cards forward (a few new ones only if there's little to review). */
export function planExtra(play, items, today, rng = Math.random) {
  const sched = scheduled(play, items).sort((a, b) => {
    const at = a.st.last === today ? 1 : 0, bt = b.st.last === today ? 1 : 0;
    return (at - bt) || byUrgency(a, b);
  });
  const cards = sched.slice(0, ROUND_SIZE).map(x => x.card);
  if (cards.length < ROUND_SIZE) cards.push(...pickNew(play, items, Math.min(3, ROUND_SIZE - cards.length)));
  return arrange(cards, rng);
}

/** Practice round over verb groups: due forms first, then unseen, then the rest by due date. */
export function planVerbRound(play, items, groupIds, today, rng = Math.random) {
  const verbs = new Set(play.verbs.filter(v => groupIds.some(id => inGroup(v, id))).map(v => v.inf));
  const pool = play.forms.filter(x => verbs.has(x.v.inf)).map(x => {
    const st = items[x.key];
    const pr = !st || st.due == null ? 1 : st.last === today ? 3 : st.due <= today ? 0 : 2;
    return { x, pr, due: st && st.due != null ? st.due : 0, r: rng() };
  }).sort((a, b) => (a.pr - b.pr) || (a.due - b.due) || (a.r - b.r));
  const perVerb = Math.max(2, Math.ceil(ROUND_SIZE / Math.max(1, verbs.size)));
  const count = {}, out = [];
  for (const c of pool) {
    if (out.length >= ROUND_SIZE) break;
    const k = c.x.v.inf;
    if ((count[k] || 0) >= perVerb) continue;
    count[k] = (count[k] || 0) + 1;
    out.push(verbCard(c.x, ''));
  }
  return arrange(out, rng);
}

/** Practice round over word topics. Cards ask both ways. */
export function planWordRound(play, items, cats, today, rng = Math.random) {
  const pool = play.nouns.filter(n => cats.includes(n.cat)).map(n => {
    const st = items[nounKey(n, 'prod')];
    const pr = !st ? 1 : st.last === today ? 3 : st.due <= today ? 0 : 2;
    return { n, st, pr, due: st ? st.due : 0, r: rng() };
  }).sort((a, b) => (a.pr - b.pr) || (a.due - b.due) || (a.r - b.r)).slice(0, ROUND_SIZE);
  const out = pool.map((c, i) => {
    if (!c.st) return nounCard(c.n, 'rec', '');
    return nounCard(c.n, i % 4 === 3 ? 'rec' : 'prod', '');   // about a quarter Spanish → English
  });
  return arrange(out, rng);
}

// ---------- recording answers ----------

/**
 * Update an item's schedule after an answer.
 * mode: 'mixed' (Today, mixed rounds, word rounds) or 'drill' (one verb group).
 * Returns the new state.
 */
export function record(items, card, r, sure, mode, today) {
  const key = card.key;
  const st = Object.assign({ reps: 0, lapses: 0, ivl: 0, due: null, last: null, mixOk: null, known: false }, items[key]);
  if (card.again) return st;   // a repeat later in the same session doesn't move the schedule

  if (card.type === 'noun' && card.dir === 'rec') {
    const prodKey = nounKey(card.n, 'prod');
    if (items[prodKey]) { st.last = today; items[key] = st; return st; }   // review in a word round
    if (r.k === 'recok') {
      st.passed = true; st.due = null; st.last = today;
      items[prodKey] = { reps: 0, lapses: 0, ivl: 0, due: today + 1, last: null, mixOk: null, known: false };
    } else {
      st.due = today + 1; st.last = today;
    }
    items[key] = st;
    return st;
  }

  if (isGood(r)) {
    const elapsed = st.last == null ? 0 : today - st.last;
    let ivl;
    if (st.reps === 0 || !st.ivl) ivl = 1;
    else if (elapsed === 0) ivl = st.ivl;                       // again on the same day: no growth
    else {
      const ease = Math.max(1.3, 2.5 - 0.15 * st.lapses);
      ivl = Math.max(st.ivl, Math.round(Math.max(1, elapsed) * ease));
    }
    const half = (r.k === 'ok' && !sure) || ['accent', 'art', 'noart'].includes(r.k);
    if (half) ivl = Math.max(1, Math.round(ivl / 2));
    if (mode === 'drill') { ivl = Math.min(ivl, 3); st.drilled = true; }
    st.reps += 1; st.ivl = ivl; st.due = today + ivl; st.last = today;
    if (mode !== 'drill') {
      const confirms = card.type === 'verb' || ['ok', 'typo', 'accent'].includes(r.k);  // words need the right article
      if (st.mixOk == null) st.mixOk = today;
      else if (confirms && today - st.mixOk >= KNOWN_GAP) st.known = true;
    }
  } else {
    if (st.reps > 0) st.lapses += 1;
    st.ivl = 0; st.due = today + 1; st.last = today; st.known = false; st.mixOk = null;
  }
  items[key] = st;
  return st;
}

/** Where a missed card comes back in this session: 4–6 cards later; a confident mistake 2–3 later. */
export function requeueOffset(sureWrong, rng = Math.random) {
  return sureWrong ? 2 + Math.floor(rng() * 2) : 4 + Math.floor(rng() * 3);
}

// ---------- stats ----------

export function knownStats(play, items) {
  const vk = play.forms.filter(x => items[x.key] && items[x.key].known).length;
  const nk = play.nouns.filter(n => { const s = items[nounKey(n, 'prod')]; return s && s.known; }).length;
  return { verbsKnown: vk, verbsTotal: play.forms.length, wordsKnown: nk, wordsTotal: play.nouns.length };
}
