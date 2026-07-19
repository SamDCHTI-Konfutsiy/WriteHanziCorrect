/* views/practice.js — pick a quiz + mode, then hand off to the engine.
   Also the entry point for session recovery (Resume previous session). */
import { db, kv } from '../db.js';
import { $, h, esc, toast } from '../util.js';
import { MODES, PracticeSession } from '../engine.js';

const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

let pendingResume = null;

export function resumeSession(sess) {
  pendingResume = sess;
  if (location.hash === '#/practice') {
    renderPractice($('#view'));
  } else {
    location.hash = '#/practice'; // router calls renderPractice, which consumes pendingResume
  }
}

export async function renderPractice(view, quizIdOrMode) {
  if (pendingResume) {
    const sess = pendingResume;
    pendingResume = null;
    new PracticeSession(view, {
      mode: sess.mode, chars: sess.chars, quizId: sess.quizId,
      quizTitle: sess.quizTitle, resume: sess,
      onExit: () => renderPractice(view),
    });
    return;
  }
  const quizzes = (await db.all('quizzes')).filter(q => !q.archived);
  const wrongSet = await kv.get('wrongSet', []);

  /* deep links: #/practice/mistakes and #/practice/<quizId> */
  if (quizIdOrMode === 'mistakes') return startMistakes(view, wrongSet);
  const preset = quizzes.find(q => q.id === quizIdOrMode);
  if (preset) return modePicker(view, preset, wrongSet);

  /* landing: choose quiz or a global mode */
  view.innerHTML = `
    <div class="page-head">
      <div><h1>Practice</h1><div class="page-sub">Pick a quiz, or jump straight into a global mode.</div></div>
    </div>
    <div class="mode-grid" style="margin-bottom:26px">
      <button class="mode-card" data-mode="mistakes">
        <div class="mi">↻</div><h3>Mistake review <span class="chip seal">${wrongSet.length}</span></h3>
        <p>${wrongSet.length ? 'Only the characters you have missed.' : 'Nothing pending — great work.'}</p></button>
      <button class="mode-card" data-mode="random">
        <div class="mi">☯</div><h3>Random practice</h3><p>10 random characters from your whole library.</p></button>
    </div>
    <h2 style="font-size:17px;margin-bottom:12px">Your quizzes</h2>
    <div class="grid cols-3">
      ${quizzes.length ? quizzes.map(q => `
        <button class="card quiz-card" data-quiz="${q.id}" style="--qc:${esc(q.color)};text-align:left">
          <h3>${esc(q.title)}</h3>
          <div class="chars-preview">${esc(q.chars.slice(0, 8).join(''))}</div>
          <div class="meta"><span class="chip">${q.chars.length} 字</span>${q.favorite ? '<span class="chip">★</span>' : ''}</div>
        </button>`).join('')
      : `<div class="empty" style="grid-column:1/-1"><div class="tzg">写</div><p style="margin:0">No quizzes yet — <a href="#/library" style="color:var(--seal)">create one in the Library</a>.</p></div>`}
    </div>`;

  view.onclick = e => {
    const qid = e.target.closest('[data-quiz]')?.dataset.quiz;
    const mode = e.target.closest('[data-mode]')?.dataset.mode;
    if (qid) modePicker(view, quizzes.find(q => q.id === qid), wrongSet);
    if (mode === 'mistakes') startMistakes(view, wrongSet);
    if (mode === 'random') startRandom(view, quizzes);
  };
}

function modePicker(view, quiz, wrongSet) {
  const missed = quiz.chars.filter(c => wrongSet.includes(c));
  view.innerHTML = `
    <div class="page-head">
      <div><h1 style="display:flex;gap:10px;align-items:center"><span class="dot" style="background:${esc(quiz.color)};width:14px;height:14px"></span>${esc(quiz.title)}</h1>
        <div class="page-sub">${quiz.chars.length} characters · choose a mode</div></div>
      <div class="head-actions"><a class="btn" href="#/practice">← All quizzes</a></div>
    </div>
    <div class="mode-grid" id="modes"></div>`;
  const grid = $('#modes', view);
  const entries = [
    ['write', quiz.chars],
    ['stroke', quiz.chars],
    ['timed', quiz.chars],
    ['exam', shuffle(quiz.chars)],
    ['mistakes', missed],
    ['random', shuffle(quiz.chars).slice(0, Math.min(10, quiz.chars.length))],
    ['teacher', quiz.chars],
  ];
  for (const [mode, chars] of entries) {
    const m = MODES[mode];
    const dis = mode === 'mistakes' && !missed.length;
    const card = h(`<button class="mode-card" ${dis ? 'disabled style="opacity:.5;cursor:not-allowed"' : ''}>
      <div class="mi">${m.icon}</div><h3>${m.name}${mode === 'mistakes' ? ` <span class="chip seal">${missed.length}</span>` : ''}</h3>
      <p>${m.desc}</p></button>`);
    card.onclick = () => {
      if (dis) return;
      if (mode === 'teacher') { location.hash = `#/teacher/${quiz.id}`; return; }
      start(view, mode, chars, quiz.id, quiz.title);
    };
    grid.appendChild(card);
  }
}

function start(view, mode, chars, quizId, quizTitle) {
  if (!chars.length) return toast('This quiz has no characters yet', { kind: 'seal' });
  new PracticeSession(view, { mode, chars, quizId, quizTitle, onExit: () => renderPractice(view, quizId || undefined) });
}

function startMistakes(view, wrongSet) {
  if (!wrongSet.length) {
    toast('No mistakes to review — 太好了!', { kind: 'jade' });
    return renderPractice(view);
  }
  start(view, 'mistakes', shuffle(wrongSet), null, 'Wrong characters');
}

function startRandom(view, quizzes) {
  const pool = [...new Set(quizzes.flatMap(q => q.chars))];
  if (!pool.length) return toast('Your library has no characters yet', { kind: 'seal' });
  start(view, 'random', shuffle(pool).slice(0, 10), null, 'Random mix');
}
