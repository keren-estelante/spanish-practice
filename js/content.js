// Content: reads the course's Google Sheet (published as CSV), caches it on the phone.
import { END, RP, plain } from './check.js';

/** RFC 4180-ish CSV parser (quoted fields, doubled quotes, CRLF). */
export function parseCSV(text) {
  const rows = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

/** Rows as objects keyed by a short column name, matched on the header's start. */
function table(text, cols) {
  const rows = parseCSV(text.replace(/^﻿/, ''));
  if (!rows.length) return [];
  const head = rows[0].map(h => h.trim().toLowerCase());
  const idx = Object.fromEntries(Object.entries(cols).map(([key, [prefix, fallback]]) => {
    let i = head.indexOf(prefix);                          // exact name first ("word", not "word with article")
    if (i < 0) i = head.findIndex(h => h.startsWith(prefix));
    return [key, i > -1 ? i : fallback];
  }));
  return rows.slice(1).map(r => Object.fromEntries(Object.keys(cols).map(k => [k, (r[idx[k]] || '').trim()])));
}

const truthy = s => /^(true|yes|1|x|✓|☑)$/i.test(String(s).trim());
const num = s => { const n = parseInt(String(s).replace(/[^\d]/g, ''), 10); return isNaN(n) ? 0 : n; };

/** Group column → tags. Returns null for verbs that aren't practised as normal forms (gustar-type). */
export function parseGroups(text, ending) {
  const t = String(text).toLowerCase().replace(/->|=>/g, '→').replace(/\s*→\s*/g, '→');
  if (/gustar/.test(t)) return null;
  const tags = [];
  let uue = false;
  if (/reflexive/.test(t)) tags.push('refl');
  if (/irregular/.test(t)) tags.push('irr');
  if (/yo-go|yo go/.test(t)) tags.push('go');
  if (/special yo/.test(t)) tags.push('yo');
  if (/e→ie/.test(t)) tags.push('eie');
  if (/o→ue/.test(t)) tags.push('oue');
  if (/u→ue/.test(t)) { tags.push('oue'); uue = true; }
  if (/e→i(?!e)/.test(t)) tags.push('ei');
  const special = tags.some(x => x !== 'refl');
  if (!special && !tags.includes('refl')) tags.push(ending);   // plain regular verb
  return { tags, uue, special };
}

export function buildVerb(r) {
  const inf = r.inf.toLowerCase();
  const refl = /se$/.test(inf) && /reflexive/i.test(r.group);
  const base = refl ? inf.slice(0, -2) : inf;
  const g = plain(base.slice(-2));
  if (!END[g]) return null;
  const parsed = parseGroups(r.group, g);
  if (!parsed) return null;
  const stem = base.slice(0, -2);
  const reg = END[g].map((e, i) => (refl ? RP[i] + ' ' : '') + stem + e);
  let forms = r.present.split(/\s*,\s*/);
  if (forms.length !== 6) forms = r.present.split(/\s+/);
  if (forms.length !== 6) {
    // reflexive forms split on spaces: "me levanto te levantas …"
    const w = r.present.replace(/,/g, ' ').split(/\s+/).filter(Boolean);
    forms = w.length === 12 ? [0, 1, 2, 3, 4, 5].map(i => w[2 * i] + ' ' + w[2 * i + 1]) : [];
  }
  if (forms.length !== 6) return null;
  // "—" (or empty) marks a form that doesn't exist (weather verbs: only llueve)
  forms = forms.map(f => (/^[—–-]*$/.test(f.trim()) ? '' : f.trim().toLowerCase()));
  let groups = parsed.tags;
  if (!parsed.special && refl) groups = ['refl'];
  const irregular = forms.some((f, i) => f && f !== reg[i]);
  return {
    inf, en: r.en, groups, refl, g, stem, reg, forms, irregular, uue: parsed.uue,
    page: num(r.page), unit: r.unit, notes: r.notes, include: truthy(r.include)
  };
}

export function buildNoun(r) {
  let art = r.art.toLowerCase().replace(/\s+/g, '');
  let word = r.word.trim();
  if (!word && r.full) word = r.full.replace(/^(el\/la|el|la|los|las)\s+/i, '');
  if (!word || !art) return null;
  return {
    art, word, gender: r.gender.toLowerCase().trim(), en: r.en, unit: r.unit,
    page: num(r.page), cat: r.cat || 'other', note: r.notes, include: truthy(r.include)
  };
}

export function buildContent(nounsCsv, verbsCsv) {
  const nounRows = table(nounsCsv, {
    full: ['word with', 0], word: ['word', 1], art: ['article', 2], gender: ['gender', 3], en: ['english', 4],
    unit: ['unit', 5], page: ['page', 7], cat: ['category', 8], notes: ['notes', 9], include: ['include', 11]
  });
  const verbRows = table(verbsCsv, {
    inf: ['infinitive', 0], en: ['english', 1], group: ['group', 2], present: ['present', 3],
    unit: ['unit', 4], page: ['page', 6], notes: ['notes', 7], include: ['include', 9]
  });
  const nouns = nounRows.filter(r => r.word || r.full).map(buildNoun).filter(Boolean);
  const verbs = verbRows.filter(r => r.inf).map(buildVerb).filter(Boolean);
  return { nouns, verbs };
}

/** "Up to page" from the Settings tab: the row whose first cell says so. */
export function parseSettings(csv) {
  const row = parseCSV(csv).find(r => /up to page/i.test(r[0] || ''));
  return row ? num(row[1]) : 0;
}

// ---------- Loading and caching ----------

const CACHE_KEY = id => 'sp.content.' + id;

export function cachedContent(course) {
  try {
    const raw = localStorage.getItem(CACHE_KEY(course.id));
    if (!raw) return null;
    const c = JSON.parse(raw);
    return { ...buildContent(c.nouns, c.verbs), defaultPage: c.defaultPage || 0, fetchedAt: c.fetchedAt };
  } catch (e) { return null; }
}

async function getText(url) {
  const res = await fetch(url, { redirect: 'follow', cache: 'no-store' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.text();
}

/** Fetch fresh content; on success cache it. Throws when offline or the sheet can't be read. */
export async function fetchContent(course) {
  const [nouns, verbs] = await Promise.all([getText(course.nounsUrl), getText(course.verbsUrl)]);
  const built = buildContent(nouns, verbs);
  if (!built.nouns.length && !built.verbs.length) throw new Error('Empty content');
  let defaultPage = 0;
  try { defaultPage = parseSettings(await getText(course.settingsUrl)); } catch (e) { /* optional */ }
  const fetchedAt = Date.now();
  try { localStorage.setItem(CACHE_KEY(course.id), JSON.stringify({ nouns, verbs, defaultPage, fetchedAt })); } catch (e) { /* storage full */ }
  return { ...built, defaultPage, fetchedAt };
}
