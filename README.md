# Anar (اَنار) — A Calm, Structured Persian Primer

A Duolingo-inspired—yet calmer and far more structured—static web app for teaching **Persian (Farsi)** to English speakers, illustrated in a minimalist Beatrix Potter watercolor aesthetic and set in traditional Iranian elementary-school Naskh typography (**Parastoo**).

## What's Inside

- **Zero build step & GitHub Pages ready**: Pure HTML, CSS, and vanilla JavaScript using relative paths (`./assets/...`), so it works at both `/` and `https://tarlaun.github.io/<repo-name>/`.
- **Structured 4-Chapter Beginner Curriculum (12 Complete Lessons)**:
  1. **Alphabet & Vowels (`اَلِفبا و صِداها`)** — Modeled on Iranian 1st-grade textbooks (*فارسی اوّلِ دَبِستان*), starting immediately with **آب** (*âb*, water) and **بابا** (*bâbâ*, dad), the 7 right-only non-connectors, and all 6 vowels (`آ او ای` + short `َ ِ ُ`).
  2. **First Everyday Words (`واژه‌هایِ نُخُستین`)** — Home, family, tea, flowers, garden, and warm greetings.
  3. **Clear Grammar Foundations (`دَستورِ ساده`)** — Explicit lessons on SOV word order, *to be* (`اَست / هَستَم`), **Ezafe (`ـِ`)** for adjectives and possession, and personal verb endings (`دارَم / داری / دارَد`).
  4. **Your First Persian Sentences (`جُمله‌هایِ نُخُستین`)** — Combining SOV + Ezafe into expressive sentences and reading a 4-line illustrated mini-story.
- **Interactive Learning Tools**:
  - **1st-Grade Lined Tracing Pad**: Trace every new letter on a classic Persian notebook baseline (*خطِ زمینه*).
  - **Harakat (Vowels) Toggle**: Switch beginner short vowels (`َ ِ ُ`) on or off across the entire app.
  - **Complete 32-Letter Alphabet Notebook (`دَفتَرِ اَلِفبا`)**: Filterable by connectors, right-only letters, and the 4 uniquely Persian letters (`پ چ ژ گ`).
  - **Clear Grammar Guide (`نُکته‌هایِ دَستور`)** & browser Persian speech playback (`fa-IR`).
  - **Local Progress Persistence**: Saves completed lessons and pomegranate seeds in `localStorage`, plus an **"Open all lessons"** footer toggle for free exploration.

## Publish to `tarlaun.github.io/<name>` via GitHub Desktop

1. Open **GitHub Desktop** → **File → Add Local Repository…** and select this folder.
2. Click **Publish repository**, pick your favorite repository name (e.g. `anar`, `fandogh`, `tooti`, or `alefba`), uncheck "Keep this code private" if you want free GitHub Pages, and click **Publish**.
3. On GitHub.com, open your new repository → **Settings → Pages**.
4. Under **Build and deployment → Source**, choose **GitHub Actions** (or **Deploy from a branch → `main` / `(root)`** — both work!).
5. Wait ~30 seconds and visit `https://tarlaun.github.io/<your-repo-name>/`!

## Local Preview

```bash
python3 -m http.server 4173
```

Then open [http://127.0.0.1:4173/](http://127.0.0.1:4173/).

## Optional: Swapping in a Local Schoolbook Font (e.g. Dabestan / B Koodak)

By default, Anar loads **Parastoo** (Iranian Naskh textbook font) with **Noto Naskh Arabic** fallback via Google Fonts. If you own a licensed `.woff2` copy of *W_Dabestan*, *B Koodak*, or *B Zar*, place it in `assets/fonts/` and add an `@font-face` rule at the top of `assets/styles.css`, then put its family name first in `--font-persian`.
