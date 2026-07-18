/* views/library.js — Quiz Library: full CRUD + search / sort / filter / archive / export / import. */
import { db } from '../db.js';
import { $, $$, h, esc, uid, now, fmtDate, toast, modal, normalizeQuiz, safeDeleteQuiz, parseChars } from '../util.js';
import { exportQuizzes, importFiles } from '../importexport.js';

const state = { search: '', sort: 'updated', filter: 'active', tag: '', selecting: false, selected: new Set() };

export async function renderLibrary(view) {
  const [quizzes, collections] = await Promise.all([db.all('quizzes'), db.all('collections')]);
  const colName = id => collections.find(c => c.id === id)?.name;
  const allTags = [...new Set(quizzes.flatMap(q => q.tags))].sort();

  let list = quizzes.filter(q => {
    if (state.filter === 'active' && q.archived) return false;
    if (state.filter === 'archived' && !q.archived) return false;
    if (state.filter === 'favorites' && !q.favorite) return false;
    if (state.tag && !q.tags.includes(state.tag)) return false;
    const s = state.search.trim().toLowerCase();
    if (s && !(q.title.toLowerCase().includes(s) || q.description.toLowerCase().includes(s)
      || q.chars.join('').includes(state.search.trim()) || q.tags.some(t => t.toLowerCase().includes(s)))) return false;
    return true;
  });
  list.sort({
    updated: (a, b) => b.updatedAt - a.updatedAt,
    created: (a, b) => b.createdAt - a.createdAt,
    title: (a, b) => a.title.localeCompare(b.title),
    size: (a, b) => b.chars.length - a.chars.length,
  }[state.sort]);

  view.innerHTML = `
    <div class="page-head">
      <div><h1>Quiz Library</h1><div class="page-sub">${quizzes.filter(q => !q.archived).length} active · ${quizzes.filter(q => q.archived).length} archived — every change saves automatically.</div></div>
      <div class="head-actions">
        <button class="btn" data-a="import">⇪ Import</button>
        <button class="btn" data-a="exportAll">⇩ Export all</button>
        <button class="btn ${state.selecting ? 'danger' : ''}" data-a="select">${state.selecting ? '✕ Cancel selection' : '☑ Select'}</button>
        <button class="btn primary" data-a="new">＋ New quiz</button>
      </div>
    </div>
    <div class="toolbar">
      <input class="input" data-a="search" type="search" placeholder="Search title, tag, or 汉字…" value="${esc(state.search)}">
      <select class="input" data-a="filter">
        <option value="active">Active</option><option value="favorites">★ Favorites</option>
        <option value="archived">Archived</option><option value="all">All</option>
      </select>
      <select class="input" data-a="sort">
        <option value="updated">Recently edited</option><option value="created">Newest</option>
        <option value="title">Title A–Z</option><option value="size">Most characters</option>
      </select>
      <select class="input" data-a="tag">
        <option value="">All tags</option>
        ${allTags.map(t => `<option ${t === state.tag ? 'selected' : ''}>${esc(t)}</option>`).join('')}
      </select>
      ${state.selecting ? `<button class="btn primary" data-a="exportSel" ${state.selected.size ? '' : 'disabled'}>⇩ Export ${state.selected.size} selected</button>` : ''}
    </div>
    <div class="grid cols-3" id="quizGrid"></div>
    <input type="file" id="importFile" accept=".txt,.csv,.json" multiple hidden>`;

  $('[data-a="filter"]', view).value = state.filter;
  $('[data-a="sort"]', view).value = state.sort;

  const refresh = () => renderLibrary(view);
  const grid = $('#quizGrid', view);

  if (!list.length) {
    grid.innerHTML = '';
    grid.appendChild(h(`<div class="empty" style="grid-column:1/-1">
      <div class="tzg" style="font-size:30px">写</div>
      <h3 style="margin-bottom:6px">${state.search || state.tag || state.filter !== 'active' ? 'No quizzes match these filters' : 'Your library is empty'}</h3>
      <p style="margin:0 0 14px">Create a quiz or import a TXT / CSV / JSON file — e.g. <code>你好/谢谢/老师/学生</code></p>
      <button class="btn primary" data-a="new">＋ Create your first quiz</button></div>`));
  } else {
    for (const q of list) grid.appendChild(quizCard(q, colName(q.collectionId), refresh));
  }

  /* toolbar wiring (onclick assignment => no listener buildup across re-renders) */
  view.onclick = async e => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'new') createQuizDialog(refresh);
    if (a === 'import') $('#importFile', view).click();
    if (a === 'exportAll') exportDialog(quizzes.filter(q => !q.archived), 'all quizzes');
    if (a === 'select') { state.selecting = !state.selecting; state.selected.clear(); refresh(); }
    if (a === 'exportSel') exportDialog(quizzes.filter(q => state.selected.has(q.id)), 'selected quizzes');
  };
  $('#importFile', view).onchange = async e => { await importFiles(e.target.files); refresh(); };
  $('[data-a="search"]', view).oninput = e => { state.search = e.target.value; refresh(); };
  $('[data-a="filter"]', view).onchange = e => { state.filter = e.target.value; refresh(); };
  $('[data-a="sort"]', view).onchange = e => { state.sort = e.target.value; refresh(); };
  $('[data-a="tag"]', view).onchange = e => { state.tag = e.target.value; refresh(); };
}

/* ---------------- quiz card ---------------- */
function quizCard(q, collectionName, refresh) {
  const card = h(`<article class="card quiz-card ${q.archived ? 'archived' : ''}" style="--qc:${esc(q.color)}">
    ${state.selecting ? `<label style="position:absolute;top:12px;left:12px"><input type="checkbox" data-sel ${state.selected.has(q.id) ? 'checked' : ''}></label>` : ''}
    <button class="fav ${q.favorite ? 'on' : ''}" title="Favorite" aria-label="Toggle favorite">★</button>
    <h3 style="${state.selecting ? 'padding-left:26px' : ''}">${esc(q.title)}</h3>
    <div class="desc">${esc(q.description)}</div>
    <div class="chars-preview" title="${esc(q.chars.join(' '))}">${esc(q.chars.slice(0, 10).join(''))}</div>
    <div class="meta">
      <span class="chip"><span class="dot" style="background:${esc(q.color)}"></span>${q.chars.length} 字</span>
      ${collectionName ? `<span class="chip jade">▤ ${esc(collectionName)}</span>` : ''}
      ${q.tags.slice(0, 3).map(t => `<span class="chip seal">${esc(t)}</span>`).join('')}
      <span class="chip" title="Created ${fmtDate(q.createdAt)}">✎ ${fmtDate(q.updatedAt)}</span>
    </div>
    <div class="acts">
      <a class="btn primary small" href="#/practice/${q.id}">▶ Practice</a>
      <a class="btn small" href="#/quiz/${q.id}/edit">Edit</a>
      <span class="kebab">
        <button class="btn ghost small" data-a="menu" aria-label="More actions">⋯</button>
        <span class="menu">
          <button data-a="teacher">▣ Teacher mode</button>
          <button data-a="rename">Rename</button>
          <button data-a="duplicate">Duplicate</button>
          <hr>
          <button data-a="exp-json">Export JSON</button>
          <button data-a="exp-txt">Export TXT</button>
          <button data-a="exp-csv">Export CSV</button>
          <hr>
          <button data-a="archive">${q.archived ? '⤴ Restore from archive' : '⤵ Archive'}</button>
          <button data-a="delete" class="danger">Delete…</button>
        </span>
      </span>
    </div>
  </article>`);

  card.querySelector('[data-sel]')?.addEventListener('change', e => {
    e.target.checked ? state.selected.add(q.id) : state.selected.delete(q.id);
    refresh();
  });
  card.querySelector('.fav').onclick = async () => {
    q.favorite = !q.favorite; q.updatedAt = now();
    await db.put('quizzes', q); refresh();
  };
  const menu = card.querySelector('.menu');
  card.querySelector('[data-a="menu"]').onclick = e => {
    e.stopPropagation();
    $$('.menu.open').forEach(m => m !== menu && m.classList.remove('open'));
    menu.classList.toggle('open');
  };
  document.addEventListener('click', () => menu.classList.remove('open'), { once: true });

  menu.addEventListener('click', async e => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (!a) return;
    if (a === 'teacher') location.hash = `#/teacher/${q.id}`;
    if (a === 'rename') renameDialog(q, refresh);
    if (a === 'duplicate') {
      const copy = normalizeQuiz({ ...q, id: uid('q'), title: `${q.title} (copy)`, createdAt: now(), updatedAt: now(), favorite: false });
      await db.put('quizzes', copy); refresh(); toast(`Duplicated as “${copy.title}”`, { kind: 'jade' });
    }
    if (a === 'exp-json') exportQuizzes([q], 'json');
    if (a === 'exp-txt') exportQuizzes([q], 'txt');
    if (a === 'exp-csv') exportQuizzes([q], 'csv');
    if (a === 'archive') {
      q.archived = !q.archived; q.updatedAt = now();
      await db.put('quizzes', q); refresh();
      toast(q.archived ? 'Archived — find it under Filter → Archived' : 'Restored to active');
    }
    if (a === 'delete') safeDeleteQuiz(q, refresh);
  });
  return card;
}

/* ---------------- dialogs ---------------- */
export function createQuizDialog(refresh) {
  const body = h(`<div>
    <div class="field"><label class="label" for="nq-t">Title</label><input id="nq-t" class="input" placeholder="HSK1 · Lesson 3"></div>
    <div class="field"><label class="label" for="nq-c">Characters <span style="text-transform:none;font-weight:400">— paste anything: 你好/谢谢/老师</span></label>
      <textarea id="nq-c" class="input" placeholder="你好/谢谢/老师/学生"></textarea>
      <div class="muted" style="font-size:12.5px;margin-top:4px" id="nq-count">0 characters detected</div></div>
  </div>`);
  const count = body.querySelector('#nq-count');
  body.querySelector('#nq-c').addEventListener('input', e => {
    const n = parseChars(e.target.value).length;
    count.textContent = `${n} character${n === 1 ? '' : 's'} detected`;
  });
  modal({
    title: 'New quiz', body,
    actions: [
      { label: 'Cancel', kind: 'ghost' },
      {
        label: 'Create & edit', kind: 'primary',
        onClick: async () => {
          const chars = parseChars(body.querySelector('#nq-c').value);
          const title = body.querySelector('#nq-t').value.trim() || 'Untitled quiz';
          const q = normalizeQuiz({ title, chars });
          await db.put('quizzes', q);
          toast('Quiz created — auto-saved', { kind: 'jade' });
          location.hash = `#/quiz/${q.id}/edit`;
          refresh?.();
        },
      },
    ],
  });
}

function renameDialog(q, refresh) {
  const body = h(`<div class="field"><label class="label" for="rn">Title</label><input id="rn" class="input" value="${esc(q.title)}"></div>`);
  modal({
    title: 'Rename quiz', body,
    actions: [
      { label: 'Cancel', kind: 'ghost' },
      {
        label: 'Rename', kind: 'primary',
        onClick: async () => {
          q.title = body.querySelector('#rn').value.trim() || q.title;
          q.updatedAt = now();
          await db.put('quizzes', q); refresh(); toast('Renamed', { kind: 'jade' });
        },
      },
    ],
  });
  setTimeout(() => body.querySelector('#rn').select(), 40);
}

function exportDialog(quizzes, label) {
  if (!quizzes.length) return toast('Nothing to export', { kind: 'seal' });
  modal({
    title: `Export ${label}`,
    body: `${quizzes.length} quiz${quizzes.length > 1 ? 'zes' : ''} · choose a format. The file downloads directly and can be imported on any device or browser.`,
    actions: [
      { label: 'TXT', onClick: () => exportQuizzes(quizzes, 'txt') },
      { label: 'CSV', onClick: () => exportQuizzes(quizzes, 'csv') },
      { label: 'JSON', kind: 'primary', onClick: () => exportQuizzes(quizzes, 'json') },
    ],
  });
}
