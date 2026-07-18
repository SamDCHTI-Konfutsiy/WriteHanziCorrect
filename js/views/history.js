/* views/history.js — study history log. */
import { db } from '../db.js';
import { $, esc, fmtDate, fmtTime, fmtDur, toast, confirmModal } from '../util.js';
import { MODES } from '../engine.js';

const state = { mode: '' };

export async function renderHistory(view) {
  let history = (await db.all('history')).sort((a, b) => b.ts - a.ts);
  if (state.mode) history = history.filter(h => h.mode === state.mode);

  view.innerHTML = `
    <div class="page-head">
      <div><h1>Study history</h1><div class="page-sub">${history.length} sessions recorded on this device.</div></div>
      <div class="head-actions">
        <select class="input" id="h-mode" style="width:auto">
          <option value="">All modes</option>
          ${Object.entries(MODES).filter(([k]) => k !== 'teacher').map(([k, m]) =>
            `<option value="${k}" ${state.mode === k ? 'selected' : ''}>${m.icon} ${m.name}</option>`).join('')}
        </select>
        ${history.length ? '<button class="btn ghost" id="h-clear">Clear history…</button>' : ''}
      </div>
    </div>
    ${history.length ? `<div class="card" style="overflow:auto"><table class="table">
      <thead><tr><th>When</th><th>Quiz</th><th>Mode</th><th>Characters</th><th>Correct</th><th>Missed</th><th>Accuracy</th><th>Duration</th></tr></thead>
      <tbody>${history.map(s => {
        const m = MODES[s.mode] || { icon: '✎', name: s.mode };
        const cls = s.accuracy >= 80 ? 'acc-hi' : s.accuracy >= 50 ? 'acc-mid' : 'acc-lo';
        return `<tr>
          <td>${fmtDate(s.ts)} <span class="muted">${fmtTime(s.ts)}</span></td>
          <td><b>${esc(s.quizTitle)}</b></td>
          <td>${m.icon} ${esc(m.name)}</td>
          <td>${s.chars}</td><td>${s.correct}</td><td>${s.mistakes}</td>
          <td><span class="acc-pill ${cls}">${s.accuracy}%</span></td>
          <td>${fmtDur(s.durationMs)}</td></tr>`;
      }).join('')}</tbody></table></div>`
    : `<div class="empty"><div class="tzg">史</div><h3 style="margin-bottom:6px">No sessions yet</h3>
       <p style="margin:0 0 14px">Finish any practice session and it lands here with accuracy and timing.</p>
       <a class="btn primary" href="#/practice">✎ Practice now</a></div>`}`;

  $('#h-mode', view).onchange = e => { state.mode = e.target.value; renderHistory(view); };
  $('#h-clear', view)?.addEventListener('click', async () => {
    const ok = await confirmModal({ title: 'Clear all history?', body: 'Session records are removed. Character statistics are kept.', confirmLabel: 'Clear history' });
    if (!ok) return;
    await db.clear('history');
    toast('History cleared');
    renderHistory(view);
  });
}
