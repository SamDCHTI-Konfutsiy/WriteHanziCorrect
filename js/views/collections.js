/* views/collections.js — unlimited folders for quizzes, plus favorites overview. */
import { db, toTrash } from '../db.js';
import { $, h, esc, uid, now, toast, modal, confirmModal, QUIZ_COLORS } from '../util.js';

export async function renderCollections(view) {
  const [collections, quizzes, charStats] = await Promise.all([
    db.all('collections'), db.all('quizzes'), db.all('charStats'),
  ]);
  const favQuizzes = quizzes.filter(q => q.favorite && !q.archived);
  const favChars = charStats.filter(c => c.favorite);
  const countIn = id => quizzes.filter(q => q.collectionId === id && !q.archived).length;
  const refresh = () => renderCollections(view);

  view.innerHTML = `
    <div class="page-head">
      <div><h1>Collections</h1><div class="page-sub">Group quizzes into folders — HSK levels, exams, travel, business… as many as you like.</div></div>
      <div class="head-actions"><button class="btn primary" id="c-new">＋ New collection</button></div>
    </div>
    <div class="grid cols-3" id="c-grid"></div>

    <h2 style="font-size:18px;margin:30px 0 14px">★ Favorites</h2>
    <div class="two-col">
      <div class="card panel"><h3>Favorite quizzes</h3>
        ${favQuizzes.length ? favQuizzes.map(q => `
          <a class="btn ghost" style="display:flex;justify-content:space-between;width:100%" href="#/practice/${q.id}">
            <span><span class="dot" style="background:${esc(q.color)};margin-right:8px"></span>${esc(q.title)}</span>
            <span class="muted">${q.chars.length} 字 ▶</span></a>`).join('')
          : '<p class="muted" style="margin:4px 0 0">Tap ★ on any quiz card to pin it here.</p>'}
      </div>
      <div class="card panel"><h3>Favorite characters</h3>
        ${favChars.length
          ? `<div style="font-family:var(--font-hanzi);font-size:26px;letter-spacing:8px">${favChars.map(c => esc(c.char)).join('')}</div>
             <p class="muted" style="margin:10px 0 0;font-size:12.5px">Starred on the Characters page.</p>`
          : '<p class="muted" style="margin:4px 0 0">Star characters on the <a href="#/stats" style="color:var(--seal)">Characters</a> page.</p>'}
      </div>
    </div>`;

  const grid = $('#c-grid', view);
  if (!collections.length) {
    grid.appendChild(h(`<div class="empty" style="grid-column:1/-1"><div class="tzg">▤</div>
      <h3 style="margin-bottom:6px">No collections yet</h3><p style="margin:0">Create folders like HSK1, Exam prep, or Travel Chinese.</p></div>`));
  }
  for (const c of collections.sort((a, b) => b.favorite - a.favorite || a.name.localeCompare(b.name))) {
    const n = countIn(c.id);
    const card = h(`<article class="card quiz-card" style="--qc:${esc(c.color)}">
      <button class="fav ${c.favorite ? 'on' : ''}" aria-label="Favorite collection">★</button>
      <h3>▤ ${esc(c.name)}</h3>
      <div class="desc">${n} quiz${n === 1 ? '' : 'zes'} inside</div>
      <div class="acts">
        <button class="btn primary small" data-a="open">Open</button>
        <button class="btn small" data-a="rename">Rename</button>
        <button class="btn ghost small" data-a="delete">Delete</button>
      </div></article>`);
    card.querySelector('.fav').onclick = async () => { c.favorite = !c.favorite; await db.put('collections', c); refresh(); };
    card.querySelector('[data-a="open"]').onclick = () => {
      // jump to library pre-filtered by first tag-like match: simplest = show quizzes of collection in a modal
      const inside = quizzes.filter(q => q.collectionId === c.id);
      modal({
        title: `▤ ${c.name}`, wide: true,
        body: inside.length ? h(`<div>${inside.map(q => `
          <a class="btn ghost" style="display:flex;justify-content:space-between;width:100%" href="#/practice/${q.id}">
            <span><span class="dot" style="background:${esc(q.color)};margin-right:8px"></span>${esc(q.title)} ${q.archived ? '<span class="chip">archived</span>' : ''}</span>
            <span class="muted">${q.chars.length} 字 ▶</span></a>`).join('')}</div>`)
          : 'No quizzes assigned yet. Open a quiz in the editor and pick this collection.',
        actions: [{ label: 'Close', kind: 'primary' }],
      });
    };
    card.querySelector('[data-a="rename"]').onclick = () => editDialog(c, refresh);
    card.querySelector('[data-a="delete"]').onclick = async () => {
      const ok = await confirmModal({
        title: `Delete “${c.name}”?`,
        body: `Quizzes inside are kept — they just lose the folder. The collection moves to Trash.`,
      });
      if (!ok) return;
      const tr = await toTrash('collection', c);
      await db.del('collections', c.id);
      for (const q of quizzes.filter(q => q.collectionId === c.id)) { q.collectionId = null; await db.put('quizzes', q); }
      refresh();
      toast(`Deleted collection`, {
        actionLabel: 'Undo',
        onAction: async () => { await db.put('collections', c); await db.del('trash', tr.id); refresh(); },
      });
    };
    grid.appendChild(card);
  }

  $('#c-new', view).onclick = () => editDialog(null, refresh);
}

function editDialog(existing, refresh) {
  const c = existing || { id: uid('c'), name: '', color: QUIZ_COLORS[1], favorite: false, createdAt: now() };
  const body = h(`<div>
    <div class="field"><label class="label" for="cn">Name</label>
      <input id="cn" class="input" value="${esc(c.name)}" placeholder="HSK 2, Exam prep, Travel Chinese…"></div>
    <div class="field" style="margin:0"><label class="label">Color</label>
      <div class="color-swatches">${QUIZ_COLORS.map(x =>
        `<button class="swatch ${x === c.color ? 'on' : ''}" style="background:${x}" data-c="${x}"></button>`).join('')}</div></div>
  </div>`);
  body.querySelectorAll('.swatch').forEach(s => s.onclick = () => {
    c.color = s.dataset.c;
    body.querySelectorAll('.swatch').forEach(x => x.classList.toggle('on', x === s));
  });
  modal({
    title: existing ? 'Rename collection' : 'New collection', body,
    actions: [
      { label: 'Cancel', kind: 'ghost' },
      {
        label: existing ? 'Save' : 'Create', kind: 'primary',
        onClick: async () => {
          c.name = body.querySelector('#cn').value.trim() || 'Untitled';
          await db.put('collections', c);
          refresh();
          toast(existing ? 'Saved' : 'Collection created', { kind: 'jade' });
        },
      },
    ],
  });
  setTimeout(() => body.querySelector('#cn').focus(), 40);
}
