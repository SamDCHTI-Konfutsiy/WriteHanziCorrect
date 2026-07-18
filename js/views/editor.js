/* views/editor.js — quiz editor. Every keystroke auto-saves (debounced 300 ms). */
import { db } from '../db.js';
import { $, h, esc, now, fmtDate, toast, parseChars, QUIZ_COLORS, safeDeleteQuiz } from '../util.js';
import { exportQuizzes } from '../importexport.js';

export async function renderEditor(view, quizId) {
  const q = await db.get('quizzes', quizId);
  if (!q) {
    view.innerHTML = `<div class="empty"><h3>Quiz not found</h3><p>It may have been deleted. Check the <a href="#/trash" style="color:var(--seal)">Trash</a>.</p></div>`;
    return;
  }
  const collections = await db.all('collections');

  view.innerHTML = `
    <div class="page-head">
      <div>
        <h1 style="display:flex;align-items:center;gap:10px"><span class="dot" style="background:${esc(q.color)};width:14px;height:14px"></span>Edit quiz</h1>
        <div class="page-sub">Created ${fmtDate(q.createdAt)} · <span class="save-state" id="saveState">All changes saved</span></div>
      </div>
      <div class="head-actions">
        <a class="btn" href="#/library">← Library</a>
        <a class="btn" href="#/teacher/${q.id}">▣ Teacher mode</a>
        <a class="btn primary" href="#/practice/${q.id}">▶ Practice</a>
      </div>
    </div>

    <div class="editor-grid">
      <div class="card panel">
        <div class="field"><label class="label" for="e-title">Title</label>
          <input id="e-title" class="input" value="${esc(q.title)}"></div>
        <div class="field"><label class="label" for="e-desc">Description</label>
          <textarea id="e-desc" class="input" rows="2">${esc(q.description)}</textarea></div>
        <div class="field"><label class="label" for="e-add">Add characters <span style="text-transform:none;font-weight:400">— paste any text, 汉字 are extracted</span></label>
          <div style="display:flex;gap:8px">
            <input id="e-add" class="input" placeholder="你好/谢谢/老师…">
            <button class="btn" id="e-addBtn">Add</button>
          </div></div>
        <div class="field"><label class="label">Characters (${q.chars.length}) — drag order coming from list position, ✕ removes</label>
          <div class="char-pills" id="e-chars"></div></div>
      </div>

      <div style="display:flex;flex-direction:column;gap:16px">
        <div class="card panel">
          <div class="field"><label class="label">Color label</label>
            <div class="color-swatches" id="e-colors">
              ${QUIZ_COLORS.map(c => `<button class="swatch ${c === q.color ? 'on' : ''}" style="background:${c}" data-c="${c}" aria-label="Color ${c}"></button>`).join('')}
            </div></div>
          <div class="field"><label class="label" for="e-tags">Tags <span style="text-transform:none;font-weight:400">— comma separated</span></label>
            <input id="e-tags" class="input" value="${esc(q.tags.join(', '))}" placeholder="HSK1, food, exam"></div>
          <div class="field" style="margin-bottom:0"><label class="label" for="e-col">Collection</label>
            <select id="e-col" class="input">
              <option value="">— none —</option>
              ${collections.map(c => `<option value="${c.id}" ${c.id === q.collectionId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
            </select></div>
        </div>
        <div class="card panel">
          <h3>Quiz actions</h3>
          <div style="display:flex;flex-direction:column;gap:8px">
            <button class="btn" id="e-expJson">⇩ Export JSON</button>
            <button class="btn" id="e-expTxt">⇩ Export TXT</button>
            <button class="btn" id="e-expCsv">⇩ Export CSV</button>
            <button class="btn danger" id="e-del">Delete quiz…</button>
          </div>
        </div>
      </div>
    </div>`;

  const saveState = $('#saveState', view);
  let t;
  const save = () => {
    saveState.textContent = 'Saving…'; saveState.style.color = 'var(--gold)';
    clearTimeout(t);
    t = setTimeout(async () => {
      q.updatedAt = now();
      await db.put('quizzes', q);
      saveState.textContent = 'All changes saved'; saveState.style.color = 'var(--jade)';
    }, 300);
  };

  const pills = $('#e-chars', view);
  const drawChars = () => {
    pills.innerHTML = '';
    if (!q.chars.length) pills.innerHTML = '<span class="muted" style="font-size:13px">No characters yet — add some above.</span>';
    q.chars.forEach((c, i) => {
      const p = h(`<span class="char-pill">${esc(c)}<button aria-label="Remove ${esc(c)}">✕</button></span>`);
      p.querySelector('button').onclick = () => { q.chars.splice(i, 1); drawChars(); save(); };
      pills.appendChild(p);
    });
    $('.label', pills.closest('.field')).textContent = `Characters (${q.chars.length}) — ✕ removes`;
  };
  drawChars();

  const addFromInput = () => {
    const inp = $('#e-add', view);
    const fresh = parseChars(inp.value).filter(c => !q.chars.includes(c));
    if (fresh.length) { q.chars.push(...fresh); drawChars(); save(); toast(`Added ${fresh.length}`, { kind: 'jade', ms: 1400 }); }
    inp.value = ''; inp.focus();
  };
  $('#e-addBtn', view).onclick = addFromInput;
  $('#e-add', view).addEventListener('keydown', e => { if (e.key === 'Enter') addFromInput(); });

  $('#e-title', view).oninput = e => { q.title = e.target.value; save(); };
  $('#e-desc', view).oninput = e => { q.description = e.target.value; save(); };
  $('#e-tags', view).oninput = e => { q.tags = e.target.value.split(',').map(s => s.trim()).filter(Boolean); save(); };
  $('#e-col', view).onchange = e => { q.collectionId = e.target.value || null; save(); };
  $('#e-colors', view).addEventListener('click', e => {
    const c = e.target.closest('[data-c]')?.dataset.c;
    if (!c) return;
    q.color = c; save();
    view.querySelectorAll('.swatch').forEach(s => s.classList.toggle('on', s.dataset.c === c));
    view.querySelector('.page-head .dot').style.background = c;
  });
  $('#e-expJson', view).onclick = () => exportQuizzes([q], 'json');
  $('#e-expTxt', view).onclick = () => exportQuizzes([q], 'txt');
  $('#e-expCsv', view).onclick = () => exportQuizzes([q], 'csv');
  $('#e-del', view).onclick = () => safeDeleteQuiz(q, () => { location.hash = '#/library'; });
}
