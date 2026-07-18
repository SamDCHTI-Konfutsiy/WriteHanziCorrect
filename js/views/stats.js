/* views/stats.js — per-character statistics. */
import { db, kv } from '../db.js';
import { $, esc, fmtDate, fmtDur } from '../util.js';

const state = { search: '', sort: 'recent' };

export async function renderStats(view) {
  const [stats, wrongSet] = await Promise.all([db.all('charStats'), kv.get('wrongSet', [])]);

  let list = stats.filter(c => !state.search || c.char.includes(state.search));
  list.sort({
    recent: (a, b) => (b.lastPracticed || 0) - (a.lastPracticed || 0),
    hardest: (a, b) => (a.accuracy ?? 0) - (b.accuracy ?? 0),
    most: (a, b) => b.practiced - a.practiced,
    fav: (a, b) => (b.favorite === true) - (a.favorite === true),
  }[state.sort]);

  view.innerHTML = `
    <div class="page-head">
      <div><h1>Characters</h1><div class="page-sub">${stats.length} characters tracked · ${wrongSet.length} in the mistake queue.</div></div>
      <div class="head-actions"><a class="btn danger" href="#/practice/mistakes">↻ Review mistakes (${wrongSet.length})</a></div>
    </div>
    <div class="toolbar">
      <input class="input" id="s-search" type="search" placeholder="Find a 汉字…" value="${esc(state.search)}">
      <select class="input" id="s-sort">
        <option value="recent">Recently practiced</option>
        <option value="hardest">Lowest accuracy</option>
        <option value="most">Most practiced</option>
        <option value="fav">Favorites first</option>
      </select>
    </div>
    ${list.length ? `<div class="card" style="overflow:auto"><table class="table">
      <thead><tr><th></th><th>Character</th><th>Practiced</th><th>Correct</th><th>Mistakes</th><th>Accuracy</th><th>Avg time</th><th>Last practiced</th><th>Queue</th></tr></thead>
      <tbody>${list.map(c => {
        const acc = c.accuracy ?? 0;
        const cls = acc >= 80 ? 'acc-hi' : acc >= 50 ? 'acc-mid' : 'acc-lo';
        const avg = c.practiced ? fmtDur(c.totalTimeMs / c.practiced) : '—';
        return `<tr>
          <td><button class="fav-btn btn ghost small" data-char="${esc(c.char)}" style="color:${c.favorite ? 'var(--gold)' : '#CDC9BC'};font-size:15px" aria-label="Favorite ${esc(c.char)}">★</button></td>
          <td class="h">${esc(c.char)}</td>
          <td>${c.practiced}×</td><td>${c.correct}</td><td>${c.mistakes}</td>
          <td><span class="acc-pill ${cls}">${acc}%</span></td>
          <td>${avg}</td><td>${fmtDate(c.lastPracticed)}</td>
          <td>${wrongSet.includes(c.char) ? '<span class="chip seal">review</span>' : '<span class="chip jade">clear</span>'}</td>
        </tr>`;
      }).join('')}</tbody></table></div>`
    : `<div class="empty"><div class="tzg">统</div><h3 style="margin-bottom:6px">No statistics yet</h3>
       <p style="margin:0 0 14px">Every stroke you write is tracked here — times practiced, accuracy, mistakes, timing.</p>
       <a class="btn primary" href="#/practice">✎ Start practicing</a></div>`}`;

  $('#s-search', view).oninput = e => { state.search = e.target.value; renderStats(view); };
  $('#s-sort', view).value = state.sort;
  $('#s-sort', view).onchange = e => { state.sort = e.target.value; renderStats(view); };
  view.querySelectorAll('.fav-btn').forEach(b => b.onclick = async () => {
    const c = stats.find(s => s.char === b.dataset.char);
    c.favorite = !c.favorite;
    await db.put('charStats', c);
    renderStats(view);
  });
}
