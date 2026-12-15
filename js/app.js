// Spanish practice app: screens and session flow.
import { COURSES, courseById } from './courses.js';
import { cachedContent, fetchContent } from './content.js';
import * as store from './store.js';
import {
  GROUPS, G, PS, ACCENT_KEYS, cap, chipText, diagnose, diagnoseNoun, isGood, needsRetype,
  verbFeedback, nounFeedback, verbRetypeOk, nounRetypeOk, englishPrompt, synonymsOf, nounWant, nounSpoken, sentence
} from './check.js';
import {
  dayNum, inPlay, inGroup, planToday, planExtra, planVerbRound, planWordRound, record, requeueOffset, knownStats
} from './engine.js';
import { probeVoices, audioIssue, AUDIO_MSG, say, clearFailure } from './audio.js';
import { h, ICON, icon, afterRender, plural } from './ui.js';

const root = document.getElementById('app');
const S = store.load();
let content = null, pendingContent = null;
const ui = { screen: 'loading', tab: 'today', ptab: 'verbs', offGroups: new Set(), offCats: new Set(), draft: null, firstRun: false };
let run = null;        // the session in progress
let cs = null;         // the current card's state
let reloadPending = false;

// ---------- state helpers ----------

const course = () => courseById(S.profile && S.profile.courseId);
const cd = () => store.courseData(S, course().id);
const today = () => dayNum();
const save = () => store.save(S);
const page = () => cd().page || (content && content.defaultPage) || course().defaultPage;
const play = () => inPlay(content, page());
const allNouns = () => content.nouns.filter(n => n.include);

function logAnswer() {
  const c = cd(), t = today();
  c.log[t] = c.log[t] || { n: 0, done: false };
  c.log[t].n += 1;
  // keep the log short
  for (const d of Object.keys(c.log)) if (+d < t - 60) delete c.log[d];
}

function cardFromKey(pl, x) {
  const [t, id, d] = x.key.split('|');
  if (t === 'v') {
    const f = pl.forms.find(f => f.key === x.key);
    return f ? { type: 'verb', v: f.v, p: f.p, key: x.key, kind: x.kind } : null;
  }
  const n = pl.nouns.find(n => n.word === id);
  return n ? { type: 'noun', n, dir: d, key: x.key, kind: x.kind } : null;
}

/** Today's plan, made once a day (and again if the page changes before anything is answered). */
function todayPlan() {
  const c = cd(), t = today(), p = page(), pl = play();
  const answered = k => c.items[k] && c.items[k].last === t;
  if (!c.plan || c.plan.day !== t || (c.plan.page !== p && !c.plan.keys.some(x => answered(x.key)))) {
    const plan = planToday(pl, c.items, t);
    c.plan = { day: t, page: p, keys: plan.cards.map(x => ({ key: x.key, kind: x.kind })) };
    save();
  }
  const cards = c.plan.keys.filter(x => !answered(x.key)).map(x => cardFromKey(pl, x)).filter(Boolean);
  const log = c.log[t];
  let done = !!(log && log.done);
  if (!done && c.plan.keys.length && !cards.length) {
    c.log[t] = Object.assign({ n: 0 }, log, { done: true });
    save();
    done = true;
  }
  return { cards, done, empty: !c.plan.keys.length };
}

// ---------- rendering ----------

function render() {
  closeBubble();
  const s = ui.screen;
  if (s === 'loading') return root.replaceChildren(h('main', { class: 'view' }, h('div', { class: 'center' }, h('p', { class: 'notice' }, 'Loading your course…'))));
  if (s === 'error') return renderError();
  if (s === 'me') return renderMe();
  if (s === 'home') return renderHome();
  if (s === 'practice') return renderPractice();
  if (s === 'session') return renderSession();
  if (s === 'done') return renderDone();
}

function tabbar() {
  const tab = (id, label, ic, go) => h('button', { type: 'button', class: 'tab', 'aria-current': ui.tab === id ? 'page' : 'false', onclick: go }, icon(ic), h('span', null, label));
  return h('nav', { class: 'tabbar', 'aria-label': 'Main' },
    tab('today', 'Today', 'today', () => { ui.tab = 'today'; ui.screen = 'home'; render(); }),
    tab('practice', 'Practice', 'practice', () => { ui.tab = 'practice'; ui.screen = 'practice'; render(); }));
}

function renderError() {
  root.replaceChildren(h('main', { class: 'view' }, h('div', { class: 'center' },
    h('h1', null, 'Couldn’t load the course'),
    h('p', { class: 'notice' }, 'The app needs the internet once to download the words and verbs. After that it works offline.'),
    h('button', { type: 'button', class: 'btn btn-primary', onclick: () => start() }, 'Try again'))));
}

// ----- You and your course -----

function openMe(first) {
  ui.draft = { name: (S.profile && S.profile.name) || '', courseId: course().id, page: page() };
  ui.firstRun = !!first;
  ui.screen = 'me';
  render();
}

function renderMe() {
  const d = ui.draft, c = courseById(d.courseId), max = c.maxPage;
  const pageInput = h('input', {
    class: 'field', type: 'number', inputmode: 'numeric', min: 1, max, value: String(d.page), 'aria-label': 'Page',
    oninput: e => { const n = parseInt(e.target.value, 10); if (n > 0) d.page = Math.min(max, n); }
  });
  const step = delta => () => { d.page = Math.max(1, Math.min(max, (d.page || 1) + delta)); pageInput.value = String(d.page); };
  const leave = () => { ui.draft = null; ui.screen = 'home'; ui.tab = 'today'; render(); };
  const saveMe = () => {
    const courseChanged = S.profile && S.profile.courseId !== d.courseId;
    S.profile = { name: d.name.trim(), courseId: d.courseId };
    store.courseData(S, d.courseId).page = Math.max(1, Math.min(max, d.page || 1));
    save();
    ui.draft = null;
    if (courseChanged) { start(); return; }
    leave();
  };
  root.replaceChildren(h('main', { class: 'view' }, h('div', { class: 'form' },
    ui.firstRun ? null : h('button', { type: 'button', class: 'back', onclick: leave }, icon('back'), 'Back'),
    h('h1', null, 'You and your course'),
    h('label', { class: 'field-label' }, 'Your name',
      h('input', { class: 'field', type: 'text', value: d.name, autocomplete: 'off', autocapitalize: 'words', oninput: e => { d.name = e.target.value; } })),
    h('label', { class: 'field-label' }, 'Course',
      h('select', { class: 'field', disabled: COURSES.length < 2, onchange: e => { d.courseId = e.target.value; } },
        COURSES.map(x => h('option', { value: x.id, selected: x.id === d.courseId }, x.name)))),
    h('div', { class: 'field-label' },
      h('span', { id: 'page-label' }, 'We’ve covered up to page'),
      h('div', { class: 'stepper', role: 'group', 'aria-labelledby': 'page-label' },
        h('button', { type: 'button', class: 'step-btn', 'aria-label': 'One page back', onclick: step(-1) }, '−'),
        pageInput,
        h('button', { type: 'button', class: 'step-btn', 'aria-label': 'One page forward', onclick: step(1) }, '+'))),
    h('button', { type: 'button', class: 'btn btn-primary', onclick: saveMe }, 'Save'))));
}

// ----- Today -----

function heroText(cards) {
  const nR = cards.filter(c => c.kind === 'Review').length, nN = cards.length - nR;
  if (!nR) return `Today: ${plural(nN, 'new thing', 'new things')} to start learning.`;
  const fade = `${plural(nR, 'thing', 'things')} you learned ${nR === 1 ? 'is' : 'are'} starting to fade. A quick review now makes them stick for weeks.`;
  return nN ? `${fade} Plus ${nN} new.` : fade;
}

function renderHome() {
  const prof = S.profile || {}, c = course(), pl = play(), plan = todayPlan(), cdata = cd(), t = today();
  const name = prof.name ? `${prof.name}’s Spanish · ${c.level}` : `My Spanish · ${c.level}`;

  let meta = null, body, button;
  if (plan.empty) {
    body = 'Nothing to practise yet. Set the page your class has reached to unlock words and verbs.';
    button = h('button', { type: 'button', class: 'btn', onclick: () => openMe() }, 'Set your page');
  } else if (plan.done) {
    body = 'Today’s cards are done. A little extra still helps.';
    button = h('button', { type: 'button', class: 'btn', onclick: startExtra }, 'Practise a bit more');
  } else {
    const n = plan.cards.length;
    meta = h('span', { class: 'hero-meta' }, `${plural(n, 'card', 'cards')} · ${Math.max(1, Math.round(n * 0.4))} min`);
    body = heroText(plan.cards);
    button = h('button', { type: 'button', class: 'btn', onclick: () => startRun({ mode: 'daily', label: 'Today’s session', cards: plan.cards, origin: 'today' }) }, 'Start today’s cards');
  }

  // last 7 days, ending today
  const days = [];
  for (let i = 6; i >= 0; i--) days.push(t - i);
  const counts = days.map(d => (cdata.log[d] && cdata.log[d].n) || 0);
  const maxN = Math.max(1, ...counts);
  const practised = counts.filter(Boolean).length;
  const chart = days.map((d, i) => {
    const n = counts[i], isToday = d === t, done = cdata.log[d] && cdata.log[d].done;
    const date = new Date((d * 864e5) + new Date().getTimezoneOffset() * 60000 + 12 * 36e5);
    const label = isToday ? 'Today' : date.toLocaleDateString('en-GB', { weekday: 'short' });
    const bar = n
      ? h('div', { class: 'bar' + (done ? '' : ' partial'), style: `height:${Math.max(6, Math.round(n / maxN * 85))}%` })
      : h('div', { class: 'bar ' + (isToday ? 'today-empty' : 'empty') });
    return h('div', { class: 'day' },
      h('div', { class: 'day-col' }, h('span', { class: 'day-n' }, n || ''), bar),
      h('span', { class: 'day-label' + (isToday ? ' today' : '') }, label));
  });

  const k = knownStats(pl, cdata.items);
  const meter = (a, b) => h('div', { class: 'meter' }, h('div', { style: `width:${b ? Math.round(a / b * 100) : 0}%` }));

  root.replaceChildren(
    h('main', { class: 'view home-view' }, h('div', { class: 'home' },
      h('div', { class: 'home-head' },
        h('span', { class: 'title' }, name),
        h('button', { type: 'button', class: 'pill', 'aria-label': `Up to page ${page()}. Change your name, course or page`, onclick: () => openMe() }, `Up to p. ${page()} ›`)),
      h('section', { class: 'hero' },
        h('div', { class: 'hero-head' }, h('span', { class: 'hero-title', lang: 'es' }, 'Un poco cada día'), meta),
        h('span', { class: 'hero-body' }, body),
        button),
      h('section', { class: 'card week' },
        h('div', { class: 'card-head' }, h('span', { class: 'card-title' }, 'Last 7 days'), h('span', null, `Practised ${practised} of the last 7 days`)),
        h('div', { class: 'chart', role: 'img', 'aria-label': days.map((d, i) => `${i === 6 ? 'today' : ''} ${counts[i]} cards`).join(', ') }, chart)),
      h('section', { class: 'card know' },
        h('div', { class: 'stack', style: 'gap:1px' },
          h('span', { class: 'card-title' }, 'What you know'),
          h('span', { class: 'small' }, `Out of everything up to p. ${page()}. The total grows as your class moves on.`)),
        h('div', { class: 'know-row' },
          h('div', { class: 'card-head' }, h('span', null, 'Verb forms'), h('span', { class: 'know-num' }, h('b', null, String(k.verbsKnown)), ` of ${k.verbsTotal}`)),
          meter(k.verbsKnown, k.verbsTotal),
          h('span', { class: 'small' }, 'Known means you got it right in a mixed round, and still got it right when it came back about a week later.')),
        h('div', { class: 'know-row' },
          h('div', { class: 'card-head' }, h('span', null, 'Words'), h('span', { class: 'know-num' }, h('b', null, String(k.wordsKnown)), ` of ${k.wordsTotal}`)),
          meter(k.wordsKnown, k.wordsTotal),
          h('span', { class: 'small' }, 'Known means you typed it in Spanish with the right el or la, and still could when it came back a week later.'))))),
    tabbar());
}

function startExtra() {
  const cards = planExtra(play(), cd().items, today());
  if (cards.length) startRun({ mode: 'extra', label: 'Extra practice', cards, origin: 'today' });
}

// ----- Practice -----

function practiceGroups(pl) { return GROUPS.filter(g => pl.verbs.some(v => inGroup(v, g.id))); }
function practiceCats(pl) { return [...new Set(pl.nouns.map(n => n.cat))]; }

function startVerbRound(ids) {
  const pl = play(), groups = practiceGroups(pl);
  const cards = planVerbRound(pl, cd().items, ids, today());
  if (!cards.length) return;
  const drill = ids.length === 1;
  const label = drill ? `Drill · ${G[ids[0]].name}` : ids.length === groups.length ? 'Mixed round · all groups' : `Mixed round · ${ids.length} groups`;
  startRun({ mode: drill ? 'drill' : 'mixed', label, cards, origin: 'practice', again: () => startVerbRound(ids) });
}
function startWordRound(cats) {
  const pl = play(), all = practiceCats(pl);
  const cards = planWordRound(pl, cd().items, cats, today());
  if (!cards.length) return;
  const label = cats.length === all.length ? 'Words · all topics' : cats.length === 1 ? `Words · ${cap(cats[0])}` : `Words · ${cats.length} topics`;
  startRun({ mode: 'words', label, cards, origin: 'practice', again: () => startWordRound(cats) });
}

function renderPractice() {
  const pl = play(), words = ui.ptab === 'words';
  const row = (on, name, examples, count, toggle) => h('button', { type: 'button', class: 'check-row', 'aria-pressed': on ? 'true' : 'false', onclick: toggle },
    h('span', { class: 'check-box', 'aria-hidden': 'true', html: on ? ICON.check : '' }),
    h('span', { class: 'check-text' }, h('b', null, name), h('span', null, examples)),
    h('span', { class: 'check-count' }, count));

  let intro, countLine, all, toggleAll, rows, startLabel, startFn, none;
  if (!words) {
    const groups = practiceGroups(pl), ids = groups.filter(g => !ui.offGroups.has(g.id)).map(g => g.id);
    all = ids.length === groups.length; none = !ids.length;
    intro = 'One group is a drill: good for learning a pattern. Two or more make a mixed round, which is what turns forms into known.';
    countLine = `${ids.length} of ${groups.length} groups selected`;
    toggleAll = () => { if (all) groups.forEach(g => ui.offGroups.add(g.id)); else ui.offGroups.clear(); render(); };
    rows = groups.map(g => {
      const list = pl.verbs.filter(v => inGroup(v, g.id)), on = !ui.offGroups.has(g.id);
      return row(on, g.name, list.map(v => v.inf).join(', '), plural(list.length, 'verb', 'verbs'),
        () => { on ? ui.offGroups.add(g.id) : ui.offGroups.delete(g.id); render(); });
    });
    startLabel = none ? 'Pick a group' : ids.length === 1 ? `Start · drill: ${G[ids[0]].name}` : all ? 'Start · mixed, all groups' : `Start · mixed, ${ids.length} groups`;
    startFn = () => startVerbRound(ids);
  } else {
    const cats = practiceCats(pl), on = cats.filter(c => !ui.offCats.has(c));
    all = on.length === cats.length; none = !on.length;
    intro = 'Review words by topic. Cards ask both ways: English to Spanish (type it with el or la), and Spanish to English.';
    countLine = `${on.length} of ${cats.length} topics selected`;
    toggleAll = () => { if (all) cats.forEach(c => ui.offCats.add(c)); else ui.offCats.clear(); render(); };
    rows = cats.map(c => {
      const list = pl.nouns.filter(n => n.cat === c), sel = !ui.offCats.has(c);
      return row(sel, cap(c), list.map(n => n.word).join(', '), plural(list.length, 'word', 'words'),
        () => { sel ? ui.offCats.add(c) : ui.offCats.delete(c); render(); });
    });
    startLabel = none ? 'Pick a topic' : all ? 'Start · all topics' : on.length === 1 ? `Start · ${cap(on[0])}` : `Start · ${on.length} topics`;
    startFn = () => startWordRound(on);
  }
  const seg = (id, label) => h('button', { type: 'button', role: 'tab', 'aria-selected': ui.ptab === id ? 'true' : 'false', onclick: () => { ui.ptab = id; render(); } }, label);
  const view = h('main', { class: 'view' }, h('div', { class: 'stack', style: 'gap:14px' },
    h('h1', null, 'Practice'),
    h('div', { class: 'segmented', role: 'tablist', 'aria-label': 'Practice areas' }, seg('verbs', 'Verb forms'), seg('words', 'Words')),
    h('p', { class: 'intro' }, intro),
    rows.length ? [
      h('div', { class: 'pick-head' }, h('span', null, countLine), h('button', { type: 'button', class: 'link', onclick: toggleAll }, all ? 'Clear all' : 'Select all')),
      h('div', { class: 'pick-list' }, rows)
    ] : h('p', { class: 'notice' }, 'Nothing unlocked yet. Move your page forward on Today.')));
  root.replaceChildren(view,
    h('div', { class: 'bottom-bar' }, h('button', { type: 'button', class: 'btn btn-primary', disabled: none || !rows.length, onclick: startFn }, startLabel)),
    tabbar());
}

// ----- Session -----

function startRun(r) {
  run = Object.assign({ idx: 0, right: 0, wrong: 0, repeats: {}, missed: new Set() }, r, { cards: r.cards.slice() });
  ui.screen = 'session';
  render();
}

function closeRun() {
  const origin = run ? run.origin : 'today';
  run = null; cs = null;
  ui.screen = origin === 'practice' ? 'practice' : 'home';
  ui.tab = origin;
  applyPending();
  render();
}

function finishRun() {
  if (run.mode === 'daily') {
    const c = cd(), t = today();
    c.log[t] = Object.assign({ n: 0 }, c.log[t], { done: true });
    save();
  }
  cs = null;
  ui.screen = 'done';
  applyPending();
  render();
}

let els = {};   // elements of the current card

function renderSession() {
  const bar = h('div', { class: 'session-bar' }, h('div'));
  els = { bar, counter: h('span', { class: 'session-count' }), view: h('main', { class: 'view' }) };
  root.replaceChildren(
    h('div', { class: 'session-top' },
      h('div', { class: 'session-row' },
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close session', onclick: closeRun, html: ICON.close }),
        h('span', { class: 'session-label' }, run.label),
        els.counter),
      bar),
    els.view);
  renderCard();
}

const drillMode = () => run.mode === 'drill';
const card = () => run.cards[run.idx];

function renderCard() {
  const c = card();
  cs = { phase: 'ask', res: null, sure: true, fixed: false };
  els.counter.textContent = `${run.idx + 1} / ${run.cards.length}`;
  els.bar.firstChild.style.width = Math.round(run.idx / run.cards.length * 100) + '%';
  const kind = run.origin === 'today' ? c.kind : '';   // nothing in Practice rounds
  els.chip = h('span', { class: 'chip', hidden: true });
  const top = h('div', { class: 'prompt-top' }, h('span', { class: 'kind' }, kind || ''), els.chip);
  const prompt = h('section', { class: 'card card-large prompt' }, top);
  els.fb = h('div', { class: 'stack' });
  const parts = [prompt];

  if (c.type === 'verb') {
    prompt.append(
      h('div', { class: 'verb-q' }, h('b', null, PS[c.p]), h('span', null, '+'), h('b', { lang: 'es' }, c.v.inf)),
      h('span', { class: 'hint' }, c.v.en));
    parts.push(answerArea('Type the form…'));
  } else if (c.dir === 'prod') {
    els.chip.hidden = false; els.chip.textContent = cap(c.n.cat);
    const syns = synonymsOf(c.n, play().nouns);
    prompt.append(
      h('span', { class: 'word-q' }, englishPrompt(c.n.en)),
      h('span', { class: 'hint' }, syns.length
        ? `You’ve learned ${syns.length + 1} words for this. Either one counts. Type it with el or la.`
        : 'Type it in Spanish, with el or la.'));
    parts.push(answerArea('el / la …'));
  } else {
    els.chip.hidden = false; els.chip.textContent = cap(c.n.cat);
    const row = h('div', { class: 'rec-q' }, h('span', { lang: 'es' }, nounWant(c.n)));
    row.append(speaker(nounSpoken(c.n), row, true));
    prompt.append(row, h('span', { class: 'hint' }, 'What does it mean? Think of the answer, then check.'));
    els.reveal = h('button', { type: 'button', class: 'btn btn-primary', 'aria-keyshortcuts': 'Enter', onclick: reveal }, 'Show the meaning', h('span', { class: 'kbd' }, 'Enter'));
    parts.push(els.reveal);
  }
  parts.push(els.fb);
  els.view.replaceChildren(...parts);
  els.view.scrollTop = 0;
  const mine = cs;
  afterRender(() => {
    if (cs !== mine || cs.phase !== 'ask') return;   // the card moved on already
    if (els.answer) { if (document.activeElement !== els.answer) els.answer.focus(); }
    else if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  });
}

function accentKeys(getInput) {
  return h('div', { class: 'keys' }, ACCENT_KEYS.map(ch => h('button', {
    type: 'button', 'aria-label': 'Insert ' + ch,
    onpointerdown: e => e.preventDefault(),   // keep focus (and the phone keyboard) in the field
    onmousedown: e => e.preventDefault(),
    onclick: () => insertAt(getInput(), ch)
  }, ch)));
}

function insertAt(input, ch) {
  if (!input || input.readOnly) return;
  const a = typeof input.selectionStart === 'number' ? input.selectionStart : input.value.length;
  const b = typeof input.selectionEnd === 'number' ? input.selectionEnd : a;
  input.value = input.value.slice(0, a) + ch + input.value.slice(b);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.focus();
  try { input.setSelectionRange(a + 1, a + 1); } catch (e) { /* ignore */ }
}

function answerArea(placeholder) {
  els.answer = h('input', {
    id: 'ans', class: 'answer', type: 'text', placeholder, lang: 'es', autocomplete: 'off', autocapitalize: 'off',
    autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'done', 'aria-label': 'Your answer',
    onkeydown: e => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      if (cs.phase === 'ask') submit(!e.shiftKey); else next();
    }
  });
  els.keys = accentKeys(() => els.answer);
  els.ask = h('div', { class: 'stack', style: 'gap:10px' },
    h('div', { class: 'two' },
      h('button', { type: 'button', class: 'btn btn-primary', 'aria-keyshortcuts': 'Enter', onclick: () => submit(true) }, 'Sure', h('span', { class: 'kbd' }, 'Enter')),
      h('button', { type: 'button', class: 'btn', 'aria-keyshortcuts': 'Shift+Enter', onclick: () => submit(false) }, 'Not sure', h('span', { class: 'kbd' }, 'Shift + Enter'))),
    h('button', { type: 'button', class: 'link-quiet', onclick: () => finish({ k: 'idk' }, false) }, 'I don’t know'));
  return h('div', { class: 'stack', style: 'gap:10px' }, h('div', { class: 'stack', style: 'gap:10px' }, els.answer, els.keys), els.ask);
}

function submit(sure) {
  if (!cs || cs.phase !== 'ask') return;
  const c = card();
  const r = c.type === 'verb' ? diagnose(c.v, c.p, els.answer.value) : diagnoseNoun(c.n, els.answer.value, allNouns());
  if (!r) { els.answer.focus(); return; }   // nothing typed yet
  finish(r, sure);
}

function reveal() {
  if (!cs || cs.phase !== 'ask') return;
  const c = card();
  cs.phase = 'reveal';
  const note = sentence(c.n.note);
  const box = h('div', { class: 'reveal-box' }, h('span', null, englishPrompt(c.n.en)), note ? h('span', null, note) : null);
  els.rate = h('div', { class: 'two' },
    h('button', { type: 'button', class: 'btn btn-primary', onclick: () => finish({ k: 'recok' }, false) }, 'I knew it'),
    h('button', { type: 'button', class: 'btn', onclick: () => finish({ k: 'recno' }, false) }, 'I didn’t'));
  els.reveal.replaceWith(h('div', { class: 'stack', style: 'gap:10px' }, box, els.rate));
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
}

function finish(r, sure) {
  if (!cs || cs.phase === 'fb') return;
  const c = card(), good = isGood(r);
  cs.phase = 'fb'; cs.res = r; cs.sure = sure;
  if (good) run.right++; else { run.wrong++; run.missed.add(c.key); }

  // schedule and log
  record(cd().items, c, r, sure, drillMode() ? 'drill' : 'mixed', today());
  logAnswer();
  save();

  // a miss comes back later in this session (never the very next card)
  if (!good) {
    const n = run.repeats[c.key] || 0;
    if (n < 2) {
      run.repeats[c.key] = n + 1;
      const off = requeueOffset(sure && r.k !== 'idk' && r.k !== 'recno');
      const at = Math.min(run.cards.length, run.idx + off);
      run.cards.splice(at, 0, Object.assign({}, c, { again: true }));
      els.counter.textContent = `${run.idx + 1} / ${run.cards.length}`;
    }
  }

  const f = c.type === 'verb' ? verbFeedback(c.v, c.p, r, sure, drillMode()) : nounFeedback(c.n, r, sure, play().nouns);
  if (c.type === 'verb') { els.chip.textContent = chipText(c.v); els.chip.hidden = false; }
  if (els.answer) els.answer.readOnly = true;
  if (els.keys) els.keys.remove();
  if (els.ask) els.ask.remove();
  if (els.rate) els.rate.remove();

  const retype = c.type === 'noun' && c.dir === 'rec' ? null : f.retype;
  const answerRow = h('div', { class: 'fb-answer-row' }, h('span', { class: 'fb-answer', lang: 'es' }, f.answer));
  answerRow.append(speaker(f.spoken, answerRow, false));
  const box = h('div', { class: `fb fb-${f.tone}`, role: 'status' },
    h('span', { class: 'fb-verdict' }, f.verdict),
    answerRow,
    f.body ? h('span', { class: 'fb-body' }, f.body) : null,
    f.body2 ? h('span', { class: 'fb-body' }, f.body2) : null,
    h('span', { class: 'fb-next' }, f.next));
  const parts = [box];
  if (c.type === 'verb') parts.push(...formsTable(c));
  if (retype) parts.push(retypeBox(c, retype));
  els.next = h('button', { type: 'button', class: 'btn btn-primary', disabled: !!retype, onclick: next }, 'Next');
  parts.push(els.next);
  els.fb.replaceChildren(...parts);

  // focus leaves the answer field; a needed retype gets it straight away
  const mine = cs, fix = els.retype;
  afterRender(() => {
    if (cs !== mine) return;                          // the card moved on already
    if (fix) { if (document.activeElement !== fix) fix.focus(); }
    else if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  });
  if (good) say(f.spoken);   // read the correct answer aloud (silent if audio can't play)
}

function formsTable(c) {
  const v = c.v;
  const table = h('div', { class: 'forms-table', hidden: true },
    v.forms.map((f, i) => f ? h('div', { class: 'forms-row' + (i === c.p ? ' asked' : '') },
      h('span', null, PS[i]), h('span', { lang: 'es', class: f !== v.reg[i] ? 'irr' : '' }, f)) : null),
    h('p', { class: 'forms-note' }, 'Highlighted forms break the regular pattern. The marked row is the one you were asked.'));
  const link = h('button', { type: 'button', class: 'link', style: 'align-self:flex-start', 'aria-expanded': 'false' }, `See all forms of ${v.inf}`);
  link.onclick = () => {
    const open = table.hidden;
    table.hidden = !open;
    link.setAttribute('aria-expanded', String(open));
    link.textContent = open ? 'Hide forms' : `See all forms of ${v.inf}`;
  };
  return [link, table];
}

function retypeBox(c, kind) {
  const head = kind === 'sure'
    ? [h('b', null, 'You were sure, but it’s different.'), h('span', { class: 'sub' }, 'A correction sticks best when you type it right away:')]
    : kind === 'almost' ? h('b', null, 'Type it once the right way:') : h('b', null, 'Type it once to start learning it:');
  const tick = h('span', { class: 'tick', hidden: true, 'aria-label': 'Correct', html: ICON.tick });
  els.retype = h('input', {
    id: 'fix', type: 'text', lang: 'es', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false',
    enterkeyhint: 'done', 'aria-label': 'Type the correct answer',
    oninput: e => {
      if (cs.fixed) return;
      const ok = c.type === 'verb' ? verbRetypeOk(c.v, c.p, e.target.value) : nounRetypeOk(c.n, e.target.value, allNouns());
      if (ok) { cs.fixed = true; e.target.readOnly = true; tick.hidden = false; els.next.disabled = false; }
    },
    onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (cs.fixed) next(); } }
  });
  return h('div', { class: 'retype' }, head, h('div', { class: 'retype-field' }, els.retype, tick), accentKeys(() => els.retype));
}

function next() {
  if (!cs || cs.phase !== 'fb') return;
  const c = card();
  const retypeNeeded = needsRetype(cs.res) && !(c.type === 'noun' && c.dir === 'rec');
  if (retypeNeeded && !cs.fixed) return;
  closeBubble();
  run.idx += 1;
  els.answer = els.keys = els.ask = els.rate = els.retype = els.reveal = null;
  if (run.idx >= run.cards.length) finishRun();
  else renderCard();
}

// ----- audio button -----

let bubble = null;
function closeBubble() { if (bubble) { bubble.el.remove(); bubble.btn.setAttribute('aria-expanded', 'false'); bubble = null; } }

function setSpeaker(btn, issue) {
  btn.classList.toggle('off', !!issue);
  btn.innerHTML = issue ? ICON.speakerOff : ICON.speaker;
  btn.setAttribute('aria-label', issue ? 'Audio unavailable: tap to see why' : 'Play');
}

function speaker(text, row, big) {
  const btn = h('button', { type: 'button', class: 'speaker' + (big ? ' big' : ''), 'data-audio': '1', 'aria-expanded': 'false' });
  setSpeaker(btn, audioIssue());
  btn.onclick = () => {
    const issue = audioIssue();
    if (!issue) {
      closeBubble();
      setSpeaker(btn, null);
      say(text, () => setSpeaker(btn, 'failed'));
      return;
    }
    setSpeaker(btn, issue);
    if (bubble && bubble.btn === btn) { closeBubble(); return; }
    closeBubble();
    const msg = AUDIO_MSG[issue];
    if (issue === 'failed') clearFailure();   // the next tap retries
    const el = h('div', { class: 'bubble', role: 'status', 'data-audio': '1' }, msg);
    row.after(el);
    btn.setAttribute('aria-expanded', 'true');
    bubble = { el, btn };
  };
  return btn;
}

// tapping elsewhere closes the audio bubble
window.addEventListener('pointerdown', e => {
  if (!bubble) return;
  if (e.target && e.target.closest && e.target.closest('[data-audio]')) return;
  closeBubble();
}, true);

// Enter with focus outside a field: Show the meaning, or Next after feedback
window.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || ui.screen !== 'session' || !cs) return;
  const tag = e.target && e.target.tagName;
  if (['INPUT', 'TEXTAREA', 'BUTTON', 'SELECT'].includes(tag)) return;
  const c = card();
  if (c && c.type === 'noun' && c.dir === 'rec' && cs.phase === 'ask') { e.preventDefault(); reveal(); }
  else if (cs.phase === 'fb') { e.preventDefault(); next(); }
});

// ----- Done -----

function renderDone() {
  const r = run, total = r.right + r.wrong;
  const fromToday = r.origin === 'today';
  root.replaceChildren(
    h('main', { class: 'view' }, h('div', { class: 'done' },
      h('span', { class: 'kind' }, r.label),
      h('h1', { lang: 'es' }, '¡Hecho!'),
      h('div', { class: 'two', style: 'gap:12px' },
        h('div', { class: 'card stat' }, h('b', null, `${r.right} / ${total}`), h('span', null, 'right')),
        h('div', { class: 'card stat' }, h('b', null, String(r.missed.size)), h('span', null, 'to come back sooner'))),
      h('p', { class: 'intro', style: 'font-size:var(--text-body)' }, r.mode === 'drill'
        ? 'These count as drilled. They become known once you get them right in a mixed round, where nothing tells you which group a verb belongs to.'
        : 'What you got right moved further out in the schedule. What you missed comes back sooner, and mistakes you were sure about come back first.'),
      h('button', { type: 'button', class: 'btn btn-primary', onclick: closeRun }, fromToday ? 'Back to Today' : 'Back to Practice'),
      h('button', { type: 'button', class: 'btn', onclick: () => { const again = run.again; run = null; if (fromToday) startExtra(); else if (again) again(); } },
        fromToday ? 'Practise a bit more' : 'Another round'))),
    tabbar());
}

// ---------- startup ----------

function applyPending() {
  if (pendingContent) { content = pendingContent; pendingContent = null; }
  if (reloadPending) location.reload();
}

async function refresh() {
  try {
    const fresh = await fetchContent(course());
    if (ui.screen === 'session') pendingContent = fresh;
    else {
      content = fresh;
      if (['home', 'practice'].includes(ui.screen)) render();
    }
  } catch (e) { /* offline: keep the cached copy */ }
}

async function start() {
  content = cachedContent(course());
  if (!content) {
    ui.screen = 'loading'; render();
    try { content = await fetchContent(course()); }
    catch (e) { ui.screen = 'error'; render(); return; }
  } else refresh();
  if (!S.profile) { openMe(true); return; }
  ui.screen = ui.tab === 'practice' ? 'practice' : 'home';
  render();
}

probeVoices();
store.persist();
start();

// a new day while the app stays open: refresh Today when it comes back into view
let shownDay = today();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && today() !== shownDay) {
    shownDay = today();
    if (ui.screen === 'home') render();
  }
});

// offline support and self-updating
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('./sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) return;                  // first install: nothing to reload
    if (ui.screen === 'session') reloadPending = true; else location.reload();
  });
}
