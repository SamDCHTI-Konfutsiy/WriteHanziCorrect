/* engine.js — the practice engine behind every mode.
   Modes: write · stroke · timed · exam · mistakes · random · (teacher lives in views/teacher.js)
   Responsibilities: render 田字格 + HanziWriter, HUD, timers,
   per-character stats, wrong-character set, history, session recovery. */
import { db, kv } from './db.js';
import { $, h, esc, uid, now, fmtDur, toast, touchStreak } from './util.js';

export const MODES = {
  write:    { name: 'Writing quiz',        icon: '✎', desc: 'Draw each character stroke by stroke with gentle hints.' },
  stroke:   { name: 'Stroke order',        icon: '♒', desc: 'Watch the animation, then trace it at your own speed.' },
  timed:    { name: 'Timed challenge',     icon: '⏱', desc: 'Beat the clock — 30 seconds per character.' },
  exam:     { name: 'Exam mode',           icon: '🎓', desc: 'Write from memory — no outline, no hints, three stroke slips allowed.' },
  mistakes: { name: 'Mistake review',      icon: '↻', desc: 'Practice only the characters you have missed before.' },
  random:   { name: 'Random practice',     icon: '☯', desc: 'A surprise mix drawn from all of your quizzes.' },
  teacher:  { name: 'Teacher presentation', icon: '▣', desc: 'Fullscreen smart-board mode with scoreboard.' },
};

const GRID = `<svg class="writer-grid" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
  <line x1="50" y1="4" x2="50" y2="96"/><line x1="4" y1="50" x2="96" y2="50"/>
  <line x1="8" y1="8" x2="92" y2="92" opacity=".45"/><line x1="92" y1="8" x2="8" y2="92" opacity=".45"/>
</svg>`;

const DATA_CDN = c => `https://cdn.jsdelivr.net/npm/hanzi-writer-data@2.0/${encodeURIComponent(c)}.json`;

export function charDataLoader(char, onLoad, onError) {
  fetch(DATA_CDN(char))
    .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(onLoad)
    .catch(onError);
}

/* ---- stats pipeline ---- */
export async function recordChar(char, { correct, strokeMistakes = 0, timeMs = 0 }) {
  const s = (await db.get('charStats', char)) || {
    char, practiced: 0, correct: 0, mistakes: 0, lastPracticed: 0, totalTimeMs: 0, favorite: false,
  };
  s.practiced += 1;
  if (correct) s.correct += 1;
  s.mistakes += strokeMistakes + (correct ? 0 : 1);
  s.totalTimeMs += timeMs;
  s.lastPracticed = now();
  s.accuracy = s.practiced ? Math.round((s.correct / s.practiced) * 100) : 0;
  await db.put('charStats', s);

  const wrong = new Set(await kv.get('wrongSet', []));
  if (!correct || strokeMistakes >= 3) wrong.add(char); else wrong.delete(char);
  await kv.set('wrongSet', [...wrong]);
  return s;
}

export async function recordSession(sess) {
  await db.put('history', {
    id: uid('h'), ts: now(), quizId: sess.quizId || null, quizTitle: sess.quizTitle,
    mode: sess.mode, chars: sess.chars.length, correct: sess.correct,
    mistakes: sess.mistakes, durationMs: now() - sess.startedAt,
    accuracy: sess.chars.length ? Math.round((sess.correct / sess.chars.length) * 100) : 0,
  });
  await touchStreak();
  await kv.del('activeSession');
}

/* ==================================================================
   PracticeSession — mounts into a container, runs a full session.
   ================================================================== */
export class PracticeSession {
  constructor(root, { mode, chars, quizId = null, quizTitle = 'Practice', resume = null, onExit }) {
    this.root = root;
    this.mode = mode;
    this.chars = chars;
    this.quizId = quizId;
    this.quizTitle = quizTitle;
    this.onExit = onExit;
    this.i = resume?.i ?? 0;
    this.correct = resume?.correct ?? 0;
    this.mistakes = resume?.mistakes ?? 0;
    this.results = resume?.results ?? [];
    this.startedAt = resume?.startedAt ?? now();
    this.charStart = now();
    this.strokeMiss = 0;
    this.writer = null;
    this.timer = null;
    this.timeLeft = 30;
    this.speed = 1;
    this.ended = false;
    this.advancing = false;
    this.render();
    this.loadChar();
  }

  saveSession() {
    kv.set('activeSession', {
      mode: this.mode, chars: this.chars, quizId: this.quizId, quizTitle: this.quizTitle,
      i: this.i, correct: this.correct, mistakes: this.mistakes,
      results: this.results, startedAt: this.startedAt, savedAt: now(),
    });
  }

  render() {
    const m = MODES[this.mode];
    this.root.innerHTML = `
      <div class="practice-wrap">
        <div class="practice-hud">
          <button class="btn ghost small" data-a="quit">← Quit</button>
          <span class="hud-stat">${m.icon} <b>${esc(this.quizTitle)}</b> · ${esc(m.name)}</span>
          ${this.mode === 'timed' ? '<span class="hud-timer" data-el="timer">30</span>' : ''}
        </div>
        <div class="progress"><i data-el="bar" style="width:0%"></i></div>
        <div class="practice-hud">
          <span class="hud-stat">Character <b data-el="pos">1</b> / ${this.chars.length}</span>
          <span class="hud-stat">✔ <b data-el="ok">0</b></span>
          <span class="hud-stat">✘ <b data-el="bad">0</b></span>
        </div>
        <div class="writer-frame" data-el="frame">${GRID}<div data-el="mount" style="position:absolute;inset:0"></div></div>
        <div class="practice-meta" data-el="meta"></div>
        <div class="practice-controls" data-el="controls"></div>
      </div>`;
    this.el = k => this.root.querySelector(`[data-el="${k}"]`);
    this.root.querySelector('[data-a="quit"]').onclick = () => this.quit();
    this.updateHUD();
  }

  updateHUD() {
    this.el('bar').style.width = `${(this.i / this.chars.length) * 100}%`;
    this.el('pos').textContent = Math.min(this.i + 1, this.chars.length);
    this.el('ok').textContent = this.correct;
    this.el('bad').textContent = this.mistakes;
  }

  controls(list) {
    const c = this.el('controls');
    c.innerHTML = '';
    for (const b of list) {
      const el = h(`<button class="btn ${b.kind || ''} ${b.on ? 'on' : ''}">${b.label}</button>`);
      el.onclick = b.onClick;
      if (b.group) { b.group.appendChild(el); if (!b.appended) { c.appendChild(b.group); b.appended = true; } }
      else c.appendChild(el);
    }
    return c;
  }

  size() { return this.el('mount').clientWidth || 320; }

  makeWriter(char, opts = {}) {
    this.el('mount').innerHTML = '';
    const size = this.size();
    this.writer = HanziWriter.create(this.el('mount'), char, {
      width: size, height: size, padding: Math.round(size * 0.08),
      strokeColor: '#191917', radicalColor: '#B7392E',
      outlineColor: '#DDD9CE', drawingColor: '#2F7A63', drawingWidth: 10,
      charDataLoader,
      onLoadCharDataError: () => this.charDataFailed(char),
      ...opts,
    });
    return this.writer;
  }

  /* Stroke data could not be fetched (offline / rare character):
     skip the character without penalising the student. */
  charDataFailed(char) {
    if (this.ended || this.chars[this.i] !== char) return;
    clearInterval(this.timer);
    toast(`No stroke data for “${char}” — skipped`, { kind: 'seal' });
    this.chars.splice(this.i, 1); // shrink the session instead of counting it wrong
    if (!this.chars.length) return this.finish();
    this.loadChar();
  }

  loadChar() {
    if (this.ended) return;
    if (this.i >= this.chars.length) return this.finish();
    const char = this.chars[this.i];
    this.charStart = now();
    this.strokeMiss = 0;
    this.advancing = false; // re-arm charDone guard for the new character
    this.saveSession();
    this.updateHUD();
    clearInterval(this.timer);
    this.el('frame').classList.remove('flash-ok', 'flash-bad');
    this.el('meta').textContent = '';

    if (this.mode === 'stroke') return this.stageAnimation(char);
    this.stageQuiz(char);
  }

  /* --- stroke-order mode: animation first, with full playback controls --- */
  stageAnimation(char) {
    const w = this.makeWriter(char, { showOutline: true, strokeAnimationSpeed: this.speed, delayBetweenStrokes: 260 / this.speed });
    this.el('meta').textContent = 'Watch the stroke order, then trace it yourself.';
    let playing = true;
    const loop = () => {
      if (this.ended || this.writer !== w) return; // session ended or moved on
      w.animateCharacter({ onComplete: () => { if (playing && !this.ended && this.writer === w) setTimeout(loop, 900); } });
    };
    loop();
    const speedGroup = h('<span class="speed-group"></span>');
    const setSpeed = s => { this.speed = s; playing = false; setTimeout(() => { playing = true; this.stageAnimation(char); }, 50); };
    this.controls([
      { label: '⏸ Pause', onClick: e => { playing = !playing; if (playing) loop(); e.target.textContent = playing ? '⏸ Pause' : '▶ Play'; } },
      { label: '↻ Replay', onClick: () => { playing = true; loop(); } },
      { label: 'Slow', group: speedGroup, on: this.speed === 0.4, onClick: () => setSpeed(0.4) },
      { label: 'Normal', group: speedGroup, on: this.speed === 1, onClick: () => setSpeed(1) },
      { label: 'Fast', group: speedGroup, on: this.speed === 2.2, onClick: () => setSpeed(2.2) },
      { label: 'Trace it →', kind: 'primary', onClick: () => { playing = false; this.stageQuiz(char, { showOutline: true, forgiving: true }); } },
    ]);
  }

  /* --- quiz stage (all writing modes) --- */
  stageQuiz(char, extra = {}) {
    const exam = this.mode === 'exam';
    const opts = {
      showCharacter: false, showOutline: extra.showOutline ?? !exam,
      showHintAfterMisses: exam ? false : 3,
      markStrokeCorrectAfterMisses: extra.forgiving ? 2 : (exam ? false : undefined),
      leniency: exam ? 0.9 : 1.14,
    };
    const w = this.makeWriter(char, opts);
    let strokesDone = 0;
    this.el('meta').innerHTML = exam
      ? `Write <b style="font-family:var(--font-hanzi)">${esc(char)}</b> from memory — no outline, no hints.`
      : `Write <b style="font-family:var(--font-hanzi)">${esc(char)}</b> in the grid.`;

    if (this.mode === 'timed') {
      this.timeLeft = 30;
      this.el('timer').textContent = this.timeLeft;
      this.timer = setInterval(() => {
        this.timeLeft--;
        this.el('timer').textContent = this.timeLeft;
        if (this.timeLeft <= 0) { clearInterval(this.timer); w.cancelQuiz(); this.charDone(char, false); }
      }, 1000);
    }

    w.quiz({
      onCorrectStroke: () => { strokesDone++; },
      onMistake: () => {
        this.strokeMiss++;
        this.el('frame').classList.remove('flash-bad'); void this.el('frame').offsetWidth;
        this.el('frame').classList.add('flash-bad');
        if (exam && this.strokeMiss >= 3) { w.cancelQuiz(); this.charDone(char, false); }
      },
      onComplete: () => this.charDone(char, this.strokeMiss < (exam ? 3 : 8)),
    });

    this.controls([
      { label: '💡 Hint', onClick: () => { try { w.highlightStroke(strokesDone); } catch { /* char data pending */ } } },
      { label: '▶ Show animation', onClick: () => { clearInterval(this.timer); this.stageAnimation(char); }, kind: 'ghost' },
      { label: 'Skip (counts wrong)', kind: 'ghost', onClick: () => { clearInterval(this.timer); w.cancelQuiz(); this.charDone(char, false); } },
    ].filter(b => !(exam && b.label.startsWith('💡')) && !(exam && b.label.startsWith('▶'))));
  }

  async charDone(char, ok) {
    if (this.advancing || this.ended) return; // double Skip-click / timer race guard
    this.advancing = true;
    clearInterval(this.timer);
    const timeMs = now() - this.charStart;
    if (ok) this.correct++; else this.mistakes++;
    this.results.push({ char, ok, strokeMistakes: this.strokeMiss, timeMs });
    this.el('frame').classList.remove('flash-ok', 'flash-bad');
    void this.el('frame').offsetWidth;
    this.el('frame').classList.add(ok ? 'flash-ok' : 'flash-bad');
    this.el('ok').textContent = this.correct;
    this.el('bad').textContent = this.mistakes;
    await recordChar(char, { correct: ok, strokeMistakes: this.strokeMiss, timeMs });
    this.i++;
    this.saveSession();
    setTimeout(() => this.loadChar(), ok ? 550 : 750);
  }

  async finish() {
    if (this.ended) return;
    this.ended = true;
    clearInterval(this.timer);
    await recordSession(this);
    const acc = this.chars.length ? Math.round((this.correct / this.chars.length) * 100) : 0;
    const dur = fmtDur(now() - this.startedAt);
    this.root.innerHTML = `
      <div class="practice-wrap">
        <div class="card result-panel">
          <div style="font-size:40px">${acc >= 80 ? '🎉' : acc >= 50 ? '💪' : '📖'}</div>
          <div class="big" style="color:${acc >= 80 ? 'var(--jade)' : acc >= 50 ? 'var(--gold)' : 'var(--seal)'}">${acc}%</div>
          <p class="muted">${this.correct} of ${this.chars.length} correct · ${dur} · ${esc(MODES[this.mode].name)}</p>
          <div class="result-chars">
            ${this.results.map(r => `<span class="tzg ${r.ok ? 'ok' : 'bad'}" title="${r.ok ? 'Correct' : 'Missed'}">${esc(r.char)}</span>`).join('')}
          </div>
          <div class="m-acts" style="justify-content:center">
            ${this.results.some(r => !r.ok) ? '<button class="btn danger" data-a="retryWrong">↻ Practice the misses</button>' : ''}
            <button class="btn" data-a="again">Run it again</button>
            <button class="btn primary" data-a="done">Done</button>
          </div>
        </div>
      </div>`;
    this.root.querySelector('[data-a="done"]').onclick = () => this.onExit?.();
    this.root.querySelector('[data-a="again"]').onclick = () =>
      new PracticeSession(this.root, { mode: this.mode, chars: this.chars, quizId: this.quizId, quizTitle: this.quizTitle, onExit: this.onExit });
    this.root.querySelector('[data-a="retryWrong"]')?.addEventListener('click', () =>
      new PracticeSession(this.root, {
        mode: 'mistakes', chars: this.results.filter(r => !r.ok).map(r => r.char),
        quizTitle: `${this.quizTitle} · misses`, onExit: this.onExit,
      }));
    toast(`Session saved — ${acc}% accuracy`, { kind: acc >= 80 ? 'jade' : '' });
  }

  async quit() {
    this.ended = true;
    clearInterval(this.timer);
    this.writer?.cancelQuiz?.();
    await kv.del('activeSession');
    this.onExit?.();
  }
}
