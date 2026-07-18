/* views/trash.js — recycle bin: restore or permanently delete. */
import { db, restoreTrash } from '../db.js';
import { $, h, esc, fmtDate, toast, confirmModal } from '../util.js';

export async function renderTrash(view) {
  const items = (await db.all('trash')).sort((a, b) => b.deletedAt - a.deletedAt);
  const refresh = () => renderTrash(view);

  view.innerHTML = `
    <div class="page-head">
      <div><h1>Trash</h1><div class="page-sub">Deleted quizzes and collections wait here until you restore or purge them.</div></div>
      <div class="head-actions">${items.length ? '<button class="btn danger" id="t-empty">Empty trash…</button>' : ''}</div>
    </div>
    <div class="grid cols-3" id="t-grid"></div>`;

  const grid = $('#t-grid', view);
  if (!items.length) {
    grid.appendChild(h(`<div class="empty" style="grid-column:1/-1"><div class="tzg">空</div>
      <h3 style="margin-bottom:6px">Trash is empty</h3><p style="margin:0">Deleted items appear here with one-tap restore.</p></div>`));
  }
  for (const it of items) {
    const p = it.payload || {};
    const card = h(`<article class="card quiz-card" style="--qc:${esc(p.color || '#7A776D')}">
      <h3>${it.type === 'collection' ? '▤' : '☰'} ${esc(p.title || p.name || 'Item')}</h3>
      <div class="desc">${it.type === 'quiz' ? `${(p.chars || []).length} characters` : 'Collection'} · deleted ${fmtDate(it.deletedAt)}</div>
      ${it.type === 'quiz' ? `<div class="chars-preview">${esc((p.chars || []).slice(0, 8).join(''))}</div>` : ''}
      <div class="acts">
        <button class="btn primary small" data-a="restore">⤴ Restore</button>
        <button class="btn ghost small" data-a="purge">Delete forever</button>
      </div></article>`);
    card.querySelector('[data-a="restore"]').onclick = async () => {
      await restoreTrash(it.id);
      toast(`Restored “${p.title || p.name}”`, { kind: 'jade' });
      refresh();
    };
    card.querySelector('[data-a="purge"]').onclick = async () => {
      if (!await confirmModal({ title: 'Delete forever?', body: `“${esc(p.title || p.name)}” cannot be recovered after this.` })) return;
      await db.del('trash', it.id);
      toast('Permanently deleted');
      refresh();
    };
    grid.appendChild(card);
  }
  $('#t-empty', view)?.addEventListener('click', async () => {
    if (!await confirmModal({ title: 'Empty trash?', body: `${items.length} item${items.length > 1 ? 's' : ''} will be permanently deleted.`, confirmLabel: 'Empty trash' })) return;
    await db.clear('trash');
    toast('Trash emptied');
    refresh();
  });
}
