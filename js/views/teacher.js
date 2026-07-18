/* views/teacher.js — classroom smart-board presentation mode.
   Giant character · hide/reveal · stroke animation (slow/normal/fast) ·
   prev/next · fullscreen · persistent classroom scoreboard.
   Keyboard: ← → space(reveal) A(animate) F(fullscreen) Esc(exit) */
import { db, kv } from '../db.js';
import { $, h, esc, toast } from '../util.js';
import { charDataLoader } from '../engine.js';

export async function renderTeacher(view, quizId) {
  const quiz = await db.get('quizzes', quizId);
  if (!quiz || !quiz.chars.length) {
    view.innerHTML = '<div class="empty"><h3>Quiz not found or empty</h3><p><a href="#/library" style="color:var(--seal)">Back to Library</a></p></div>';
    return;
  }
  const scoreboard = await kv.get('scoreboard', [{ name: 'Team 红', score: 0 }, { name: 'Team 蓝', score: 0 }]);
  let i = 0, revealed = false, speed = 1, writer = null;

  const el = h(`<div class="teacher" role="application" aria-label="Teacher presentation">
    <div class="teacher-top">
      <span>▣ ${esc(quiz.title)}</span>
      <span data-el="pos"></span>
      <span><kbd>←</kbd> <kbd>→</kbd> <kbd>Space</kbd> reveal · <kbd>A</kbd> animate · <kbd>F</kbd> fullscreen</span>
    </div>
    <div class="teacher-stage">
      <div class="teacher-frame">
        <svg class="writer-grid" viewBox="0 0 100 100" preserveAspectRatio="none">
          <line x1="50" y1="4" x2="50" y2="96"/><line x1="4" y1="50" x2="96" y2="50"/>
          <line x1="8" y1="8" x2="92" y2="92" opacity=".4"/><line x1="92" y1="8" x2="8" y2="92" opacity=".4"/>
        </svg>
        <div class="teacher-char" data-el="char">?</div>
        <div data-el="anim" style="position:absolute;inset:0;display:none"></div>
      </div>
    </div>
    <div class="teacher-bottom">
      <button class="btn" data-a="prev">← Previous</button>
      <button class="btn primary" data-a="reveal">👁 Reveal answer</button>
      <button class="btn" data-a="anim">♒ Stroke animation</button>
      <span class="speed-group">
        <button class="btn" data-sp="0.4">Slow</button>
        <button class="btn on" data-sp="1">Normal</button>
        <button class="btn" data-sp="2.2">Fast</button>
      </span>
      <button class="btn" data-a="next">Next →</button>
      <button class="btn" data-a="full">⛶ Fullscreen</button>
      <button class="btn" data-a="team">＋ Team</button>
      <button class="btn" data-a="exit">✕ Exit</button>
    </div>
    <div class="scoreboard" data-el="board"></div>
  </div>`);
  document.body.appendChild(el);
  const E = k => el.querySelector(`[data-el="${k}"]`);

  const drawBoard = () => {
    const b = E('board'); b.innerHTML = '';
    scoreboard.forEach((t, idx) => {
      const card = h(`<div class="team">
        <div class="t-name">${esc(t.name)}</div>
        <div class="t-score">${t.score}</div>
        <div class="t-btns"><button aria-label="minus">−</button><button aria-label="plus">＋</button><button aria-label="remove team">✕</button></div>
      </div>`);
      const [minus, plus, kill] = card.querySelectorAll('button');
      const save = () => kv.set('scoreboard', scoreboard);
      plus.onclick = () => { t.score++; save(); drawBoard(); };
      minus.onclick = () => { t.score = Math.max(0, t.score - 1); save(); drawBoard(); };
      kill.onclick = () => { scoreboard.splice(idx, 1); save(); drawBoard(); };
      card.querySelector('.t-name').onclick = () => {
        const name = prompt('Team name', t.name);
        if (name) { t.name = name; save(); drawBoard(); }
      };
      b.appendChild(card);
    });
  };

  const show = () => {
    revealed = false;
    E('pos').textContent = `Character ${i + 1} / ${quiz.chars.length}`;
    E('anim').style.display = 'none';
    E('anim').innerHTML = '';
    writer = null;
    E('char').style.display = 'grid';
    E('char').textContent = '?';
    E('char').style.color = '#5A574E';
    el.querySelector('[data-a="reveal"]').textContent = '👁 Reveal answer';
  };
  const reveal = () => {
    revealed = !revealed;
    E('char').textContent = revealed ? quiz.chars[i] : '?';
    E('char').style.color = revealed ? '#F2F0E8' : '#5A574E';
    el.querySelector('[data-a="reveal"]').textContent = revealed ? '🙈 Hide answer' : '👁 Reveal answer';
  };
  const animate = () => {
    const mount = E('anim');
    E('char').style.display = 'none';
    mount.style.display = 'block';
    mount.innerHTML = '';
    const size = mount.clientWidth || 400;
    writer = HanziWriter.create(mount, quiz.chars[i], {
      width: size, height: size, padding: Math.round(size * 0.1),
      strokeColor: '#F2F0E8', radicalColor: '#E2695C', showCharacter: false,
      strokeAnimationSpeed: speed, delayBetweenStrokes: 300 / speed, charDataLoader,
    });
    writer.animateCharacter();
    revealed = true;
  };
  const step = d => { i = (i + d + quiz.chars.length) % quiz.chars.length; show(); };

  el.addEventListener('click', e => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    const sp = e.target.closest('[data-sp]')?.dataset.sp;
    if (sp) {
      speed = parseFloat(sp);
      el.querySelectorAll('[data-sp]').forEach(b => b.classList.toggle('on', b.dataset.sp === sp));
      if (E('anim').style.display === 'block') animate();
      return;
    }
    if (a === 'prev') step(-1);
    if (a === 'next') step(1);
    if (a === 'reveal') { E('anim').style.display = 'none'; E('char').style.display = 'grid'; reveal(); }
    if (a === 'anim') animate();
    if (a === 'full') document.fullscreenElement ? document.exitFullscreen() : el.requestFullscreen?.().catch(() => toast('Fullscreen blocked by browser', { kind: 'seal' }));
    if (a === 'team') { scoreboard.push({ name: `Team ${scoreboard.length + 1}`, score: 0 }); kv.set('scoreboard', scoreboard); drawBoard(); }
    if (a === 'exit') exit();
  });

  const onKey = e => {
    if (e.key === 'ArrowRight') step(1);
    else if (e.key === 'ArrowLeft') step(-1);
    else if (e.key === ' ') { e.preventDefault(); reveal(); }
    else if (e.key.toLowerCase() === 'a') animate();
    else if (e.key.toLowerCase() === 'f') el.querySelector('[data-a="full"]').click();
    else if (e.key === 'Escape' && !document.fullscreenElement) exit();
  };
  document.addEventListener('keydown', onKey);

  function exit() {
    document.removeEventListener('keydown', onKey);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    el.remove();
    location.hash = '#/library';
  }

  drawBoard();
  show();
  view.innerHTML = '<p class="muted">Teacher mode is running fullscreen. Press Esc to exit.</p>';
  return () => { document.removeEventListener('keydown', onKey); el.remove(); };
}
