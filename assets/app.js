/* ==========================================================================
   Anar (انار) — Interactive Learning Engine
   Zero-dependency vanilla JS: Path, Alphabet Notebook, Grammar Guide,
   Interactive Lesson Desk, Canvas Tracing Pad, RTL Word Builder, & Audio.
   ========================================================================== */

(() => {
  const { VOWELS, ALPHABET, SAME_SOUND_GROUPS, UNITS } = window.ANAR_DATA;
  const STORAGE_KEY = "anar-persian-state-v1";

  const ALL_LESSONS = UNITS.flatMap((u) =>
    u.lessons.map((l) => ({ ...l, unitId: u.id, unitNumber: u.number, unitTitle: u.title }))
  );

  // =========================================================================
  // Persistent State
  // =========================================================================

  const DAILY_GOAL_SEEDS = 50;
  const MAX_HEARTS = 5;

  function todayKey() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function yesterdayKey() {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const today = todayKey();
        const isToday = parsed.todayDate === today;
        const streakAlive =
          parsed.lastPracticeDate === today || parsed.lastPracticeDate === yesterdayKey();
        return {
          completedIds: Array.isArray(parsed.completedIds) ? parsed.completedIds : [],
          lessonStars: parsed.lessonStars && typeof parsed.lessonStars === "object" ? parsed.lessonStars : {},
          seeds: Number.isFinite(parsed.seeds) ? parsed.seeds : 0,
          streak: streakAlive && Number.isFinite(parsed.streak) ? parsed.streak : 0,
          lastPracticeDate: parsed.lastPracticeDate || null,
          todayDate: today,
          todaySeeds: isToday && Number.isFinite(parsed.todaySeeds) ? parsed.todaySeeds : 0,
          showVowels: parsed.showVowels !== false,
          unlockAll: parsed.unlockAll === true,
        };
      }
    } catch {
      // Ignore storage errors (e.g., private browsing)
    }
    return {
      completedIds: [],
      lessonStars: {},
      seeds: 0,
      streak: 0,
      lastPracticeDate: null,
      todayDate: todayKey(),
      todaySeeds: 0,
      showVowels: true,
      unlockAll: false,
    };
  }

  function recordDailyPractice(earnedSeeds) {
    const today = todayKey();
    if (state.todayDate !== today) {
      state.todayDate = today;
      state.todaySeeds = 0;
    }
    state.seeds += earnedSeeds;
    state.todaySeeds += earnedSeeds;

    if (state.lastPracticeDate !== today) {
      if (state.lastPracticeDate === yesterdayKey()) {
        state.streak = (state.streak || 0) + 1;
      } else {
        state.streak = 1;
      }
      state.lastPracticeDate = today;
    }
  }

  let state = loadState();
  let activeView = "path";

  // Active lesson runtime state
  let session = null;

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage errors
    }
  }

  // =========================================================================
  // Persian Text & Audio Utilities
  // =========================================================================

  // Strip short-vowel harakat marks (َ ِ ُ ّ ْ) while preserving آ (alef madd)
  function stripHarakat(text) {
    if (!text) return "";
    return text.replace(/[\u064B-\u0652\u0670]/g, "");
  }

  function formatFa(text) {
    if (!text) return "";
    return state.showVowels ? text : stripHarakat(text);
  }

  function normalizeFa(text) {
    return stripHarakat(String(text || ""))
      .replace(/ي/g, "ی")
      .replace(/ك/g, "ک")
      .replace(/\s+/g, " ")
      .trim();
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function getLetterById(id) {
    return ALPHABET.find((l) => l.id === id) || ALPHABET[0];
  }

  // Gentle Web Audio chime for feedback (optional, never blocks)
  let audioCtx = null;
  function playChime(kind) {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtx) audioCtx = new AudioCtx();
      if (audioCtx.state === "suspended") audioCtx.resume();
      const now = audioCtx.currentTime;
      const notes = kind === "good" ? [523.25, 659.25] : kind === "celebrate" ? [523.25, 659.25, 783.99] : [260, 220];
      notes.forEach((freq, idx) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.001, now + idx * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.07, now + idx * 0.08 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.08 + 0.24);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 0.26);
      });
    } catch {
      // Ignore audio errors
    }
  }

  function normalizeAudioKey(text) {
    return stripHarakat(String(text || ""))
      .replace(/ي/g, "ی")
      .replace(/ك/g, "ک")
      .replace(/[.!؟،,\u200c]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  // Native Persian audio playback: uses bundled MP3 clips (fa-IR-DilaraNeural)
  // so pronunciation works reliably on every browser/OS, with Web Speech fallback.
  let activeAudioEl = null;
  let activeAudioBtn = null;

  function clearAudioHighlight() {
    if (activeAudioBtn) {
      activeAudioBtn.classList.remove("is-playing");
      activeAudioBtn = null;
    }
  }

  function speakPersian(text, btnEl = null, playbackRate = 1.0) {
    const key = normalizeAudioKey(text);
    if (!key) return;

    // Stop any currently playing clip
    if (activeAudioEl) {
      try {
        activeAudioEl.pause();
        activeAudioEl.currentTime = 0;
      } catch {
        // ignore
      }
      activeAudioEl = null;
    }
    clearAudioHighlight();

    const manifest = window.ANAR_AUDIO || {};
    const clipUrl = manifest[key];

    if (clipUrl) {
      try {
        const audio = new Audio(clipUrl);
        audio.playbackRate = playbackRate;
        activeAudioEl = audio;
        if (btnEl) {
          activeAudioBtn = btnEl;
          btnEl.classList.add("is-playing");
        }
        const finish = () => {
          if (activeAudioEl === audio) activeAudioEl = null;
          if (btnEl) btnEl.classList.remove("is-playing");
        };
        audio.addEventListener("ended", finish);
        audio.addEventListener("error", () => {
          finish();
          speakWithWebSpeechFallback(key, null, playbackRate);
        });
        const playPromise = audio.play();
        if (playPromise && typeof playPromise.catch === "function") {
          playPromise.catch(() => {
            finish();
            speakWithWebSpeechFallback(key, null, playbackRate);
          });
        }
        return;
      } catch {
        // Fall through to Web Speech fallback
      }
    }

    speakWithWebSpeechFallback(key, btnEl, playbackRate);
  }

  function speakWithWebSpeechFallback(cleanText, btnEl = null, playbackRate = 1.0) {
    if ("speechSynthesis" in window) {
      try {
        const voices = window.speechSynthesis.getVoices();
        const faVoice = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith("fa"));
        if (faVoice) {
          window.speechSynthesis.cancel();
          const utter = new SpeechSynthesisUtterance(cleanText);
          utter.lang = "fa-IR";
          utter.voice = faVoice;
          utter.rate = Math.max(0.5, 0.85 * playbackRate);
          if (btnEl) {
            activeAudioBtn = btnEl;
            btnEl.classList.add("is-playing");
            utter.onend = clearAudioHighlight;
            utter.onerror = clearAudioHighlight;
          }
          window.speechSynthesis.speak(utter);
          return;
        }
      } catch {
        // ignore
      }
    }
    playChime("good");
  }

  function speakerIconSvg() {
    return `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/></svg>`;
  }

  // =========================================================================
  // Lesson Unlock Logic
  // =========================================================================

  function getNextLessonId() {
    const next = ALL_LESSONS.find((l) => !state.completedIds.includes(l.id));
    return next ? next.id : ALL_LESSONS[0].id;
  }

  function isLessonUnlocked(lessonId) {
    if (state.unlockAll) return true;
    const idx = ALL_LESSONS.findIndex((l) => l.id === lessonId);
    if (idx <= 0) return true;
    if (state.completedIds.includes(lessonId)) return true;
    const prevId = ALL_LESSONS[idx - 1].id;
    return state.completedIds.includes(prevId);
  }

  // =========================================================================
  // Header & Chrome Updates
  // =========================================================================

  function syncChrome() {
    document.getElementById("stat-seeds").textContent = String(state.seeds);
    document.getElementById("stat-done").textContent = `${state.completedIds.length}/${ALL_LESSONS.length}`;
    const streakEl = document.getElementById("stat-streak");
    if (streakEl) streakEl.textContent = String(state.streak || 0);

    const gToggle = document.getElementById("global-vowel-toggle");
    gToggle.setAttribute("aria-pressed", String(state.showVowels));
    gToggle.querySelector(".vowel-pill-label").textContent = state.showVowels ? "Vowels: On" : "Vowels: Off";

    const lToggle = document.getElementById("lesson-vowel-toggle");
    if (lToggle) {
      lToggle.setAttribute("aria-pressed", String(state.showVowels));
      const span = lToggle.querySelector(".fa");
      if (span) span.textContent = formatFa("حَرَکات");
    }

    document.querySelectorAll(".brand-fa").forEach((el) => {
      el.textContent = formatFa("اَنار");
    });

    const unlockBox = document.getElementById("unlock-all-toggle");
    if (unlockBox) unlockBox.checked = state.unlockAll;

    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.view === activeView);
    });
  }

  // =========================================================================
  // View 1: Learning Path (مسیرِ یادگیری)
  // =========================================================================

  function renderPathView() {
    const nextId = getNextLessonId();
    const nextLesson = ALL_LESSONS.find((l) => l.id === nextId) || ALL_LESSONS[0];
    const doneCount = state.completedIds.length;
    const ctaText =
      doneCount === 0
        ? "Start Lesson 1.1: آب & بابا"
        : doneCount === ALL_LESSONS.length
          ? "Review from the Beginning"
          : `Continue: ${nextLesson.title}`;

    const unitsHtml = UNITS.map((unit) => {
      const unitDone = unit.lessons.filter((l) => state.completedIds.includes(l.id)).length;
      const unitPct = Math.round((unitDone / unit.lessons.length) * 100);
      const cardsHtml = unit.lessons
        .map((lesson, idx) => {
          const isDone = state.completedIds.includes(lesson.id);
          const unlocked = isLessonUnlocked(lesson.id);
          const isCurrent = lesson.id === nextId && !isDone;
          const stars = state.lessonStars[lesson.id] || (isDone ? 3 : 0);
          const starsHtml = isDone
            ? `<span class="lesson-stars" aria-label="${stars} of 3 stars">${[1, 2, 3]
                .map((n) => `<span class="${n <= stars ? "" : "star-empty"}">★</span>`)
                .join("")}</span>`
            : `<span class="lesson-status-pill">${isCurrent ? "Up next" : unlocked ? "Ready" : "Locked"}</span>`;
          const cls = [
            "lesson-card",
            isDone ? "is-done" : "",
            isCurrent ? "is-current" : "",
            !unlocked ? "is-locked" : "",
          ]
            .filter(Boolean)
            .join(" ");

          return `
            <button
              type="button"
              class="${cls}"
              data-start-lesson="${escapeHtml(lesson.id)}"
              ${!unlocked ? "disabled" : ""}
            >
              <div class="lesson-card-top">
                <span class="lesson-badge-fa fa" lang="fa" dir="rtl">${escapeHtml(formatFa(lesson.badgeFa))}</span>
                ${starsHtml}
              </div>
              <h3 class="lesson-card-title">${unit.number}.${idx + 1} ${escapeHtml(lesson.title)}</h3>
              <p class="lesson-card-summary">${escapeHtml(lesson.summary)}</p>
              <div class="lesson-card-meta">
                <span>${escapeHtml(lesson.duration)} · ${lesson.steps.length} cards</span>
                <span>${isDone ? "Replay +5" : `+${lesson.seeds} seeds`}</span>
              </div>
            </button>
          `;
        })
        .join("");

      return `
        <section class="unit-chapter" aria-labelledby="${unit.id}-title">
          <div class="unit-header">
            <div class="unit-art-frame">
              <img src="${unit.art}" alt="${escapeHtml(unit.artAlt)}" class="watercolor-art" loading="lazy" />
            </div>
            <div>
              <div class="unit-kicker">
                <span>Chapter ${unit.number}</span>
                <span>·</span>
                <span>${unitDone} of ${unit.lessons.length} complete</span>
              </div>
              <div class="unit-title-row">
                <h2 class="unit-title" id="${unit.id}-title">${escapeHtml(unit.title)}</h2>
                <span class="unit-title-fa fa" lang="fa" dir="rtl">${escapeHtml(formatFa(unit.titleFa))}</span>
              </div>
              <p class="unit-desc">${escapeHtml(unit.subtitle)}</p>
              <div class="unit-progress-bar" aria-hidden="true">
                <div class="unit-progress-fill" style="width:${unitPct}%;"></div>
              </div>
            </div>
          </div>
          <div class="lesson-grid">${cardsHtml}</div>
        </section>
      `;
    }).join("");

    const todayPct = Math.min(100, Math.round((state.todaySeeds / DAILY_GOAL_SEEDS) * 100));
    const goalReached = state.todaySeeds >= DAILY_GOAL_SEEDS;

    return `
      <section class="hero-card" aria-label="Welcome to Anar">
        <div>
          <div class="hero-eyebrow">Structured Persian Primer · 6 Chapters · ${ALL_LESSONS.length} Lessons</div>
          <h1 class="hero-title">Learn Persian from the very first letter.</h1>
          <p class="hero-subtitle">
            Inspired by Iranian elementary-school books (<span class="fa-inline" lang="fa" dir="rtl">${escapeHtml(formatFa("فارسی اوّلِ دَبِستان"))}</span>),
            Anar blends structured lessons with gentle daily practice—alphabet and vowels first, then words, grammar, numbers, verbs, and real conversations.
          </p>
          <div class="hero-actions">
            <button type="button" class="btn btn-ruby" data-start-lesson="${escapeHtml(nextLesson.id)}">
              ${escapeHtml(ctaText)}
            </button>
            <button type="button" class="btn btn-soft" id="quick-review-btn">
              Quick 5-Card Review (+15)
            </button>
          </div>
          <div class="daily-goal-box" aria-label="Daily seed goal">
            <div class="daily-goal-head">
              <span>${goalReached ? `<strong class="daily-goal-done">Daily goal reached!</strong>` : `<strong>Daily Goal</strong> · ${state.todaySeeds} / ${DAILY_GOAL_SEEDS} seeds`}</span>
              <span>${state.streak > 0 ? `${state.streak}-day streak` : "Start your streak today"}</span>
            </div>
            <div class="progress-track">
              <div class="progress-fill" style="width:${todayPct}%;"></div>
            </div>
          </div>
        </div>
        <div class="hero-art-wrap">
          <img
            src="./assets/art/mascot-hero.jpg"
            alt="Minimalist watercolor hedgehog in a sage-green scarf sitting beside a ruby pomegranate and an open notebook"
            class="hero-art watercolor-art"
          />
          <div class="hero-caption">Fandogh, your quiet study companion</div>
        </div>
      </section>

      <div class="roadmap-strip" aria-label="Curriculum progression">
        <div class="roadmap-step">
          <span class="roadmap-num">Ch 1</span>
          <span class="roadmap-label">Alphabet &amp; Vowels</span>
          <span class="roadmap-fa fa" lang="fa" dir="rtl">${escapeHtml(formatFa("آب · بابا"))}</span>
        </div>
        <div class="roadmap-step">
          <span class="roadmap-num">Ch 2–3</span>
          <span class="roadmap-label">Words &amp; Grammar</span>
          <span class="roadmap-fa fa" lang="fa" dir="rtl">${escapeHtml(formatFa("سیبِ سُرخ"))}</span>
        </div>
        <div class="roadmap-step">
          <span class="roadmap-num">Ch 4–5</span>
          <span class="roadmap-label">Stories &amp; Colors</span>
          <span class="roadmap-fa fa" lang="fa" dir="rtl">${escapeHtml(formatFa("دو گُلِ زَرد"))}</span>
        </div>
        <div class="roadmap-step">
          <span class="roadmap-num">Ch 6</span>
          <span class="roadmap-label">Verbs &amp; Dialogue</span>
          <span class="roadmap-fa fa" lang="fa" dir="rtl">${escapeHtml(formatFa("چای می\u200Cنوشی؟"))}</span>
        </div>
      </div>

      <div class="units-stack">${unitsHtml}</div>
    `;
  }

  // =========================================================================
  // View 2: Alphabet Notebook (دفترِ الفبا)
  // =========================================================================

  function renderAlphabetView() {
    const vowelsHtml = VOWELS.map(
      (v) => `
      <div class="vowel-card">
        <div class="vowel-card-type">${escapeHtml(v.type)}</div>
        <div class="vowel-card-glyph fa" lang="fa" dir="rtl">${escapeHtml(v.glyph)}</div>
        <div class="vowel-card-sound">${escapeHtml(v.sound)}</div>
        <div class="vowel-card-ex">
          <span class="fa-inline" lang="fa" dir="rtl">${escapeHtml(formatFa(v.exampleFa))}</span> · ${escapeHtml(v.exampleEn)}
        </div>
      </div>
    `
    ).join("");

    const lettersHtml = ALPHABET.map(
      (l) => `
        <button type="button" class="alpha-tile" data-open-letter="${escapeHtml(l.id)}">
          <div class="alpha-tile-top">
            <span>#${l.order}</span>
          </div>
          <div class="alpha-tile-glyph fa" lang="fa" dir="rtl">${escapeHtml(l.display)}</div>
          <div class="alpha-tile-name">${escapeHtml(l.name)}</div>
          <div class="alpha-tile-sound">${escapeHtml(l.sound.split("(")[0].trim())}</div>
        </button>
      `
    ).join("");

    return `
      <div class="section-intro">
        <h1>Alphabet Notebook <span class="fa-inline" style="color:var(--ruby);" lang="fa" dir="rtl">${escapeHtml(formatFa("دَفتَرِ اَلِفبا"))}</span></h1>
        <p>
          All 32 letters of the Persian alphabet set in Iranian textbook Naskh script. Tap any letter to see its four positional forms, hear its example word, and practice tracing it on lined paper.
        </p>
      </div>

      <h2 style="font-family:var(--font-serif);font-size:1.3rem;font-weight:500;margin:0 0 0.75rem;">
        The 6 Persian Vowels (3 Long · 3 Short)
      </h2>
      <div class="vowels-banner">${vowelsHtml}</div>

      <h2 style="font-family:var(--font-serif);font-size:1.3rem;font-weight:500;margin:0 0 0.75rem;">
        All 32 Letters (Right → Left)
      </h2>
      <div class="alphabet-grid" aria-label="Persian alphabet grid, ordered right to left">
        ${lettersHtml}
      </div>
    `;
  }

  // =========================================================================
  // View 3: Same-Sound Letters (حُروفِ هَم‌آوا)
  // =========================================================================

  function renderHomophonesView() {
    const rowsHtml = SAME_SOUND_GROUPS.map((group) => {
      const cardsHtml = group.letterIds
        .map((id) => {
          const l = getLetterById(id);
          return `
            <button type="button" class="homophone-card" data-open-letter="${escapeHtml(l.id)}">
              <span class="homophone-card-glyph fa" lang="fa" dir="rtl">${escapeHtml(l.display)}</span>
              <span class="homophone-card-name">${escapeHtml(l.name)}</span>
              <span class="homophone-card-ex">
                <span class="fa-inline" lang="fa" dir="rtl">${escapeHtml(formatFa(l.example.fa))}</span> · ${escapeHtml(l.example.en)}
              </span>
            </button>
          `;
        })
        .join("");

      return `
        <section class="homophone-row ${escapeHtml(group.tone)}" aria-label="Letters that make the ${escapeHtml(group.sound)} sound">
          <div class="homophone-sound-head">
            <span class="homophone-sound-pill">${escapeHtml(group.sound)}</span>
            <span class="homophone-sound-desc">${escapeHtml(group.hint)}</span>
            <span class="homophone-sound-count">${group.letterIds.length} letters · same sound</span>
          </div>
          <div class="homophone-cards">${cardsHtml}</div>
        </section>
      `;
    }).join("");

    return `
      <div class="section-intro">
        <h1>Same-Sound Letters <span class="fa-inline" style="color:var(--ruby);" lang="fa" dir="rtl">${escapeHtml(formatFa("حُروفِ هَم‌آوا"))}</span></h1>
        <p>
          In modern Persian, several letters look different in spelling yet are pronounced <strong>exactly the same</strong>. Each row below groups one sound together in the same color—tap any card to hear an example and practice its forms.
        </p>
      </div>

      <div class="homophone-rows">${rowsHtml}</div>
    `;
  }

  // =========================================================================
  // View 3: Grammar Guide (نُکته‌هایِ دَستور)
  // =========================================================================

  function renderGrammarView() {
    return `
      <div class="section-intro">
        <h1>Clear Grammar Guide <span class="fa-inline" style="color:var(--ruby);" lang="fa" dir="rtl">${escapeHtml(formatFa("نُکته‌\u200Cهایِ دَستور"))}</span></h1>
        <p>
          Persian grammar is famously regular — no grammatical gender (no he/she distinction!), no irregular noun plurals required at the beginner level, and one clean set of verb endings. Here are the four pillars covered in Units 1–4.
        </p>
      </div>

      <div class="grammar-grid">
        <article class="grammar-card">
          <div class="grammar-card-head">
            <h2>1. How Persian Letters Connect</h2>
            <span class="grammar-card-fa fa" lang="fa" dir="rtl">${escapeHtml(formatFa("اِتّصالِ حُروف"))}</span>
          </div>
          <p>
            Persian is written from <strong>right to left</strong> in connected script. Twenty-five letters hold hands on both sides. Only <strong>seven letters</strong> refuse to connect on their left:
            <span class="fa-inline" style="color:var(--ruby);font-weight:700;" lang="fa" dir="rtl">ا · د · ذ · ر · ز · ژ · و</span>.
            Whenever you see one of these seven, the next letter to its left simply starts fresh!
          </p>
          <div class="formula-row" dir="rtl">
            <div class="formula-box">
              <span class="formula-box-label">All connect</span>
              <span class="formula-box-fa fa" lang="fa">سیب</span>
              <span class="formula-box-en">س + ی + ب = sib</span>
            </div>
            <div class="formula-box">
              <span class="formula-box-label">Breaks after ا</span>
              <span class="formula-box-fa fa" lang="fa">بابا</span>
              <span class="formula-box-en">با | با = bâbâ</span>
            </div>
            <div class="formula-box">
              <span class="formula-box-label">Breaks after ا &amp; ر</span>
              <span class="formula-box-fa fa" lang="fa">${escapeHtml(formatFa("اَنار"))}</span>
              <span class="formula-box-en">ا | نا | ر = anâr</span>
            </div>
          </div>
        </article>

        <article class="grammar-card">
          <div class="grammar-card-head">
            <h2>2. SOV Word Order &amp; “To Be”</h2>
            <span class="grammar-card-fa fa" lang="fa" dir="rtl">${escapeHtml(formatFa("فِعل دَر پایان‌ِ جُمله"))}</span>
          </div>
          <p>
            In standard Persian sentences, the <strong>verb sits quietly at the end</strong> (Subject → Object / Adjective → Verb).
          </p>
          <div class="formula-row" dir="rtl">
            <div class="formula-box">
              <span class="formula-box-label">1. Subject</span>
              <span class="formula-box-fa fa" lang="fa">${escapeHtml(formatFa("چای"))}</span>
              <span class="formula-box-en">tea</span>
            </div>
            <span class="formula-plus">+</span>
            <div class="formula-box">
              <span class="formula-box-label">2. Description</span>
              <span class="formula-box-fa fa" lang="fa">${escapeHtml(formatFa("گَرم"))}</span>
              <span class="formula-box-en">warm</span>
            </div>
            <span class="formula-plus">+</span>
            <div class="formula-box">
              <span class="formula-box-label">3. Verb</span>
              <span class="formula-box-fa fa" lang="fa">${escapeHtml(formatFa("اَست"))}</span>
              <span class="formula-box-en">is</span>
            </div>
          </div>
        </article>

        <article class="grammar-card">
          <div class="grammar-card-head">
            <h2>3. Ezafe (ـِ / -e): Adjectives &amp; Possession</h2>
            <span class="grammar-card-fa fa" lang="fa" dir="rtl">${escapeHtml(formatFa("کَسرِه‌یِ اِضافه"))}</span>
          </div>
          <p>
            To link a noun to an adjective or its owner, add a gentle <strong>-e</strong> sound (or <strong>-ye</strong> after a vowel) to the end of the first noun.
          </p>
          <table class="example-table">
            <thead>
              <tr>
                <th>Persian</th>
                <th>Transliteration</th>
                <th>Literal → Natural English</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td class="fa fa-medium" lang="fa" dir="rtl">${escapeHtml(formatFa("سیبِ سُرخ"))}</td>
                <td><em>sib-e sorkh</em></td>
                <td>apple-<em>e</em> + red → <strong>red apple</strong></td>
              </tr>
              <tr>
                <td class="fa fa-medium" lang="fa" dir="rtl">${escapeHtml(formatFa("کِتابِ مَن"))}</td>
                <td><em>ketâb-e man</em></td>
                <td>book-<em>e</em> + I → <strong>my book</strong></td>
              </tr>
              <tr>
                <td class="fa fa-medium" lang="fa" dir="rtl">${escapeHtml(formatFa("خانه‌\u200Cیِ بابا"))}</td>
                <td><em>khâne-ye bâbâ</em></td>
                <td>house-<em>ye</em> + dad → <strong>dad's house</strong></td>
              </tr>
            </tbody>
          </table>
        </article>

        <article class="grammar-card">
          <div class="grammar-card-head">
            <h2>4. Personal Pronouns &amp; Verb Endings</h2>
            <span class="grammar-card-fa fa" lang="fa" dir="rtl">${escapeHtml(formatFa("ضَمیرها و شِناسه‌\u200Cها"))}</span>
          </div>
          <p>
            Persian verbs match the subject using a single consistent set of endings. Notice also that <strong>او (u)</strong> means both <em>he</em> and <em>she</em>!
          </p>
          <table class="example-table">
            <thead>
              <tr>
                <th>Pronoun</th>
                <th>Ending</th>
                <th>“To be”</th>
                <th>“To have”</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><span class="fa-inline" lang="fa" dir="rtl">${escapeHtml(formatFa("مَن"))}</span> (I)</td>
                <td><strong>-am</strong></td>
                <td class="fa" style="font-size:1.2rem;" lang="fa" dir="rtl">${escapeHtml(formatFa("هَستَم"))}</td>
                <td class="fa" style="font-size:1.2rem;" lang="fa" dir="rtl">${escapeHtml(formatFa("دارَم"))}</td>
              </tr>
              <tr>
                <td><span class="fa-inline" lang="fa" dir="rtl">تو</span> (you)</td>
                <td><strong>-i</strong></td>
                <td class="fa" style="font-size:1.2rem;" lang="fa" dir="rtl">${escapeHtml(formatFa("هَستی"))}</td>
                <td class="fa" style="font-size:1.2rem;" lang="fa" dir="rtl">${escapeHtml(formatFa("داری"))}</td>
              </tr>
              <tr>
                <td><span class="fa-inline" lang="fa" dir="rtl">او</span> (he / she)</td>
                <td><strong>-ad / ast</strong></td>
                <td class="fa" style="font-size:1.2rem;" lang="fa" dir="rtl">${escapeHtml(formatFa("اَست"))}</td>
                <td class="fa" style="font-size:1.2rem;" lang="fa" dir="rtl">${escapeHtml(formatFa("دارَد"))}</td>
              </tr>
              <tr>
                <td><span class="fa-inline" lang="fa" dir="rtl">ما</span> (we)</td>
                <td><strong>-im</strong></td>
                <td class="fa" style="font-size:1.2rem;" lang="fa" dir="rtl">${escapeHtml(formatFa("هَستیم"))}</td>
                <td class="fa" style="font-size:1.2rem;" lang="fa" dir="rtl">${escapeHtml(formatFa("داریم"))}</td>
              </tr>
            </tbody>
          </table>
        </article>
      </div>
    `;
  }

  // =========================================================================
  // Tracing Pad (HTML5 Canvas with Iranian 1st-Grade Lined Paper Guide)
  // Supports all 4 positional shapes: Isolated, Initial, Medial, Final
  // =========================================================================

  const TRACE_SHAPES = [
    { key: "isolated", label: "Isolated" },
    { key: "initial", label: "Initial" },
    { key: "medial", label: "Medial" },
    { key: "final", label: "Final" },
  ];

  function getTraceGlyphForShape(letter, shapeKey) {
    if (letter.id === "alef") {
      if (shapeKey === "isolated") return "آ";
      if (shapeKey === "initial") return "ا";
    }
    return (letter.forms && letter.forms[shapeKey]) || letter.letter;
  }

  function renderFormsStripHtml(letter, activeShape, scopeAttr) {
    return `
      <div class="forms-strip" aria-label="Four positional forms of ${escapeHtml(letter.name)}">
        ${TRACE_SHAPES.map((s) => {
          const glyph = letter.forms[s.key];
          const fex = letter.formExamples && letter.formExamples[s.key];
          const exHtml = fex
            ? `
              <div class="form-cell-example-wrap">
                <span class="form-cell-ex-row">
                  <span class="mini-speak-btn" role="button" tabindex="0" data-speak="${escapeHtml(fex.fa)}" aria-label="Hear ${escapeHtml(fex.translit)}" title="Hear ${escapeHtml(fex.translit)}">
                    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/></svg>
                  </span>
                  <span class="form-cell-ex-fa fa" lang="fa" dir="rtl">${escapeHtml(formatFa(fex.fa))}</span>
                </span>
                <span class="form-cell-ex-en">${escapeHtml(fex.translit)} · ${escapeHtml(fex.en)}</span>
              </div>
            `
            : "";
          return `
            <button
              type="button"
              class="form-cell ${s.key === activeShape ? "is-active" : ""}"
              data-trace-scope="${scopeAttr}"
              data-trace-shape="${s.key}"
              aria-pressed="${s.key === activeShape}"
              title="Trace ${s.label.toLowerCase()} form"
            >
              <span class="form-cell-label">${s.label}</span>
              <span class="form-cell-glyph fa" lang="fa" dir="rtl">${escapeHtml(glyph)}</span>
              ${exHtml}
            </button>
          `;
        }).join("")}
      </div>
    `;
  }

  function renderTraceSectionHtml(letter, activeShape, scopeAttr, canvasId, clearId) {
    return `
      <div class="trace-section">
        <div class="trace-header">
          <div class="trace-shape-pills" role="group" aria-label="Choose letter shape to trace">
            ${TRACE_SHAPES.map((s) => {
              const glyph = getTraceGlyphForShape(letter, s.key);
              return `
                <button
                  type="button"
                  class="trace-shape-btn ${s.key === activeShape ? "is-active" : ""}"
                  data-trace-scope="${scopeAttr}"
                  data-trace-shape="${s.key}"
                  aria-pressed="${s.key === activeShape}"
                >
                  <span>${s.label}</span>
                  <span class="fa" lang="fa" dir="rtl">${escapeHtml(glyph)}</span>
                </button>
              `;
            }).join("")}
          </div>
          <button type="button" class="btn btn-soft btn-sm" id="${clearId}">Clear</button>
        </div>
        <div class="trace-canvas-wrap">
          <canvas id="${canvasId}" class="trace-canvas"></canvas>
        </div>
      </div>
    `;
  }

  function initTracingCanvas(canvas, initialGlyph) {
    if (!canvas) return null;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(rect.width, 280);
    const height = Math.max(rect.height, 148);

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);

    let currentGlyph = initialGlyph;

    function drawGuide() {
      ctx.clearRect(0, 0, width, height);

      // Soft dashed upper guide
      ctx.save();
      ctx.strokeStyle = "rgba(118, 106, 96, 0.22)";
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(16, height * 0.3);
      ctx.lineTo(width - 16, height * 0.3);
      ctx.stroke();

      // Classic elementary notebook baseline (خطِ زمینه)
      ctx.setLineDash([]);
      ctx.strokeStyle = "rgba(184, 74, 68, 0.38)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(16, height * 0.68);
      ctx.lineTo(width - 16, height * 0.68);
      ctx.stroke();

      // Ghosted Persian letter shape to trace
      ctx.fillStyle = "rgba(118, 106, 96, 0.17)";
      ctx.font = `400 84px "Parastoo", "Noto Naskh Arabic", serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.direction = "rtl";
      ctx.fillText(currentGlyph, width / 2, height * 0.68);
      ctx.restore();
    }

    drawGuide();

    let drawing = false;
    let lastPt = null;

    function getPos(e) {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }

    canvas.onpointerdown = (e) => {
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      drawing = true;
      lastPt = getPos(e);
      ctx.beginPath();
      ctx.arc(lastPt.x, lastPt.y, 2.2, 0, Math.PI * 2);
      ctx.fillStyle = "#3F5C45";
      ctx.fill();
    };

    canvas.onpointermove = (e) => {
      if (!drawing) return;
      e.preventDefault();
      const pt = getPos(e);
      ctx.strokeStyle = "#3F5C45";
      ctx.lineWidth = 4.5;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(lastPt.x, lastPt.y);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
      lastPt = pt;
    };

    const endDraw = () => {
      drawing = false;
      lastPt = null;
    };
    canvas.onpointerup = endDraw;
    canvas.onpointercancel = endDraw;

    return {
      clear: drawGuide,
      setGlyph(nextGlyph) {
        currentGlyph = nextGlyph;
        drawGuide();
      },
    };
  }

  function wireTraceShapeControls(container, scopeAttr, letter, pad) {
    if (!container || !pad) return;
    const buttons = container.querySelectorAll(`[data-trace-scope="${scopeAttr}"]`);
    buttons.forEach((btn) => {
      btn.addEventListener("click", (e) => {
        if (e.target.closest("[data-speak]")) return;
        const shapeKey = btn.dataset.traceShape;
        buttons.forEach((b) => {
          const active = b.dataset.traceShape === shapeKey;
          b.classList.toggle("is-active", active);
          b.setAttribute("aria-pressed", String(active));
        });
        pad.setGlyph(getTraceGlyphForShape(letter, shapeKey));
      });
    });
  }

  // =========================================================================
  // Letter Study Modal (from Alphabet Notebook & Same Sounds)
  // =========================================================================

  function openLetterModal(letterId) {
    const l = getLetterById(letterId);
    const modal = document.getElementById("letter-modal");
    const content = document.getElementById("letter-modal-content");
    const initialShape = "isolated";

    content.innerHTML = `
      <div class="step-kicker">Letter #${l.order} of 32</div>
      <h2 class="step-heading" id="letter-modal-title">${escapeHtml(l.name)} (<span class="fa-inline" lang="fa" dir="rtl">${escapeHtml(l.persianName)}</span>)</h2>

      <div class="letter-hero" style="margin-top:0.85rem;">
        <div class="notebook-stage">
          <span class="fa-display" lang="fa" dir="rtl">${escapeHtml(l.display)}</span>
        </div>
        <div class="letter-hero-info">
          <div class="sound-callout">${escapeHtml(l.sound)}</div>
          <div>
            <button type="button" class="audio-btn" data-speak="${escapeHtml(l.example.fa)}">
              ${speakerIconSvg()}
              <span>Hear example: <span class="fa-inline" lang="fa" dir="rtl">${escapeHtml(formatFa(l.example.fa))}</span> (${escapeHtml(l.example.translit)})</span>
            </button>
          </div>
          <p style="margin:0.65rem 0 0;font-size:0.9rem;color:var(--ink-soft);">
            Meaning: <strong>${escapeHtml(l.example.en)}</strong>
          </p>
        </div>
      </div>

      ${renderFormsStripHtml(l, initialShape, "modal")}

      <div class="mnemonic-box">
        <strong>Memory hint:</strong> ${escapeHtml(l.mnemonic)}
      </div>

      ${renderTraceSectionHtml(l, initialShape, "modal", "modal-trace-canvas", "modal-trace-clear")}
    `;

    modal.hidden = false;
    requestAnimationFrame(() => {
      const pad = initTracingCanvas(
        document.getElementById("modal-trace-canvas"),
        getTraceGlyphForShape(l, initialShape)
      );
      const clearBtn = document.getElementById("modal-trace-clear");
      if (clearBtn && pad) clearBtn.onclick = pad.clear;
      wireTraceShapeControls(content, "modal", l, pad);
    });
  }

  function closeLetterModal() {
    document.getElementById("letter-modal").hidden = true;
  }

  // =========================================================================
  // Interactive Lesson Runner
  // =========================================================================

  function shuffleArray(arr) {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function startLesson(lessonId) {
    const lesson = ALL_LESSONS.find((l) => l.id === lessonId);
    if (!lesson) return;
    launchSession(lesson, false);
  }

  function startQuickReview() {
    // Pull interactive exercises from completed/unlocked lessons (fallback to Unit 1-2)
    const eligibleLessons = ALL_LESSONS.filter(
      (l) => state.completedIds.includes(l.id) || isLessonUnlocked(l.id)
    );
    const poolLessons = eligibleLessons.length >= 2 ? eligibleLessons : ALL_LESSONS.slice(0, 6);
    const interactiveSteps = poolLessons.flatMap((l) =>
      l.steps.filter((s) =>
        ["mcq", "listen_mcq", "fill_blank", "build_word", "match_pairs"].includes(s.type)
      )
    );
    const picked = shuffleArray(interactiveSteps).slice(0, 5);
    const reviewLesson = {
      id: "quick-review",
      unitNumber: "★",
      title: "Quick 5-Card Review",
      seeds: 15,
      steps: picked,
    };
    launchSession(reviewLesson, true);
  }

  function launchSession(lesson, isReview) {
    session = {
      lesson,
      isReview,
      stepIndex: 0,
      hearts: MAX_HEARTS,
      heartJustLost: false,
      combo: 0,
      bestCombo: 0,
      mistakes: 0,
      checked: false,
      isCorrect: false,
      selectedOption: null,
      builtIndices: [],
      shuffledTiles: null,
      matchState: null,
      storyRevealed: {},
      completed: false,
      earnedSummary: null,
    };

    document.getElementById("lesson-overlay").hidden = false;
    document.body.style.overflow = "hidden";
    renderLessonStep();
  }

  function renderHeartsBar() {
    const tray = document.getElementById("lesson-hearts");
    if (!tray || !session) return;
    tray.classList.toggle("is-hurt", Boolean(session.heartJustLost));
    const heartSvg = (filled) =>
      `<svg viewBox="0 0 24 24" class="heart-icon ${filled ? "" : "is-empty"}" fill="currentColor" aria-hidden="true"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>`;
    tray.innerHTML = Array.from({ length: MAX_HEARTS }, (_, i) => heartSvg(i < session.hearts)).join("");
    tray.setAttribute("aria-label", `${session.hearts} of ${MAX_HEARTS} hearts left`);
    session.heartJustLost = false;
  }

  function renderComboBadge() {
    const badge = document.getElementById("lesson-combo-badge");
    if (!badge || !session) return;
    if (session.combo >= 2 && !session.completed) {
      badge.hidden = false;
      badge.textContent = session.combo >= 4 ? `${session.combo}x Streak!` : `${session.combo} in a row!`;
    } else {
      badge.hidden = true;
    }
  }

  function exitLesson() {
    session = null;
    document.getElementById("lesson-overlay").hidden = true;
    document.body.style.overflow = "";
    renderMain();
  }

  function prepareStepState(step) {
    session.checked = false;
    session.isCorrect = false;
    session.selectedOption = null;
    session.builtIndices = [];
    session.storyRevealed = {};

    if (step.type === "build_word") {
      session.shuffledTiles = shuffleArray(step.tiles.map((t, idx) => ({ text: t, id: idx })));
    } else {
      session.shuffledTiles = null;
    }

    if (step.type === "match_pairs") {
      session.matchState = {
        left: shuffleArray(step.pairs.map((p, idx) => ({ id: idx, label: p.en }))),
        right: shuffleArray(step.pairs.map((p, idx) => ({ id: idx, label: p.fa }))),
        selectedLeft: null,
        selectedRight: null,
        matchedIds: [],
        shakePair: null,
      };
    } else {
      session.matchState = null;
    }
  }

  function renderLessonStep() {
    if (!session) return;
    const { lesson, stepIndex, completed } = session;
    const body = document.getElementById("lesson-body");
    const feedback = document.getElementById("feedback-banner");
    const actions = document.getElementById("lesson-actions");
    const progressFill = document.getElementById("lesson-progress-fill");
    const progressTrack = document.getElementById("lesson-progress-track");

    document.getElementById("lesson-unit-tag").textContent = session.isReview
      ? "Daily Practice · Quick Review"
      : `Chapter ${lesson.unitNumber} · ${lesson.title}`;
    renderHeartsBar();
    renderComboBadge();

    if (session.hearts <= 0 && !completed) {
      feedback.hidden = true;
      body.innerHTML = `
        <div class="step-card celebrate-card">
          <img
            src="./assets/art/mascot-hero.jpg"
            alt="Fandogh the hedgehog waiting patiently beside a pomegranate and notebook"
            class="celebrate-art watercolor-art"
          />
          <div class="step-kicker step-kicker-ruby">Take a gentle breath</div>
          <h2 class="step-heading">Your hearts need a quick refill</h2>
          <p class="step-lead" style="max-width:40ch;margin-inline:auto;">
            Mistakes are how Persian script settles into memory. Refill your 5 hearts anytime for free and finish this card!
          </p>
        </div>
      `;
      actions.innerHTML = `
        <button type="button" class="btn btn-soft" id="out-exit-btn">Back to Path</button>
        <button type="button" class="btn btn-ruby" id="out-refill-btn">Refill 5 Hearts &amp; Continue</button>
      `;
      document.getElementById("out-exit-btn").onclick = exitLesson;
      document.getElementById("out-refill-btn").onclick = () => {
        session.hearts = MAX_HEARTS;
        prepareStepState(lesson.steps[stepIndex]);
        renderLessonStep();
      };
      return;
    }

    if (completed) {
      document.getElementById("lesson-step-counter").textContent = "Complete!";
      progressFill.style.width = "100%";
      progressTrack.setAttribute("aria-valuenow", "100");
      feedback.hidden = true;
      const summary = session.earnedSummary || { base: lesson.seeds, perfectBonus: 0, comboBonus: 0, total: lesson.seeds, stars: 3 };
      const starRow = [1, 2, 3]
        .map((n) => `<span class="${n <= summary.stars ? "" : "star-empty"}">★</span>`)
        .join("");

      body.innerHTML = `
        <div class="step-card celebrate-card">
          <img
            src="./assets/art/mascot-celebrate.jpg"
            alt="Minimalist watercolor hedgehog joyfully holding a golden star and pomegranate blossom"
            class="celebrate-art watercolor-art"
          />
          <div class="lesson-stars" style="font-size:1.55rem;margin-bottom:0.4rem;" aria-label="${summary.stars} of 3 stars">${starRow}</div>
          <div class="step-kicker">Lesson Complete · <span class="fa-inline" lang="fa" dir="rtl">${escapeHtml(formatFa("آفَرین!"))}</span></div>
          <h2 class="step-heading">${summary.perfectBonus > 0 ? "Flawless work!" : `Wonderful work on “${escapeHtml(lesson.title)}”`}</h2>
          <p class="step-lead" style="max-width:42ch;margin-inline:auto;">
            Every letter and pattern you practice settles gently into memory. Your daily streak is now <strong>${state.streak} ${state.streak === 1 ? "day" : "days"}</strong>!
          </p>
          <div class="celebrate-pills">
            <span class="celebrate-pill" style="color:var(--ruby-deep);background:var(--ruby-soft);border-color:var(--ruby-line);">
              +${summary.total} seeds earned
            </span>
            ${
              summary.perfectBonus > 0
                ? `<span class="celebrate-pill" style="color:var(--ochre);background:var(--ochre-soft);border-color:var(--ochre-line);">Perfect bonus +${summary.perfectBonus}</span>`
                : ""
            }
            ${
              session.bestCombo >= 2
                ? `<span class="celebrate-pill" style="color:var(--sky);background:var(--sky-soft);border-color:var(--sky-line);">Best streak: ${session.bestCombo}x</span>`
                : ""
            }
            <span class="celebrate-pill" style="color:var(--sage-deep);background:var(--sage-soft);border-color:var(--sage-line);">
              ${state.completedIds.length} of ${ALL_LESSONS.length} lessons complete
            </span>
          </div>
        </div>
      `;

      actions.innerHTML = `
        <button type="button" class="btn btn-soft" id="celebrate-replay-btn">Practice again</button>
        <button type="button" class="btn btn-primary" id="celebrate-done-btn">Back to Path</button>
      `;
      document.getElementById("celebrate-replay-btn").onclick = () =>
        session.isReview ? startQuickReview() : startLesson(lesson.id);
      document.getElementById("celebrate-done-btn").onclick = exitLesson;
      return;
    }

    const step = lesson.steps[stepIndex];
    const pct = Math.round((stepIndex / lesson.steps.length) * 100);
    document.getElementById("lesson-step-counter").textContent = `Card ${stepIndex + 1} of ${lesson.steps.length}`;
    progressFill.style.width = `${pct}%`;
    progressTrack.setAttribute("aria-valuenow", String(pct));

    // Only initialize step-specific state if needed
    if (step.type === "build_word" && !session.shuffledTiles) prepareStepState(step);
    if (step.type === "match_pairs" && !session.matchState) prepareStepState(step);

    // Render step body by type
    if (step.type === "teach_rule") {
      body.innerHTML = renderTeachRuleStep(step);
    } else if (step.type === "teach_letter") {
      const letterObj = getLetterById(step.letterId);
      body.innerHTML = renderTeachLetterStep(step);
      requestAnimationFrame(() => {
        const pad = initTracingCanvas(
          document.getElementById("step-trace-canvas"),
          getTraceGlyphForShape(letterObj, "isolated")
        );
        const clearBtn = document.getElementById("step-trace-clear");
        if (clearBtn && pad) clearBtn.onclick = pad.clear;
        wireTraceShapeControls(body, "lesson", letterObj, pad);
      });
    } else if (step.type === "mcq") {
      body.innerHTML = renderMcqStep(step);
    } else if (step.type === "listen_mcq") {
      body.innerHTML = renderListenMcqStep(step);
    } else if (step.type === "fill_blank") {
      body.innerHTML = renderFillBlankStep(step);
    } else if (step.type === "build_word") {
      body.innerHTML = renderBuildWordStep(step);
    } else if (step.type === "match_pairs") {
      body.innerHTML = renderMatchPairsStep(step);
    } else if (step.type === "story_read") {
      body.innerHTML = renderStoryStep(step);
    }

    renderLessonFooter(step);
  }

  function renderTeachRuleStep(step) {
    const formulaHtml = step.formula
      ? `<div class="formula-row" dir="rtl">${step.formula
          .map(
            (f) => `
          <div class="formula-box">
            <span class="formula-box-label">${escapeHtml(f.label)}</span>
            <span class="formula-box-fa fa" lang="fa">${escapeHtml(formatFa(f.fa))}</span>
            <span class="formula-box-en">${escapeHtml(f.en)}</span>
          </div>`
          )
          .join("")}</div>`
      : "";

    const showcaseHtml = step.showcaseFa
      ? `<div class="prompt-showcase">
          <div class="fa-large" lang="fa" dir="rtl">${escapeHtml(formatFa(step.showcaseFa))}</div>
          ${step.showcaseCaption ? `<div class="prompt-translit">${escapeHtml(step.showcaseCaption)}</div>` : ""}
        </div>`
      : "";

    const pointsHtml = (step.points || [])
      .map(
        (p) => `
        <div class="mnemonic-box" style="background:var(--paper);border-color:var(--line);margin:0.65rem 0;">
          <strong>${escapeHtml(p.label)}</strong>
          <div>${escapeHtml(p.text)}</div>
        </div>`
      )
      .join("");

    return `
      <div class="step-card">
        <div class="step-kicker step-kicker-sky">${escapeHtml(step.kicker)}</div>
        <h2 class="step-heading">${escapeHtml(step.title)}</h2>
        <p class="step-lead">${escapeHtml(step.lead)}</p>
        ${formulaHtml}
        ${showcaseHtml}
        ${pointsHtml}
      </div>
    `;
  }

  function renderTeachLetterStep(step) {
    const l = getLetterById(step.letterId);
    const initialShape = "isolated";
    return `
      <div class="step-card">
        <div class="step-kicker">${escapeHtml(step.kicker)}</div>
        <h2 class="step-heading">${escapeHtml(step.title)}</h2>
        <p class="step-lead">${escapeHtml(step.lead)}</p>

        <div class="letter-hero">
          <div class="notebook-stage">
            <span class="fa-display" lang="fa" dir="rtl">${escapeHtml(l.display)}</span>
          </div>
          <div class="letter-hero-info">
            <div>
              <span class="sound-callout">${escapeHtml(l.sound)}</span>
            </div>
            <div style="margin-top:0.55rem;">
              <button type="button" class="audio-btn" data-speak="${escapeHtml(l.example.fa)}">
                ${speakerIconSvg()}
                <span>Listen: <span class="fa-inline" lang="fa" dir="rtl">${escapeHtml(formatFa(l.example.fa))}</span> (${escapeHtml(l.example.translit)} · ${escapeHtml(l.example.en)})</span>
              </button>
            </div>
          </div>
        </div>

        ${renderFormsStripHtml(l, initialShape, "lesson")}

        <div class="mnemonic-box">
          <strong>Remember it:</strong> ${escapeHtml(l.mnemonic)}
          ${step.extraTip ? `<div style="margin-top:0.35rem;">${escapeHtml(step.extraTip)}</div>` : ""}
        </div>

        ${renderTraceSectionHtml(l, initialShape, "lesson", "step-trace-canvas", "step-trace-clear")}
      </div>
    `;
  }

  function renderMcqStep(step) {
    const showcase =
      step.showcaseFa || step.audioText
        ? `<div class="prompt-showcase">
            ${step.showcaseFa ? `<div class="fa-display" lang="fa" dir="rtl">${escapeHtml(formatFa(step.showcaseFa))}</div>` : ""}
            ${
              step.audioText
                ? `<button type="button" class="audio-btn" data-speak="${escapeHtml(step.audioText)}">${speakerIconSvg()}<span>Hear pronunciation</span></button>`
                : ""
            }
          </div>`
        : "";

    const optionsHtml = step.options
      .map((opt, idx) => {
        const classes = ["option-btn"];
        if (session.selectedOption === idx) classes.push("is-selected");
        if (session.checked) {
          if (opt.correct) classes.push("is-correct");
          else if (session.selectedOption === idx) classes.push("is-wrong");
        }
        return `
          <button
            type="button"
            class="${classes.join(" ")}"
            data-mcq-option="${idx}"
            ${session.checked ? "disabled" : ""}
          >
            <span class="option-key">${idx + 1}</span>
            ${opt.fa ? `<span class="fa fa-large" lang="fa" dir="rtl">${escapeHtml(formatFa(opt.fa))}</span>` : ""}
            ${opt.label ? `<span style="font-weight:600;">${escapeHtml(opt.label)}</span>` : ""}
            ${opt.sub ? `<span class="option-sub">${escapeHtml(opt.sub)}</span>` : ""}
          </button>
        `;
      })
      .join("");

    return `
      <div class="step-card">
        <div class="step-kicker step-kicker-ruby">${escapeHtml(step.kicker)}</div>
        <h2 class="step-heading">${escapeHtml(step.prompt)}</h2>
        ${showcase}
        <div class="options-grid">${optionsHtml}</div>
      </div>
    `;
  }

  function renderListenMcqStep(step) {
    const optionsHtml = step.options
      .map((opt, idx) => {
        const classes = ["option-btn"];
        if (session.selectedOption === idx) classes.push("is-selected");
        if (session.checked) {
          if (opt.correct) classes.push("is-correct");
          else if (session.selectedOption === idx) classes.push("is-wrong");
        }
        return `
          <button
            type="button"
            class="${classes.join(" ")}"
            data-mcq-option="${idx}"
            ${session.checked ? "disabled" : ""}
          >
            <span class="option-key">${idx + 1}</span>
            ${opt.fa ? `<span class="fa fa-large" lang="fa" dir="rtl">${escapeHtml(formatFa(opt.fa))}</span>` : ""}
            ${opt.label ? `<span style="font-weight:600;">${escapeHtml(opt.label)}</span>` : ""}
            ${opt.sub ? `<span class="option-sub">${escapeHtml(opt.sub)}</span>` : ""}
          </button>
        `;
      })
      .join("");

    return `
      <div class="step-card">
        <div class="step-kicker step-kicker-sky">${escapeHtml(step.kicker)}</div>
        <h2 class="step-heading">${escapeHtml(step.prompt)}</h2>
        <div class="listen-stage">
          <div class="listen-btn-row">
            <button type="button" class="listen-big-btn" data-speak="${escapeHtml(step.audioText)}" data-speak-rate="1">
              ${speakerIconSvg()}
              <span>Listen</span>
            </button>
            <button type="button" class="listen-slow-btn" data-speak="${escapeHtml(step.audioText)}" data-speak-rate="0.68" title="Play slowly">
              <span>Slow (0.7×)</span>
            </button>
          </div>
          <span style="font-size:0.82rem;color:var(--ink-muted);">Tap Listen as many times as you like</span>
        </div>
        <div class="options-grid">${optionsHtml}</div>
      </div>
    `;
  }

  function renderFillBlankStep(step) {
    const chosenOpt = session.selectedOption !== null ? step.options[session.selectedOption] : null;
    const slotClasses = ["blank-slot"];
    if (chosenOpt) slotClasses.push("is-filled");
    if (session.checked) {
      slotClasses.push(session.isCorrect ? "is-correct" : "is-wrong");
    }

    const optionsHtml = step.options
      .map((opt, idx) => {
        const classes = ["option-btn"];
        if (session.selectedOption === idx) classes.push("is-selected");
        if (session.checked) {
          if (opt.correct) classes.push("is-correct");
          else if (session.selectedOption === idx) classes.push("is-wrong");
        }
        return `
          <button
            type="button"
            class="${classes.join(" ")}"
            data-mcq-option="${idx}"
            ${session.checked ? "disabled" : ""}
          >
            <span class="option-key">${idx + 1}</span>
            ${opt.fa ? `<span class="fa fa-large" lang="fa" dir="rtl">${escapeHtml(formatFa(opt.fa))}</span>` : ""}
            ${opt.sub ? `<span class="option-sub">${escapeHtml(opt.sub)}</span>` : ""}
          </button>
        `;
      })
      .join("");

    return `
      <div class="step-card">
        <div class="step-kicker step-kicker-ruby">${escapeHtml(step.kicker)}</div>
        <h2 class="step-heading">${escapeHtml(step.prompt)}</h2>
        <div class="blank-sentence-box" lang="fa" dir="rtl">
          ${step.sentenceBefore ? `<span>${escapeHtml(formatFa(step.sentenceBefore))}</span>` : ""}
          <span class="${slotClasses.join(" ")}">${chosenOpt ? escapeHtml(formatFa(chosenOpt.fa)) : "___"}</span>
          ${step.sentenceAfter ? `<span>${escapeHtml(formatFa(step.sentenceAfter))}</span>` : ""}
        </div>
        ${
          step.audioText && session.checked
            ? `<div style="text-align:center;margin:-0.5rem 0 1rem;">
                <button type="button" class="audio-btn" data-speak="${escapeHtml(step.audioText)}">${speakerIconSvg()}<span>Hear full sentence</span></button>
              </div>`
            : ""
        }
        <div class="options-grid">${optionsHtml}</div>
      </div>
    `;
  }

  function renderBuildWordStep(step) {
    const tiles = session.shuffledTiles || [];
    const placedTiles = session.builtIndices.map((idx) => tiles[idx]);
    const joined =
      step.joinMode === "words"
        ? placedTiles.map((t) => t.text).join(" ")
        : placedTiles.map((t) => t.text).join("");

    const trayHtml = placedTiles.length
      ? placedTiles
          .map(
            (t, pos) => `
          <button
            type="button"
            class="tile-chip tile-chip-placed fa"
            lang="fa"
            dir="rtl"
            data-remove-built="${pos}"
            ${session.checked ? "disabled" : ""}
          >${escapeHtml(formatFa(t.text))}</button>`
          )
          .join("")
      : `<span class="builder-placeholder">Tap tiles below in Persian order (Right → Left)</span>`;

    const bankHtml = tiles
      .map((t, idx) => {
        const used = session.builtIndices.includes(idx);
        return `
          <button
            type="button"
            class="tile-chip fa ${used ? "is-used" : ""}"
            lang="fa"
            dir="rtl"
            data-add-tile="${idx}"
            ${used || session.checked ? "disabled" : ""}
          >${escapeHtml(formatFa(t.text))}</button>
        `;
      })
      .join("");

    return `
      <div class="step-card">
        <div class="step-kicker step-kicker-ruby">${escapeHtml(step.kicker)}</div>
        <h2 class="step-heading">${escapeHtml(step.prompt)}</h2>
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0.5rem;margin-bottom:1rem;">
          <span class="prompt-translit">Target: ${escapeHtml(step.targetTranslit)}</span>
          ${
            step.audioText
              ? `<button type="button" class="audio-btn" data-speak="${escapeHtml(step.audioText)}">${speakerIconSvg()}<span>Hear target</span></button>`
              : ""
          }
        </div>

        <div class="builder-tray" aria-label="Selected Persian tiles">${trayHtml}</div>

        <div class="builder-joined-preview">
          ${
            joined
              ? `<span style="font-size:0.78rem;color:var(--ink-muted);text-transform:uppercase;letter-spacing:0.06em;font-weight:700;">Preview</span>
                 <span class="fa fa-large" lang="fa" dir="rtl">${escapeHtml(formatFa(joined))}</span>`
              : `<span style="font-size:0.84rem;color:var(--ink-muted);">Your connected Persian script appears here</span>`
          }
        </div>

        <div class="builder-bank" aria-label="Available Persian tiles">${bankHtml}</div>
      </div>
    `;
  }

  function renderMatchPairsStep(step) {
    const ms = session.matchState;
    const leftHtml = ms.left
      .map((item) => {
        const matched = ms.matchedIds.includes(item.id);
        const selected = ms.selectedLeft === item.id;
        const shaking = ms.shakePair && ms.shakePair.left === item.id;
        return `
          <button
            type="button"
            class="match-btn ${matched ? "is-matched" : ""} ${selected ? "is-selected" : ""} ${shaking ? "is-shake" : ""}"
            data-match-left="${item.id}"
            ${matched ? "disabled" : ""}
          >
            <span style="font-weight:600;font-size:0.93rem;">${escapeHtml(item.label)}</span>
          </button>
        `;
      })
      .join("");

    const rightHtml = ms.right
      .map((item) => {
        const matched = ms.matchedIds.includes(item.id);
        const selected = ms.selectedRight === item.id;
        const shaking = ms.shakePair && ms.shakePair.right === item.id;
        return `
          <button
            type="button"
            class="match-btn ${matched ? "is-matched" : ""} ${selected ? "is-selected" : ""} ${shaking ? "is-shake" : ""}"
            data-match-right="${item.id}"
            ${matched ? "disabled" : ""}
          >
            <span class="fa fa-medium" lang="fa" dir="rtl">${escapeHtml(formatFa(item.label))}</span>
          </button>
        `;
      })
      .join("");

    return `
      <div class="step-card">
        <div class="step-kicker step-kicker-ruby">${escapeHtml(step.kicker)}</div>
        <h2 class="step-heading">${escapeHtml(step.prompt)}</h2>
        <p class="step-lead">Tap one Persian word and its matching meaning. (${ms.matchedIds.length} of ${step.pairs.length} paired)</p>
        <div class="match-board">
          <div class="match-col">
            <div class="match-col-label">Sound &amp; Meaning</div>
            ${leftHtml}
          </div>
          <div class="match-col">
            <div class="match-col-label">Persian</div>
            ${rightHtml}
          </div>
        </div>
      </div>
    `;
  }

  function renderStoryStep(step) {
    const linesHtml = step.lines
      .map((line, idx) => {
        const revealed = Boolean(session.storyRevealed[idx]);
        return `
          <div class="story-line">
            <div class="story-line-top">
              <button type="button" class="audio-btn" data-speak="${escapeHtml(line.fa)}" aria-label="Listen to line ${idx + 1}">
                ${speakerIconSvg()}
              </button>
              <div class="story-line-fa fa" lang="fa" dir="rtl">${escapeHtml(formatFa(line.fa))}</div>
            </div>
            <div class="story-line-translit">${escapeHtml(line.translit)}</div>
            ${
              revealed
                ? `<div class="story-line-en">${escapeHtml(line.en)}</div>`
                : `<div><button type="button" class="link-btn" data-reveal-story="${idx}">Show English translation</button></div>`
            }
          </div>
        `;
      })
      .join("");

    return `
      <div class="step-card">
        <div class="step-kicker step-kicker-sky">${escapeHtml(step.kicker)}</div>
        <h2 class="step-heading">${escapeHtml(step.title)}</h2>
        <p class="step-lead">${escapeHtml(step.lead)}</p>
        <div class="story-lines">${linesHtml}</div>
      </div>
    `;
  }

  function renderLessonFooter(step) {
    const feedback = document.getElementById("feedback-banner");
    const actions = document.getElementById("lesson-actions");
    const isPassive = step.type === "teach_rule" || step.type === "teach_letter" || step.type === "story_read";
    const isMatchDone = step.type === "match_pairs" && session.matchState.matchedIds.length === step.pairs.length;

    if (session.checked) {
      feedback.hidden = false;
      feedback.className = `feedback-banner ${session.isCorrect ? "is-correct" : "is-wrong"}`;
      feedback.innerHTML = `
        <strong>${session.isCorrect ? "آفَرین! Nicely done." : "Not quite — take a closer look:"}</strong>
        <span>${escapeHtml(step.explanation || "Keep going, you're building great intuition.")}</span>
      `;
    } else if (isMatchDone) {
      feedback.hidden = false;
      feedback.className = "feedback-banner is-correct";
      feedback.innerHTML = `<strong>All pairs matched!</strong><span>Every word is clicking into place.</span>`;
    } else {
      feedback.hidden = true;
    }

    const canGoBack = session.stepIndex > 0;
    const backBtn = canGoBack
      ? `<button type="button" class="btn btn-soft" id="lesson-back-btn">Back</button>`
      : `<span></span>`;

    if (isPassive || isMatchDone || session.checked) {
      const nextLabel = session.stepIndex === session.lesson.steps.length - 1 ? "Finish Lesson" : "Continue";
      const retryBtn =
        session.checked && !session.isCorrect
          ? `<button type="button" class="btn btn-soft" id="lesson-retry-btn">Try again</button>`
          : backBtn;
      actions.innerHTML = `
        ${retryBtn}
        <button type="button" class="btn btn-primary" id="lesson-next-btn">${nextLabel}</button>
      `;
      if (document.getElementById("lesson-back-btn")) {
        document.getElementById("lesson-back-btn").onclick = goPrevStep;
      }
      if (document.getElementById("lesson-retry-btn")) {
        document.getElementById("lesson-retry-btn").onclick = () => {
          prepareStepState(step);
          renderLessonStep();
        };
      }
      document.getElementById("lesson-next-btn").onclick = goNextStep;
      return;
    }

    if (step.type === "match_pairs") {
      actions.innerHTML = `
        ${backBtn}
        <span style="font-size:0.86rem;color:var(--ink-muted);">Match all ${step.pairs.length} pairs to continue</span>
      `;
      if (document.getElementById("lesson-back-btn")) {
        document.getElementById("lesson-back-btn").onclick = goPrevStep;
      }
      return;
    }

    const canCheck =
      ((step.type === "mcq" || step.type === "listen_mcq" || step.type === "fill_blank") &&
        session.selectedOption !== null) ||
      (step.type === "build_word" && session.builtIndices.length > 0);

    actions.innerHTML = `
      ${backBtn}
      <button type="button" class="btn btn-ruby" id="lesson-check-btn" ${canCheck ? "" : "disabled"}>
        Check Answer
      </button>
    `;
    if (document.getElementById("lesson-back-btn")) {
      document.getElementById("lesson-back-btn").onclick = goPrevStep;
    }
    document.getElementById("lesson-check-btn").onclick = checkCurrentStep;
  }

  function checkCurrentStep() {
    if (!session) return;
    const step = session.lesson.steps[session.stepIndex];
    if (step.type === "mcq" || step.type === "listen_mcq" || step.type === "fill_blank") {
      const chosen = step.options[session.selectedOption];
      session.isCorrect = Boolean(chosen && chosen.correct);
      session.checked = true;
    } else if (step.type === "build_word") {
      const tiles = session.shuffledTiles || [];
      const built =
        step.joinMode === "words"
          ? session.builtIndices.map((i) => tiles[i].text).join(" ")
          : session.builtIndices.map((i) => tiles[i].text).join("");
      session.isCorrect = normalizeFa(built) === normalizeFa(step.target);
      session.checked = true;
    }

    if (session.isCorrect) {
      session.combo += 1;
      if (session.combo > session.bestCombo) session.bestCombo = session.combo;
    } else {
      session.combo = 0;
      session.mistakes += 1;
      session.hearts = Math.max(0, session.hearts - 1);
      session.heartJustLost = true;
    }

    playChime(session.isCorrect ? "good" : "bad");
    renderLessonStep();
  }

  function goPrevStep() {
    if (!session || session.stepIndex <= 0) return;
    session.stepIndex -= 1;
    prepareStepState(session.lesson.steps[session.stepIndex]);
    renderLessonStep();
  }

  function goNextStep() {
    if (!session) return;
    if (session.stepIndex < session.lesson.steps.length - 1) {
      session.stepIndex += 1;
      prepareStepState(session.lesson.steps[session.stepIndex]);
      renderLessonStep();
    } else {
      // Complete lesson or quick review!
      const alreadyDone = !session.isReview && state.completedIds.includes(session.lesson.id);
      const base = alreadyDone ? 5 : session.lesson.seeds;
      const perfectBonus = session.mistakes === 0 ? 10 : 0;
      const comboBonus = session.bestCombo >= 3 ? 5 : 0;
      const total = base + perfectBonus + comboBonus;
      const stars = session.mistakes === 0 ? 3 : session.mistakes === 1 ? 2 : 1;

      if (!session.isReview) {
        if (!alreadyDone) state.completedIds.push(session.lesson.id);
        const prevStars = state.lessonStars[session.lesson.id] || 0;
        if (stars > prevStars) state.lessonStars[session.lesson.id] = stars;
      }

      recordDailyPractice(total);
      saveState();
      syncChrome();

      session.earnedSummary = { base, perfectBonus, comboBonus, total, stars };
      session.completed = true;
      playChime("celebrate");
      renderLessonStep();
    }
  }

  function handleMatchTap(side, id) {
    if (!session || !session.matchState) return;
    const ms = session.matchState;
    if (ms.matchedIds.includes(id)) return;
    ms.shakePair = null;

    if (side === "left") ms.selectedLeft = ms.selectedLeft === id ? null : id;
    if (side === "right") {
      ms.selectedRight = ms.selectedRight === id ? null : id;
      const rightItem = ms.right.find((r) => r.id === id);
      if (rightItem) speakPersian(rightItem.label);
    }

    if (ms.selectedLeft !== null && ms.selectedRight !== null) {
      if (ms.selectedLeft === ms.selectedRight) {
        ms.matchedIds.push(ms.selectedLeft);
        ms.selectedLeft = null;
        ms.selectedRight = null;
        const step = session.lesson.steps[session.stepIndex];
        if (step && ms.matchedIds.length === step.pairs.length) {
          session.combo += 1;
          if (session.combo > session.bestCombo) session.bestCombo = session.combo;
        }
        playChime("good");
      } else {
        ms.shakePair = { left: ms.selectedLeft, right: ms.selectedRight };
        ms.selectedLeft = null;
        ms.selectedRight = null;
        playChime("bad");
      }
    }

    renderLessonStep();
  }

  // =========================================================================
  // Master Render & Event Delegation
  // =========================================================================

  function renderMain() {
    syncChrome();
    const main = document.getElementById("app-main");
    if (activeView === "alphabet") {
      main.innerHTML = renderAlphabetView();
    } else if (activeView === "homophones") {
      main.innerHTML = renderHomophonesView();
    } else if (activeView === "grammar") {
      main.innerHTML = renderGrammarView();
    } else {
      main.innerHTML = renderPathView();
    }
  }

  function toggleVowels() {
    state.showVowels = !state.showVowels;
    saveState();
    syncChrome();
    if (session) {
      renderLessonStep();
    } else {
      renderMain();
    }
  }

  // Global delegated clicks
  document.addEventListener("click", (e) => {
    const speakBtn = e.target.closest("[data-speak]");
    if (speakBtn) {
      e.stopPropagation();
      const rate = Number(speakBtn.dataset.speakRate) || 1.0;
      speakPersian(speakBtn.dataset.speak, speakBtn, rate);
      return;
    }

    if (e.target.closest("#quick-review-btn")) {
      startQuickReview();
      return;
    }

    const navBtn = e.target.closest(".nav-btn");
    if (navBtn) {
      activeView = navBtn.dataset.view;
      window.scrollTo({ top: 0, behavior: "smooth" });
      renderMain();
      return;
    }

    const switchBtn = e.target.closest("[data-switch-view]");
    if (switchBtn) {
      activeView = switchBtn.dataset.switchView;
      window.scrollTo({ top: 0, behavior: "smooth" });
      renderMain();
      return;
    }

    const startBtn = e.target.closest("[data-start-lesson]");
    if (startBtn && !startBtn.disabled) {
      startLesson(startBtn.dataset.startLesson);
      return;
    }

    const letterTile = e.target.closest("[data-open-letter]");
    if (letterTile) {
      openLetterModal(letterTile.dataset.openLetter);
      return;
    }

    // Lesson interactions
    const mcqBtn = e.target.closest("[data-mcq-option]");
    if (mcqBtn && session && !session.checked) {
      session.selectedOption = Number(mcqBtn.dataset.mcqOption);
      renderLessonStep();
      return;
    }

    const addTile = e.target.closest("[data-add-tile]");
    if (addTile && session && !session.checked) {
      const idx = Number(addTile.dataset.addTile);
      if (!session.builtIndices.includes(idx)) {
        session.builtIndices.push(idx);
        renderLessonStep();
      }
      return;
    }

    const removeBuilt = e.target.closest("[data-remove-built]");
    if (removeBuilt && session && !session.checked) {
      const pos = Number(removeBuilt.dataset.removeBuilt);
      session.builtIndices.splice(pos, 1);
      renderLessonStep();
      return;
    }

    const matchL = e.target.closest("[data-match-left]");
    if (matchL && session) {
      handleMatchTap("left", Number(matchL.dataset.matchLeft));
      return;
    }

    const matchR = e.target.closest("[data-match-right]");
    if (matchR && session) {
      handleMatchTap("right", Number(matchR.dataset.matchRight));
      return;
    }

    const revealStory = e.target.closest("[data-reveal-story]");
    if (revealStory && session) {
      session.storyRevealed[Number(revealStory.dataset.revealStory)] = true;
      renderLessonStep();
    }
  });

  // Static controls
  document.getElementById("brand-home").addEventListener("click", (e) => {
    e.preventDefault();
    activeView = "path";
    renderMain();
  });

  document.getElementById("global-vowel-toggle").addEventListener("click", toggleVowels);
  document.getElementById("lesson-vowel-toggle").addEventListener("click", toggleVowels);
  document.getElementById("lesson-exit-btn").addEventListener("click", exitLesson);
  document.getElementById("letter-modal-close").addEventListener("click", closeLetterModal);

  document.getElementById("letter-modal").addEventListener("click", (e) => {
    if (e.target.id === "letter-modal") closeLetterModal();
  });

  document.getElementById("unlock-all-toggle").addEventListener("change", (e) => {
    state.unlockAll = e.target.checked;
    saveState();
    renderMain();
  });

  document.getElementById("reset-progress-btn").addEventListener("click", () => {
    if (window.confirm("Reset your completed lessons, stars, streak, and pomegranate seeds?")) {
      state.completedIds = [];
      state.lessonStars = {};
      state.seeds = 0;
      state.streak = 0;
      state.lastPracticeDate = null;
      state.todaySeeds = 0;
      saveState();
      renderMain();
    }
  });

  // Keyboard shortcuts inside lessons (1-4 for MCQ/Listen/Blank, Enter for Check/Continue, Esc to close)
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!document.getElementById("letter-modal").hidden) {
        closeLetterModal();
      } else if (session) {
        exitLesson();
      }
      return;
    }

    if (!session || session.completed) return;
    const step = session.lesson.steps[session.stepIndex];

    if (
      (step.type === "mcq" || step.type === "listen_mcq" || step.type === "fill_blank") &&
      !session.checked &&
      ["1", "2", "3", "4"].includes(e.key)
    ) {
      const idx = Number(e.key) - 1;
      if (idx < step.options.length) {
        session.selectedOption = idx;
        renderLessonStep();
      }
    } else if (e.key === "Enter") {
      const checkBtn = document.getElementById("lesson-check-btn");
      const nextBtn = document.getElementById("lesson-next-btn");
      if (checkBtn && !checkBtn.disabled) {
        e.preventDefault();
        checkBtn.click();
      } else if (nextBtn && !nextBtn.disabled) {
        e.preventDefault();
        nextBtn.click();
      }
    }
  });

  // Initial render
  renderMain();
})();
