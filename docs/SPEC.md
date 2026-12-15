# Spanish practice app — MVP spec

_Written 15 Dec 2026, after the design round in Claude. Owner: Keren._

This is the full brief for building the app. The clickable prototype (`prototype-reference.html`, next to this file) shows every screen and contains working answer-checking and feedback logic; reuse that logic rather than reinventing it, but rebuild the app properly (see §2 and §10).

---

## 1. What it is

A small practice app for a family learning Spanish at A1 level in Valencia: Keren, her husband Nir, and their daughter (14). Each person practises on their own Android phone. Short daily sessions of verb forms and nouns, built around the course book they're studying.

- Interface language: English (British spelling: "practise" verb, "practice" noun).
- Each phone = one learner. No accounts, no sync, no server.
- Must work offline after the first load.

## 2. Platform

- **Installable web app (PWA)**, hosted free on **GitHub Pages** from `github.com/keren-estelante/spanish-practice`.
- Opened in Chrome on Android → "Install" → own icon, full screen, works offline, updates itself. Same link works on a computer.
- **Progress** lives in the phone's local storage (IndexedDB or localStorage). Export/import backup is out of MVP.
- **Content** comes from a Google Sheet published to the web as CSV (see §3), cached for offline use, refreshed when online.
- Plain HTML/CSS/JS or a light framework is fine; keep it simple, no backend. Must be easy for Keren to restyle later (see §10).

## 3. Content

### Source
One Google Sheet **per course/book**, all with the same structure. MVP has one course:
- **Español en marcha 1**, 4th ed. (SGEL), A1 — sheet "Spanish practice app — content", ID `1ypvpGhqPn-FuWTZjeLhaXe0DuWsLFfAt9QhlzhGUTK8`.
- Published to the web as CSV; the app reads the **Nouns** and **Verbs** tabs:
  - Nouns: `https://docs.google.com/spreadsheets/d/e/2PACX-1vQXDtGACpEhREVDiZ_rtQdj66E7_kGsRbaITEaLQmy0PblcanUCOfc5KBzAv8XmQaQXK4qZ5ANLWNeV/pub?gid=1&single=true&output=csv` (checked: header row + 328 rows, plus empty rows at the end, which the app should skip).
  - Verbs: `https://docs.google.com/spreadsheets/d/e/2PACX-1vQXDtGACpEhREVDiZ_rtQdj66E7_kGsRbaITEaLQmy0PblcanUCOfc5KBzAv8XmQaQXK4qZ5ANLWNeV/pub?gid=2&single=true&output=csv` (checked: header row + 77 verbs, plus empty rows at the end).
  - The CSV address redirects to googleusercontent.com; fetch with redirects followed.
- The daughter will later get her own sheet (different book, same structure); the course dropdown then lists both.

### Tabs and columns
**Settings**: `Up to page` (B2) — only the default for a new phone now (see §4, Settings screen). Book name, last updated, notes.

**Nouns** (A–M): Word with article · Word · Article (`el`, `la`, `los`, `las`, `el/la`) · Gender (`m`, `f`, `m pl`, `f pl`, `m/f`) · English · Unit · Section · Page · Category · Notes · Source · Include (checkbox) · Unlocked (formula; the app should compute this itself from Page ≤ the phone's page, and ignore this column).

**Verbs** (A–K): Infinitive · English · Group (one or more tags, see §6) · Present (six forms: yo, tú, él, nosotros, vosotros, ellos; space- or comma-separated) · Unit · Section · Page · Notes · Source · Include · Unlocked (ignore, as above).

### Rules
- An item is in play only if **Include** is ticked **and** its **Page ≤ the phone's "covered up to" page**.
- The app must know each verb's pattern from the Group column, never from notes.
- **Synonyms:** words whose English meanings overlap are synonyms. Split English on `;` or `,`, trim, lowercase, drop a leading "the". If any meaning matches, either word is accepted when asked from English. No extra column needed; two rows with the same English are synonyms. Current pairs: fridge (frigorífico/nevera), husband (marido/esposo), wife (mujer/esposa), bedroom (dormitorio/habitación), boy (niño/chico), girl (niña/chica), floor (piso/planta).
- Notes (e.g. "masculine although it ends in -a") are shown in feedback.
- Book page index for reference (units start at): 0:8, 1:12, 2:22, 3:32, 4:42, 5:52, 6:62, 7:72, 8:82, 9:92, 10:102. Sections A–D are 2 pages each from the unit start.

## 4. Screens (MVP)

Tab bar with two tabs: **Today** and **Practice**. (Verbs reference, Progress screen, "Recently learned", class log and backup are later.)

### First launch / "You and your course"
Asked on first launch; reachable later from the home header pill.
- Back link ("‹ Back") at top: leaves without saving.
- Title: "You and your course".
- **Your name** (text field).
- **Course** (dropdown; disabled while there's only one option): "Español en marcha 1".
- **We've covered up to page**: − button, number field, + button, spanning the full width.
- **Save** button (applies changes; Back discards them).
- No explanatory text under the title.
- Stored on the phone. Each learner moves their own page; nobody depends on anyone else.

### Today (home)
Everything fits on one screen without scrolling; cards fill the height (the "Last 7 days" chart grows to take spare space; no empty band at the bottom).
1. **Header row:** "{Name}'s Spanish · A1" (title font, 18) and a pill button "Up to p. {N} ›" that opens the settings screen.
2. **Session card** (dark navy):
   - Title: **"Un poco cada día"** (title font, 26, never breaks across lines; `lang="es"`).
   - Beside it, small: "10 cards · 4 min" (wraps below the title on narrow screens rather than splitting the title).
   - Body: "8 things you learned are starting to fade. A quick review now makes them stick for weeks. Plus 2 new." (numbers come from the day's actual session.)
   - Button: **"Start today's cards"**.
   - **After today's cards are done:** same title; the "10 cards · 4 min" line is hidden; body: "Today's cards are done. A little extra still helps."; button: **"Practise a bit more"** (still the primary button, same size). Never say "Done for today".
3. **Last 7 days**: rolling window ending today; one bar per day = cards answered; solid = daily session finished, lighter = practised but not finished; today shown dashed if nothing yet. Right side: "Practised N of the last 7 days". No streaks.
4. **What you know**: subtitle "Out of everything up to p. {N}. The total grows as your class moves on."
   - **Verb forms**: big number "62 of 156" + progress bar + "Known means you got it right in a mixed round, and still got it right when it came back about a week later."
   - **Words**: "38 of 151" + bar + "Known means you typed it in Spanish with the right el or la, and still could when it came back a week later."

### Practice
- Title "Practice". Two tabs: **Verb forms** and **Words**.
- Short intro line per tab:
  - Verb forms: "One group is a drill: good for learning a pattern. Two or more make a mixed round, which is what turns forms into known."
  - Words: "Review words by topic. Cards ask both ways: English to Spanish (type it with el or la), and Spanish to English."
- Row with "N of M groups selected" / "N of M topics selected" and a **Select all / Clear all** link.
- Checkbox rows: group (or topic) name, examples, count. **All selected by default.**
- Bottom bar: one Start button whose label says what it is: "Start · mixed, all groups", "Start · mixed, 3 groups", "Start · drill: e → ie", "Start · all topics", "Pick a group".

### Session
- Top bar: close (×), label ("Today's session", "Mixed round · all groups", "Drill · e → ie", "Words · 3 topics"), counter "3 / 10", progress bar.
- **Card prompt:**
  - Verb form: card kind ("Review" / "New form"; nothing in Practice rounds), person + infinitive + English meaning. **No group label before answering** (it gives the pattern away); it appears after checking.
  - Word, English → Spanish: topic chip, English ("the kitchen"), hint "Type it in Spanish, with el or la." If it has synonyms: "You've learned 2 words for this. Either one counts. Type it with el or la."
  - Word, Spanish → English (recognition, used for new words): word with article + play button, "What does it mean? Think of the answer, then check." Button **"Show the meaning"** (Enter). Then the meaning + note, and **"I knew it" / "I didn't"** (no keyboard shortcuts for these two).
- **Answer field** + accent keys row (á é í ó ú ñ) under it.
- Buttons: **Sure** (Enter) / **Not sure** (Shift+Enter), and "I don't know" link.
- After checking: feedback box (§7), optional retype box (§7), **Next** button.

## 5. Learning engine

### Scheduling
- Spaced repetition per item (per verb form: 6 per verb; per noun, per direction), FSRS-style or a simpler equivalent.
- Confidence matters:
  - Right + sure → normal growth.
  - Right + not sure → counts, but a shorter interval (≈ half).
  - Accent or article slip → counts, shorter interval.
  - Typo (edit distance 1, not an accent) → counts as fully right.
  - Wrong / "I don't know" → comes back later in the same session (≈ 4–6 cards later; a confident mistake ≈ 2–3 cards later, ahead of other misses), and gets a short interval so it returns next session too. Never the very next card.

### Daily session
- About **10 cards** a day.
- When behind, the session grows gradually to a **ceiling of about 18**; the rest spreads over the following days.
- **No new items while catching up** (new items pause until the backlog clears).
- New items arrive in small daily batches (e.g. 2), mixing verb forms and words, and mixing categories (don't drill one semantic group in a block; don't show near neighbours like café/té back to back while new).
- Extra practice after the daily session pulls upcoming cards forward.

### Drill vs mixed; known
- One group selected = **drill** → right answers count as "drilled" only.
- Two or more groups (and Today) = **mixed** → can make forms known.
- **Verb form known**: right in a mixed round, and still right when it came back about a week later.
- **Word known**: typed English → Spanish with the right article, and still right about a week later. Recognition alone doesn't make it known.
- New words start with recognition (Spanish → English), then move to production.

## 6. Answer checking

Normalise: trim, lowercase, collapse spaces, strip punctuation (¡!¿?.,).

### Verb forms
Groups (a verb can have several tags, e.g. tener = yo-go + e→ie): Regular -ar, -er, -ir; e → ie; o → ue (u→ue for jugar); e → i; Yo-go; Other special yo (doy, sé, veo, -zco); Fully irregular (ser, estar, ir); Reflexive (pronoun before the verb, plus any stem change).

Diagnoses (see `diagnose()` and `ruleFor()` in the prototype):
- ok · accent (only accents differ) · typo (edit distance 1)
- **person**: starts with a subject pronoun for another person
- **other**: a correct form of this verb for another person
- **regtrap**: a regular-looking form on an irregular verb
- **boot**: stem change in nosotros/vosotros
- **mixed**: two patterns combined (e.g. tiengo)
- **regchange**: stem change on a regular verb
- **ending**: endings from another group
- **pron**: reflexive pronoun missing
- otherwise "not quite", with the rule for that person.

Explanations describe only the person asked (tener yo = yo-go, no stem change). Mention another form of the verb only when the mistake came from it.

### Words (English → Spanish)
- Parse a leading article (el, la, los, las, un, una, unos, unas). For el/la words both are fine; un/una count as right.
- Try the asked word, then its synonyms (exact/accent first, then typo).
- Results: ok · accent · typo · **noart** (no article) · **art** (wrong article) · **othernoun** (a different word from the list: "That's a different word") · wrong.
- Feedback about articles uses the word actually typed (e.g. "la frigorífico" → about frigorífico).

## 7. Feedback

### Feedback box (top to bottom)
1. **Verdict**: small coloured label at the top (13px, semibold) with an icon: "✓ Correct", "≈ Looks like a typo", "✗ Not quite"…
2. **The correct answer**: biggest thing in the box (title font, 24), with the play button on the same row, right-aligned.
3. **Explanation**: body text, dark. Hidden when empty. Can have two lines (e.g. wrong person).
4. **What happens next**: muted grey, with extra space above it. No divider, no icons.

Box colour is the main signal: green = right, yellow = almost, red = wrong, **blue = "I don't know" / "I didn't"** (not a mistake).

Also under verb feedback: "See all forms of {verb}" link → table of six forms, irregular ones highlighted, asked row marked.

### Microcopy

| What happened | Box | Verdict | What happens next | Retype? |
|---|---|---|---|---|
| Right, sure | Green | ✓ Correct | Counts toward known. | No |
| Right, not sure | Green | ✓ Correct | Counts toward known, with extra practice since you weren't sure. | No |
| Typo | Yellow | ≈ Looks like a typo (explanation: You typed "…".) | Counts toward known. | No |
| Missing accent | Yellow | ≈ Almost — mind the accent | Counts toward known, with extra practice for the accent. | Yes |
| Wrong article | Yellow | ≈ Right word, wrong article | Counts toward known, with extra practice for the article. | Yes |
| Missing article | Yellow | ≈ Add the article | Counts toward known, with extra practice for the article. | Yes |
| Wrong (sure or not) | Red | ✗ + diagnosis | We'll try this again in a few cards, and again next time you practise. | Yes |
| "I don't know" | Blue | Let's learn this one | We'll try this again in a few cards, and again next time you practise. | Yes |
| Recognition: I knew it | Green | ✓ Good | Next time you'll be asked to say it in Spanish. | No |
| Recognition: I didn't | Blue | Let's learn this one | We'll try this again in a few cards, and again next time you practise. | No |

In a single-group drill, "Counts toward known" becomes "Counts as drilled. A mixed round will make it known" (same endings).

Diagnosis verdicts: Not quite · Right verb, wrong person · Different person · Two patterns mixed up · Outside the boot · This one doesn't change · That would follow the rule — but not here · Endings from the wrong group · Don't forget the pronoun · That's a different word.

Wrong person explanation, two lines: "That's the right form for yo." / "What you typed is the ellos form."

### Retype step
- Required whenever the right answer wasn't produced, **except a plain typo**, and except recognition cards.
- Prompts:
  - Wrong and sure: "**You were sure, but it's different.** A correction sticks best when you type it right away:"
  - Wrong and not sure / "I don't know": "**Type it once to start learning it:**"
  - Missing accent or article: "**Type it once the right way:**"
- Accepts the answer without accents (letters and article must be right).
- Neutral grey border (never red). Accent keys under the field, staying visible after success.
- On success: a neutral grey ✓ inside the field on the right, and Next becomes enabled. No extra text.

## 8. Keyboard, focus, layout behaviour
- Enter = Sure, Shift+Enter = Not sure. On recognition cards Enter = Show the meaning. After feedback, Enter = Next.
- Shortcut hints ("Enter", "Shift + Enter") under button labels on computers only (pointer: fine + hover). Phone keyboards can't send Shift+Enter; buttons do the job there.
- After checking, focus leaves the answer field (so attention goes to feedback); if a retype is needed, focus goes straight to the retype field. On the next card, focus returns to its answer field.
- Accent keys insert at the cursor and keep focus in the field.
- **Nothing on a card appears or disappears on its own while you're on it**; height changes only follow something you did.

## 9. Audio
- Read Spanish with the browser's speech synthesis, **always a real Spanish voice** (prefer es-ES, then any es-*; prefer Google/natural/neural voices). Never fall back to the default voice (it reads Spanish with an English accent).
- Correct answers are read automatically; a play button on feedback and on recognition cards.
- When audio can't play: the speaker becomes grey with a ×; it stays tappable; tapping shows a small dark bubble under the row with the reason (tap again / elsewhere / Next closes it). Auto-reading stays silent.

| Cause | Message |
|---|---|
| No voices at all (in-app viewers) | Audio doesn't work in this viewer. Open in Chrome. |
| Phone with no Spanish voice | Add Spanish in your phone's Settings → Text-to-speech. |
| Computer with no Spanish voice | No Spanish voice on this computer. Open in Chrome. |
| Online-only voice while offline | Spanish audio needs the internet here. Check your connection. |
| Playback failed | Couldn't play the audio. Try again. (next tap retries) |

## 10. Design system
All visual values live in **one style file** (CSS custom properties / tokens), so a restyle is a single-file change. Build screens from a few reusable components (card, buttons, feedback box, checkbox row, field).

- **Fonts:** Source Serif 4 (600) for titles; Inter (400/500/600) for everything else. No monospace or display fonts anywhere.
- **Type scale:** page titles and the session title 26; app name and card titles 18; feedback answer 24; counts 22; body 14–15; small labels 13; hints 11–12. Sentence case everywhere (no all-caps).
- **Spacing:** 16px from the screen edge for all content, the tab bar and bottom bars; 12px between cards.
- **Corners:** large cards 14, cards 12, buttons and feedback boxes 10, fields and small buttons 8; pills fully round.
- **Colours:** ink `#14213A`; secondary text `#4A5670` / `#5B6880`; borders `#D3DBE5` / `#C9D2DD`; page background `#F3F5F8`; surfaces white; accent blue `#1F5FBF`.
  Feedback: green `#DDF2E8` / border `#16704A` / text `#11573A`; yellow `#FFF3D6` / `#8F5A00` / `#6E4500`; red `#FBE7E4` / `#C0392B` / `#9B2C20`; blue `#EAF0FA` / `#1F5FBF` / `#174A95`.
- Touch targets at least 44px. Thumb-friendly; a useful session in about 3 minutes.

## 11. Out of MVP (later)
Verbs reference tab; Progress screen; "Recently learned" cards; export/import backup; verb meanings; "Welcome back" state after a break; sentences with blanks; listening/dictation; useful phrases; class log (photo or text after each class); more tenses; sync between devices; natural pre-recorded audio.

## 12. Open items
None at handoff.
