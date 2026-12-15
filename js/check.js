// Answer checking and feedback text.
// Ported from the design prototype (diagnose, diagnoseNoun, ruleFor, nextLine).

export const PS = ['yo', 'tú', 'él / ella', 'nosotros', 'vosotros', 'ellos / ellas'];
export const RP = ['me', 'te', 'se', 'nos', 'os', 'se'];
export const END = {
  ar: ['o', 'as', 'a', 'amos', 'áis', 'an'],
  er: ['o', 'es', 'e', 'emos', 'éis', 'en'],
  ir: ['o', 'es', 'e', 'imos', 'ís', 'en']
};
export const GROUPS = [
  { id: 'ar',   name: 'Regular -ar' },
  { id: 'er',   name: 'Regular -er' },
  { id: 'ir',   name: 'Regular -ir' },
  { id: 'eie',  name: 'e → ie' },
  { id: 'oue',  name: 'o → ue' },
  { id: 'ei',   name: 'e → i' },
  { id: 'go',   name: 'Yo-go' },
  { id: 'yo',   name: 'Other special yo' },
  { id: 'irr',  name: 'Fully irregular' },
  { id: 'refl', name: 'Reflexive' }
];
export const G = Object.fromEntries(GROUPS.map(g => [g.id, g]));
export const STEM_CHANGES = ['eie', 'oue', 'ei'];
export const ACCENT_KEYS = ['á', 'é', 'í', 'ó', 'ú', 'ñ'];

export const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
export const plain = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
export const normalise = s => String(s).trim().toLowerCase()
  .replace(/[.!¡?¿,;:"“”]/g, '').replace(/\s+/g, ' ').trim();
export const who = p => PS[p].split(' ')[0];

export function lev(a, b) {
  const m = a.length, n = b.length;
  const d = Array.from({ length: m + 1 }, (_, i) => [i]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[m][n];
}

/** Turn a sheet note into a sentence: "masculine although…" → "Masculine although….". */
export const sentence = s => {
  s = (s || '').trim();
  if (!s) return '';
  s = cap(s);
  return /[.!?)]$/.test(s) ? s : s + '.';
};

// ---------- Verbs ----------

const scOf = v => v.groups.find(x => STEM_CHANGES.includes(x));
export const scLabel = v => {
  const sc = scOf(v);
  if (!sc) return '';
  return sc === 'oue' && v.uue ? 'u → ue' : G[sc].name;
};

/** Change the last stem vowel the way this verb's stem change would. */
function changeStem(stem, sc) {
  if (sc === 'oue') {
    const i = Math.max(stem.lastIndexOf('o'), stem.lastIndexOf('u'));
    return i < 0 ? null : stem.slice(0, i) + 'ue' + stem.slice(i + 1);
  }
  const i = stem.lastIndexOf('e');
  if (i < 0) return null;
  return stem.slice(0, i) + (sc === 'ei' ? 'i' : 'ie') + stem.slice(i + 1);
}
/** A stem change a learner might wrongly apply to a regular verb (e→ie or o→ue). */
function guessStemChange(stem) {
  const i = Math.max(stem.lastIndexOf('e'), stem.lastIndexOf('o'));
  if (i < 0) return null;
  return stem.slice(0, i) + (stem[i] === 'e' ? 'ie' : 'ue') + stem.slice(i + 1);
}

/** Group label shown after answering (never before: it gives the pattern away). */
export function chipText(v) {
  if (v.refl && v.groups.length === 1) return 'Reflexive · -' + v.g;
  return v.groups.map(x => x === 'oue' && v.uue ? 'u → ue' : G[x].name).join(' + ');
}

/** Explains only the rules that apply to THIS person. */
export function ruleFor(v, p) {
  const w = who(p), t = v.groups, parts = [];
  const sc = scOf(v);
  if (t.includes('irr')) parts.push('fully irregular, so this form is learned by heart');
  else if (p === 0 && t.includes('go')) parts.push('yo-go: the yo form ends in -go' + (sc ? ', with no stem change' : ''));
  else if (p === 0 && t.includes('yo')) parts.push('only the yo form is special');
  else {
    if (sc) parts.push(p === 3 || p === 4
      ? `${w} keeps the original stem (${scLabel(v)} only happens in yo, tú, él and ellos)`
      : `the stem changes ${scLabel(v)}`);
    parts.push(`${w} + -${v.g} → -${END[v.g][p]}`);
  }
  if (v.refl) parts.push(`with ${RP[p]} before it`);
  return cap(v.inf) + ': ' + parts.join('; ') + '.';
}

const SUBJ = [['yo'], ['tu'], ['el', 'ella', 'usted'], ['nosotros', 'nosotras'], ['vosotros', 'vosotras'], ['ellos', 'ellas', 'ustedes']];

/** Diagnose a typed verb form. Returns null for an empty answer. */
export function diagnose(v, p, raw) {
  let a = normalise(raw);
  if (!a) return null;
  const want = v.forms[p], w = a.split(' ');
  if (w.length >= 2) {
    const pi = SUBJ.findIndex(s => s.includes(plain(w[0])));
    if (pi > -1) {
      if (pi !== p) return { k: 'person', a: w[0] };
      a = w.slice(1).join(' ');
    }
  }
  if (a === want) return { k: 'ok' };
  if (plain(a) === plain(want)) return { k: 'accent' };
  const sc = scOf(v);
  // two patterns mixed: a yo-go verb that also changes its stem (tener → "tiengo")
  if (p === 0 && v.groups.includes('go') && sc) {
    const pr = v.refl ? RP[0] + ' ' : '';
    const cs = changeStem(v.stem, sc);
    if (cs && plain(a) === plain(pr + cs + 'go')) return { k: 'mixed' };
  }
  const pre = v.refl ? RP[p] + ' ' : '';
  if (v.refl && plain(a) === plain(want.slice(pre.length))) return { k: 'pron' };
  const op = v.forms.findIndex((f, i) => i !== p && f && plain(f) === plain(a));
  if (op > -1) return { k: 'other', op };
  if (v.irregular && plain(a) === plain(v.reg[p])) return { k: 'regtrap' };
  if (sc && (p === 3 || p === 4) && v.forms[1]) {
    const tu = v.forms[1].slice(pre ? RP[1].length + 1 : 0);
    const boot = pre + tu.slice(0, -END[v.g][1].length) + END[v.g][p];
    if (plain(a) === plain(boot)) return { k: 'boot' };
  }
  if (!v.irregular) {
    const cs = guessStemChange(v.stem);
    if (cs && plain(a) === plain(pre + cs + END[v.g][p])) return { k: 'regchange', cs };
  }
  for (const g2 of ['ar', 'er', 'ir'])
    if (g2 !== v.g && plain(a) === plain(pre + v.stem + END[g2][p])) return { k: 'ending', g2 };
  if (lev(plain(a), plain(want)) === 1) return { k: 'typo', a: raw.trim() };
  return { k: 'wrong' };
}

/** Retype check for verbs: accents optional, letters must be right. */
export const verbRetypeOk = (v, p, raw) => plain(normalise(raw)) === plain(v.forms[p]);

// ---------- Nouns ----------

const ARTICLES = ['el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas'];
const INDEF = { el: 'un', la: 'una', los: 'unos', las: 'unas' };
const GENDER_NAME = { m: 'masculine', f: 'feminine', 'm pl': 'masculine plural', 'f pl': 'feminine plural', 'm/f': 'masculine or feminine' };
const GENDER_ART = { m: 'el', f: 'la', 'm pl': 'los', 'f pl': 'las' };

export const nounWant = n => n.art + ' ' + n.word;
/** What to read aloud: "el/la estudiante" is read as "el estudiante". */
export const nounSpoken = n => nounWant(n).replace('el/la ', 'el ');

/** Meanings: split English on ; or , — trim, lowercase, drop a leading "the". */
export const meanings = en => en.split(/[;,]/).map(x => x.trim().toLowerCase().replace(/^the /, '')).filter(Boolean);

/** "kitchen" → "the kitchen"; "boy, child" → "the boy, the child". Capitalised items (Monday) stay as they are. */
export const englishPrompt = en => en.split(/([;,])/).map(seg => {
  if (seg === ';' || seg === ',') return seg;
  const t = seg.trim();
  if (!t) return '';
  return ' ' + (/^[a-z]/.test(t) && !/^the /.test(t) ? 'the ' + t : t);
}).join('').trim();

/** Gender pairs like esposo / esposa overlap in English ("spouse") but are not synonyms. */
const isGenderPair = (a, b) => a.gender !== b.gender && plain(a.word).slice(0, -1) === plain(b.word).slice(0, -1);

/** Words whose English meanings overlap are synonyms. */
export function synonymsOf(n, pool) {
  const mine = meanings(n.en);
  return pool.filter(x => x !== n && x.word !== n.word && !isGenderPair(n, x) && meanings(x.en).some(m => mine.includes(m)));
}

export function diagnoseNoun(n, raw, allNouns) {
  const a = normalise(raw);
  if (!a) return null;
  const t = a.split(' ');
  const art = ARTICLES.includes(t[0]) ? t[0] : null;
  const w = art ? t.slice(1).join(' ') : a;
  if (!w) return null;
  const check = (x, loose) => {
    const okArts = x.art === 'el/la' ? ['el', 'la', 'un', 'una'] : [x.art, INDEF[x.art]];
    const exact = w === x.word, accent = plain(w) === plain(x.word);
    const typo = loose && lev(plain(w), plain(x.word)) === 1;
    if (!(exact || accent || typo)) return null;
    const syn = x !== n ? x : null;
    if (!art) return { k: 'noart', syn };
    if (!okArts.includes(art)) return { k: 'art', a: art, syn };
    return exact ? { k: 'ok', syn } : accent ? { k: 'accent', syn } : { k: 'typo', a: raw.trim(), syn };
  };
  const syns = synonymsOf(n, allNouns);
  const hit = check(n, false) || syns.map(x => check(x, false)).find(Boolean)
    || check(n, true) || syns.map(x => check(x, true)).find(Boolean);
  if (hit) return hit;
  const m = allNouns.find(x => x !== n && x.word !== n.word && plain(x.word) === plain(w));
  if (m) return { k: 'othernoun', m };
  return { k: 'wrong' };
}

/** Retype check for nouns: article and letters must be right, accents optional. */
export function nounRetypeOk(n, raw, allNouns) {
  const d = diagnoseNoun(n, raw, allNouns);
  return !!d && (d.k === 'ok' || d.k === 'accent');
}

function articleLine(x) {
  const g = x.gender, art = x.art === 'el/la' ? 'el or la' : x.art;
  if (GENDER_ART[g] && GENDER_ART[g] !== x.art) return `${cap(x.word)} takes ${art}.`;
  return `${cap(x.word)} is ${GENDER_NAME[g] || 'masculine or feminine'}, so it takes ${art}.`;
}

// ---------- Feedback ----------

export const ALMOST = ['accent', 'typo', 'art', 'noart'];
export const GOOD = ['ok', 'recok'].concat(ALMOST);
export const isGood = r => GOOD.includes(r.k);

/** The "what happens next" line. */
export function nextLine(r, sure, drill) {
  const base = drill ? 'Counts as drilled. A mixed round will make it known' : 'Counts toward known';
  switch (r.k) {
    case 'recok': return "Next time you'll be asked to say it in Spanish.";
    case 'ok': return sure ? base + '.' : base + ", with extra practice since you weren't sure.";
    case 'typo': return base + '.';
    case 'accent': return base + ', with extra practice for the accent.';
    case 'art': case 'noart': return base + ', with extra practice for the article.';
    default: return "We'll try this again in a few cards, and again next time you practise.";
  }
}

/** Retype needed whenever the right answer wasn't produced, except a plain typo; never on recognition cards. */
export const needsRetype = r => !['ok', 'typo', 'recok', 'recno'].includes(r.k);

function tone(r) {
  if (r.k === 'idk' || r.k === 'recno') return 'blue';
  if (r.k === 'ok' || r.k === 'recok') return 'green';
  if (ALMOST.includes(r.k)) return 'yellow';
  return 'red';
}
function verdictText(r, head) {
  const t = tone(r);
  if (t === 'blue') return head;
  return (t === 'green' ? '✓ ' : t === 'yellow' ? '≈ ' : '✗ ') + head;
}
function retypeKind(r, sure) {
  if (!needsRetype(r)) return null;
  if (ALMOST.includes(r.k)) return 'almost';
  if (r.k === 'idk') return 'gentle';
  return sure ? 'sure' : 'gentle';
}

/** Feedback for a verb-form card. */
export function verbFeedback(v, p, r, sure, drill) {
  let head = '', body = '', body2 = '';
  const note = sentence(v.notes);
  switch (r.k) {
    case 'ok': head = 'Correct'; break;
    case 'accent': head = 'Almost — mind the accent'; body = 'Same word, written with an accent.'; break;
    case 'typo': head = 'Looks like a typo'; body = `You typed “${r.a}”.`; break;
    case 'person': head = 'Different person'; body = `That's the right form for ${who(p)}.`; body2 = `You started with “${r.a}”, which is a different person.`; break;
    case 'other': head = 'Right verb, wrong person'; body = `That's the right form for ${who(p)}.`; body2 = `What you typed is the ${who(r.op)} form.`; break;
    case 'regtrap': head = 'That would follow the rule — but not here'; body = ruleFor(v, p); break;
    case 'boot': head = 'Outside the boot';
      body = `Nosotros and vosotros keep the original stem (${v.forms[3]}, ${v.forms[4]}). The change is only in ${v.forms[1]}, ${v.forms[2]}, ${v.forms[5]}`
        + (v.groups.includes('go') ? '.' : ` and ${v.forms[0]}.`); break;
    case 'mixed': head = 'Two patterns mixed up';
      body = `${cap(v.inf)} has two patterns. Yo is yo-go, with no stem change: ${v.forms[0]}. The ${scLabel(v)} change is only in ${v.forms[1]}, ${v.forms[2]}, ${v.forms[5]}.`; break;
    case 'regchange': head = "This one doesn't change"; body = `${cap(v.inf)} is a regular -${v.g} verb: the stem stays ${v.stem}-.`; break;
    case 'ending': head = 'Endings from the wrong group'; body = `Those are -${r.g2} endings; ${v.inf} is an -${v.g} verb.`; break;
    case 'pron': head = "Don't forget the pronoun"; body = `Reflexive verbs need ${RP[p]} before the form.`; break;
    case 'idk': head = "Let's learn this one"; body = [ruleFor(v, p), note].filter(Boolean).join(' '); break;
    default: head = 'Not quite'; body = [ruleFor(v, p), note].filter(Boolean).join(' ');
  }
  return {
    tone: tone(r), verdict: verdictText(r, head), answer: v.forms[p], spoken: v.forms[p],
    body, body2, next: nextLine(r, sure, drill), retype: retypeKind(r, sure)
  };
}

/** Feedback for a word card (English → Spanish, or recognition). */
export function nounFeedback(n, r, sure, pool) {
  const t = r.syn || n;
  let head = '', body = '';
  const note = sentence(t.note);
  const others = [n].concat(synonymsOf(n, pool)).filter(x => x !== t).map(nounWant);
  const alsoLine = others.length ? `Also right: ${others.join(', ')}.` : '';
  switch (r.k) {
    case 'ok': head = 'Correct'; body = [alsoLine, note].filter(Boolean).join(' '); break;
    case 'accent': head = 'Almost — mind the accent'; body = [`It's ${nounWant(t)}.`, note].filter(Boolean).join(' '); break;
    case 'typo': head = 'Looks like a typo'; body = `You typed “${r.a}”.`; break;
    case 'noart': head = 'Add the article'; body = ['Nouns are learned with el or la.', articleLine(t), note].filter(Boolean).join(' '); break;
    case 'art': head = 'Right word, wrong article'; body = [articleLine(t), note].filter(Boolean).join(' '); break;
    case 'othernoun': head = "That's a different word"; body = `${nounWant(r.m)} means “${meanings(r.m.en).join(', ')}”.`; break;
    case 'recok': head = 'Good'; break;
    case 'recno': head = "Let's learn this one"; break;
    case 'idk': head = "Let's learn this one"; body = note; break;
    default: head = 'Not quite'; body = note;
  }
  return {
    tone: tone(r), verdict: verdictText(r, head), answer: nounWant(t), spoken: nounSpoken(t),
    body, body2: '', next: nextLine(r, sure, false), retype: retypeKind(r, sure)
  };
}
