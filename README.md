# Spanish practice

A small installable web app (PWA) for practising Spanish at A1: short daily sessions of verb forms and words from the course book. Each phone is one learner. Progress stays on the phone; there are no accounts and no server.

The brief is in [`docs/SPEC.md`](docs/SPEC.md); the clickable design prototype is [`docs/prototype-reference.html`](docs/prototype-reference.html).

## Using it

1. Open the app's address in Chrome on Android.
2. Chrome menu (⋮) → **Install app** (or **Add to Home screen**).
3. On first launch, enter your name and the page your class has reached. Change the page later from the **Up to p. N ›** pill on Today.

After the first load the app works offline. It checks the course sheet for new words and verbs whenever it opens with a connection, and updates itself when a new version is published.

## Publishing on GitHub Pages

Settings → Pages → **Deploy from a branch** → branch `main`, folder `/ (root)`. The app is then at `https://keren-estelante.github.io/spanish-practice/`.

There is no build step: the files in the repository are served as they are.

**When you change any app file, bump `VERSION` in `sw.js`** (e.g. `v1` → `v2`). That is what tells installed phones to fetch the new files. Content changes in the Google Sheet don't need this.

## Content

Each course is a Google Sheet published to the web as CSV, listed in [`js/courses.js`](js/courses.js). The app reads the **Nouns** and **Verbs** tabs (and the default page from **Settings**, B2). An item is in play when **Include** is ticked and its **Page** is at or before the phone's page. The sheet's *Unlocked* column is ignored; the app works it out itself.

- **Group** (Verbs) decides the pattern: `regular -ar`, `reflexive, -ar`, `e→ie`, `o→ue`, `u→ue`, `e→i`, `yo-go`, `special yo`, `fully irregular`, combined with `+` (e.g. `yo-go + e→ie`, `reflexive + o→ue`). `special: gustar-type` verbs are left out of practice.
- **Present** holds six forms separated by commas. Use `—` for a form that doesn't exist (weather verbs).
- **Synonyms** need no column: words whose English meanings overlap (split on `;` or `,`) are accepted for each other. Masculine/feminine pairs such as *esposo/esposa* are not treated as synonyms even though both mean "spouse".

To add a course (e.g. a second book), publish its sheet the same way and add an entry to `COURSES` in `js/courses.js`. The course dropdown then offers both.

## Restyling

Every colour, font, size, corner and spacing value is a CSS custom property in [`css/tokens.css`](css/tokens.css). Change that file only. Components in `css/app.css` use those tokens.

## Code

| File | What it does |
|---|---|
| `js/check.js` | Answer checking and feedback text (diagnoses from the prototype) |
| `js/engine.js` | Spaced repetition, the daily session, practice rounds, "known" |
| `js/content.js` | Reads and caches the course sheet |
| `js/app.js` | Screens and session flow |
| `js/audio.js` | Spanish speech (never falls back to a non-Spanish voice) |
| `js/store.js` | Progress in the phone's local storage |
| `sw.js` | Offline cache and updates |

Run the tests with `npm test` (Node 20+, no dependencies). To try the app locally: `npm run serve`, then open http://localhost:8080.

Fonts: Inter and Source Serif 4, both under the SIL Open Font License, self-hosted in `fonts/` so they work offline.
