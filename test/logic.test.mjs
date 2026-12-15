// Unit tests for content parsing, answer checking and scheduling: node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildContent, parseCSV, parseSettings } from '../js/content.js';
import { diagnose, diagnoseNoun, synonymsOf, verbFeedback, nounFeedback, englishPrompt, ruleFor, verbRetypeOk, nounRetypeOk, needsRetype } from '../js/check.js';
import { inPlay, planToday, record, knownStats, planVerbRound, planWordRound, requeueOffset, inGroup, nounKey, verbKey } from '../js/engine.js';

const fx = f => readFileSync(new URL('./fixtures/' + f, import.meta.url), 'utf8');
const C = buildContent(fx('nouns.csv'), fx('verbs.csv'));
const V = Object.fromEntries(C.verbs.map(v => [v.inf, v]));
const N = Object.fromEntries(C.nouns.map(n => [n.word, n]));
const all = C.nouns.filter(n => n.include);
let seed = 1; const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

test('CSV: quoted fields, empty rows skipped, gustar-type left out', () => {
  assert.deepEqual(parseCSV('a,"b, c","d ""e"""\r\n1,2,3'), [['a', 'b, c', 'd "e"'], ['1', '2', '3']]);
  assert.equal(C.nouns.length, 30);
  assert.ok(!V.gustar);
  assert.equal(V.tener.forms[0], 'tengo');
  assert.equal(V.levantarse.forms[3], 'nos levantamos');
  assert.equal(V.almorzar.include, false);
  assert.equal(parseSettings('Setting,Value\nUp to page,45\nBook,X'), 45);
});

test('groups come from the Group column', () => {
  assert.deepEqual(V.trabajar.groups, ['ar']);
  assert.deepEqual(V.levantarse.groups, ['refl']);
  assert.deepEqual(V.tener.groups.sort(), ['eie', 'go']);
  assert.deepEqual(V.acostarse.groups.sort(), ['oue', 'refl']);
  assert.deepEqual(V.vestirse.groups.sort(), ['ei', 'refl']);
  assert.deepEqual(V.ver.groups, ['yo']);
  assert.deepEqual(V.irse.groups.sort(), ['irr', 'refl']);
  assert.deepEqual(V.jugar.groups, ['oue']);
  assert.ok(V.jugar.uue);
  assert.deepEqual(V.decir.groups.sort(), ['ei', 'go']);
  assert.ok(inGroup(V.trabajar, 'ar') && !inGroup(V.levantarse, 'ar') && inGroup(V.levantarse, 'refl'));
  assert.deepEqual(V.llover.forms, ['', '', 'llueve', '', '', '']);
});

test('in play: Include ticked and page ≤ the phone page', () => {
  const pl = inPlay(C, 45);
  assert.ok(!pl.verbs.some(v => v.inf === 'almorzar' || v.inf === 'decir'));
  assert.ok(pl.verbs.some(v => v.inf === 'dormir'));
  assert.ok(!pl.nouns.some(n => n.word === 'agua'));
  assert.equal(inPlay(C, 86).forms.filter(f => f.v.inf === 'llover').length, 1);
});

test('verb diagnoses', () => {
  const d = (inf, p, a) => diagnose(V[inf], p, a).k;
  assert.equal(diagnose(V.tener, 0, '  '), null);
  assert.equal(d('tener', 0, 'tengo'), 'ok');
  assert.equal(d('tener', 0, '¡Tengo!'), 'ok');
  assert.equal(d('tener', 0, 'yo tengo'), 'ok');
  assert.equal(d('tener', 0, 'tú tengo'), 'person');
  assert.equal(d('tener', 1, 'tienés'), 'accent');
  assert.equal(d('tener', 1, 'tiens'), 'typo');
  assert.equal(d('tener', 0, 'tiengo'), 'mixed');
  assert.equal(d('venir', 0, 'viengo'), 'mixed');
  assert.equal(d('tener', 0, 'tiene'), 'other');
  assert.equal(d('tener', 0, 'teno'), 'regtrap');
  assert.equal(d('empezar', 3, 'empiezamos'), 'boot');
  assert.equal(d('volver', 4, 'vuelvéis'), 'boot');
  assert.equal(d('comer', 0, 'cuemo'), 'regchange');
  assert.equal(d('vivir', 3, 'vivemos'), 'ending');
  assert.equal(d('levantarse', 0, 'levanto'), 'pron');
  assert.equal(d('levantarse', 0, 'me levanto'), 'ok');
  assert.equal(d('acostarse', 3, 'nos acuestamos'), 'boot');
  assert.equal(d('jugar', 0, 'juego'), 'ok');
  assert.equal(d('ser', 0, 'xyz'), 'wrong');
});

test('verb feedback text', () => {
  let f = verbFeedback(V.tener, 0, diagnose(V.tener, 0, 'tiene'), true, false);
  assert.equal(f.tone, 'red');
  assert.equal(f.verdict, '✗ Right verb, wrong person');
  assert.equal(f.body, "That's the right form for yo.");
  assert.equal(f.body2, 'What you typed is the él form.');
  assert.equal(f.retype, 'sure');
  f = verbFeedback(V.tener, 0, { k: 'ok' }, false, true);
  assert.equal(f.next, "Counts as drilled. A mixed round will make it known, with extra practice since you weren't sure.");
  f = verbFeedback(V.tener, 0, { k: 'idk' }, false, false);
  assert.equal(f.tone, 'blue');
  assert.equal(f.verdict, "Let's learn this one");
  assert.equal(f.retype, 'gentle');
  assert.equal(ruleFor(V.tener, 0), 'Tener: yo-go: the yo form ends in -go, with no stem change.');
  assert.match(ruleFor(V.jugar, 1), /u → ue/);
  f = verbFeedback(V.tener, 1, diagnose(V.tener, 1, 'tienés'), true, false);
  assert.equal(f.verdict, '≈ Almost — mind the accent');
  assert.equal(f.retype, 'almost');
  assert.ok(!needsRetype({ k: 'typo' }));
  assert.ok(verbRetypeOk(V.tener, 1, 'tienes') && verbRetypeOk(V.empezar, 4, 'empezais') && !verbRetypeOk(V.tener, 1, 'tenes'));
});

test('synonyms from overlapping English, not gender pairs', () => {
  const syn = w => synonymsOf(N[w], all).map(n => n.word).sort();
  assert.deepEqual(syn('frigorífico'), ['nevera']);
  assert.deepEqual(syn('marido'), ['esposo']);
  assert.deepEqual(syn('esposa'), ['mujer']);
  assert.deepEqual(syn('dormitorio'), ['habitación']);
  assert.deepEqual(syn('niño'), ['chico']);
  assert.deepEqual(syn('niña'), ['chica']);
  assert.deepEqual(syn('piso'), ['planta']);
  assert.deepEqual(syn('abogado'), []);
  assert.deepEqual(syn('esposo'), ['marido']);
});

test('noun diagnoses', () => {
  const d = (w, a) => diagnoseNoun(N[w], a, all);
  assert.equal(d('cocina', 'la cocina').k, 'ok');
  assert.equal(d('cocina', 'una cocina').k, 'ok');
  assert.equal(d('cocina', 'cocina').k, 'noart');
  assert.equal(d('cocina', 'el cocina').k, 'art');
  assert.equal(d('salón', 'el salon').k, 'accent');
  assert.equal(d('salón', 'el saloon').k, 'typo');
  assert.equal(d('ciclista', 'la ciclista').k, 'ok');
  assert.equal(d('ciclista', 'el ciclista').k, 'ok');
  assert.equal(d('frigorífico', 'la nevera').k, 'ok');
  assert.equal(d('frigorífico', 'la nevera').syn.word, 'nevera');
  const r = d('nevera', 'la frigorífico');
  assert.equal(r.k, 'art');
  assert.equal(r.syn.word, 'frigorífico');
  assert.match(nounFeedback(N.nevera, r, true, all).body, /^Frigorífico is masculine, so it takes el\./);
  assert.equal(d('té', 'el café').k, 'othernoun');
  assert.equal(d('té', 'el zumo').k, 'wrong');
  assert.equal(d('gafas', 'las gafas').k, 'ok');
  assert.equal(d('agua', 'el agua').k, 'ok');
  assert.equal(d('agua', 'la agua').k, 'art');
  assert.match(nounFeedback(N.agua, d('agua', 'la agua'), true, all).body, /^Agua takes el\./);
  assert.ok(nounRetypeOk(N.salón, 'el salon', all) && !nounRetypeOk(N.salón, 'salón', all));
});

test('noun feedback and prompts', () => {
  let f = nounFeedback(N.mapa, { k: 'ok' }, true, all);
  assert.equal(f.verdict, '✓ Correct');
  assert.equal(f.body, 'Masculine although it ends in -a.');
  f = nounFeedback(N.marido, diagnoseNoun(N.marido, 'el esposo', all), true, all);
  assert.equal(f.answer, 'el esposo');
  assert.equal(f.body, 'Also right: el marido.');
  f = nounFeedback(N.mapa, diagnoseNoun(N.mapa, 'mapa', all), true, all);
  assert.equal(f.verdict, '≈ Add the article');
  assert.equal(f.next, 'Counts toward known, with extra practice for the article.');
  assert.equal(englishPrompt('kitchen'), 'the kitchen');
  assert.equal(englishPrompt('boy, child'), 'the boy, the child');
  assert.equal(englishPrompt('Monday'), 'Monday');
  assert.equal(englishPrompt('flat; floor (storey)'), 'the flat; the floor (storey)');
});

test('daily plan: new learner gets new items, mixed verbs and words', () => {
  const pl = inPlay(C, 45), items = {};
  const plan = planToday(pl, items, 1000, rng);
  assert.ok(plan.cards.length >= 2 && plan.cards.length <= 10);
  assert.ok(plan.cards.some(c => c.type === 'verb') && plan.cards.some(c => c.type === 'noun'));
  assert.ok(plan.cards.every(c => c.type === 'verb' || c.dir === 'rec'));
  for (let i = 1; i < plan.cards.length; i++) {
    const a = plan.cards[i - 1], b = plan.cards[i];
    if (a.type === 'noun' && b.type === 'noun') assert.notEqual(a.n.cat, b.n.cat, 'same category back to back');
  }
});

test('daily plan: catching up grows gradually, ceiling 18, no new items', () => {
  const pl = inPlay(C, 45), items = {};
  pl.forms.slice(0, 40).forEach(x => { items[x.key] = { reps: 2, lapses: 0, ivl: 3, due: 990, last: 987, mixOk: 987, known: false }; });
  const plan = planToday(pl, items, 1000, rng);
  assert.equal(plan.cards.length, 18);
  assert.equal(plan.nNew, 0);
  pl.forms.slice(14, 40).forEach(x => { delete items[x.key]; });
  const p2 = planToday(pl, items, 1000, rng);   // 14 due → 10 + 2
  assert.equal(p2.cards.length, 12);
  assert.equal(p2.nNew, 0);
});

test('daily plan: 8 due + 2 new', () => {
  const pl = inPlay(C, 45), items = {};
  pl.forms.slice(0, 8).forEach(x => { items[x.key] = { reps: 2, lapses: 0, ivl: 3, due: 999, last: 996 }; });
  const plan = planToday(pl, items, 1000, rng);
  assert.equal(plan.nReview, 8);
  assert.equal(plan.nNew, 2);
});

test('scheduling: confidence, slips, misses, known after a week in a mixed round', () => {
  const pl = inPlay(C, 45), items = {};
  const c = { type: 'verb', v: V.tener, p: 0, key: verbKey(V.tener, 0) };
  let st = record(items, c, { k: 'ok' }, true, 'mixed', 100);
  assert.equal(st.ivl, 1); assert.equal(st.mixOk, 100);
  st = record(items, c, { k: 'ok' }, true, 'mixed', 101);
  assert.equal(st.ivl, 3);
  st = record(items, c, { k: 'ok' }, false, 'mixed', 104);   // not sure: half
  assert.equal(st.ivl, 4); assert.equal(st.known, false);
  st = record(items, c, { k: 'ok' }, true, 'mixed', 108);
  assert.equal(st.known, true);
  st = record(items, c, { k: 'wrong' }, true, 'mixed', 120);
  assert.equal(st.known, false); assert.equal(st.due, 121); assert.equal(st.lapses, 1);
  // drill never makes a form known
  const d = { type: 'verb', v: V.ser, p: 0, key: verbKey(V.ser, 0) };
  for (const day of [100, 101, 104, 110, 120]) st = record(items, d, { k: 'ok' }, true, 'drill', day);
  assert.equal(st.known, false); assert.ok(st.ivl <= 3); assert.ok(st.drilled);
  // a repeat later in the same session doesn't move the schedule
  const before = JSON.stringify(items[d.key]);
  record(items, Object.assign({ again: true }, d), { k: 'ok' }, true, 'mixed', 120);
  assert.equal(JSON.stringify(items[d.key]), before);
  assert.equal(knownStats(pl, items).verbsKnown, 0);
});

test('words: recognition first, then production; known needs the right article', () => {
  const items = {}, n = N.cocina;
  record(items, { type: 'noun', n, dir: 'rec', key: nounKey(n, 'rec') }, { k: 'recok' }, false, 'mixed', 100);
  assert.equal(items[nounKey(n, 'prod')].due, 101);
  const pc = { type: 'noun', n, dir: 'prod', key: nounKey(n, 'prod') };
  record(items, pc, { k: 'ok' }, true, 'mixed', 101);
  record(items, pc, { k: 'art' }, true, 'mixed', 102);
  record(items, pc, { k: 'art' }, true, 'mixed', 110);
  assert.equal(items[pc.key].known, false);
  record(items, pc, { k: 'ok' }, true, 'mixed', 112);
  assert.equal(items[pc.key].known, true);
  const items2 = {};
  record(items2, { type: 'noun', n, dir: 'rec', key: nounKey(n, 'rec') }, { k: 'recno' }, false, 'mixed', 100);
  assert.ok(!items2[nounKey(n, 'prod')]);
  assert.equal(items2[nounKey(n, 'rec')].due, 101);
});

test('requeue offsets: confident miss 2–3, other miss 4–6', () => {
  for (let i = 0; i < 50; i++) {
    const a = requeueOffset(true), b = requeueOffset(false);
    assert.ok(a >= 2 && a <= 3); assert.ok(b >= 4 && b <= 6);
  }
});

test('practice rounds', () => {
  const pl = inPlay(C, 45);
  const r = planVerbRound(pl, {}, ['eie'], 1000, rng);
  assert.ok(r.length > 0 && r.every(c => c.v.groups.includes('eie')));
  const w = planWordRound(pl, {}, ['home'], 1000, rng);
  assert.ok(w.length > 0 && w.every(c => c.n.cat === 'home' && c.dir === 'rec'));
  const all10 = planVerbRound(pl, {}, ['ar', 'er', 'ir', 'eie', 'oue', 'ei', 'go', 'yo', 'irr', 'refl'], 1000, rng);
  assert.equal(all10.length, 10);
});
