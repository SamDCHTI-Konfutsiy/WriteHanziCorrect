/* views/dashboard.js — learning analytics dashboard. */
import { db, kv } from '../db.js';
import { esc, fmtDur, dayKey, readStreak } from '../util.js';
import { barChart, donut } from '../charts.js';

export async function renderDashboard(view) {
  const [history, charStats, quizzes, streak, wrongSet] = await Promise.all([
    db.all('history'), db.all('charStats'), db.all('quizzes'), readStreak(), kv.get('wrongSet', []),
  ]);

  const totalTime = history.reduce((a, h) => a + h.durationMs, 0);
  const totalPracticed = charStats.reduce((a, c) => a + c.practiced, 0);
  const avgAcc = charStats.length
    ? charStats.reduce((a, c) => a + (c.accuracy ?? 0), 0) / charStats.length / 100 : 0;

  // weekly (last 7 days) and monthly (last 6 months) activity
  const byDay = {};
  const byMonth = {};
  for (const s of history) {
    byDay[dayKey(s.ts)] = (byDay[dayKey(s.ts)] || 0) + 1;
    const d = new Date(s.ts), mk = `${d.getFullYear()}-${d.getMonth()}`;
    byMonth[mk] = (byMonth[mk] || 0) + 1;
  }
  const week = [...Array(7)].map((_, i) => {
    const d = new Date(Date.now() - (6 - i) * 86400000);
    return { label: d.toLocaleDateString(undefined, { weekday: 'short' }), value: byDay[dayKey(d)] || 0 };
  });
  const months = [...Array(6)].map((_, i) => {
    const d = new Date(); d.setMonth(d.getMonth() - (5 - i));
    return { label: d.toLocaleDateString(undefined, { month: 'short' }), value: byMonth[`${d.getFullYear()}-${d.getMonth()}`] || 0 };
  });

  const hardest = charStats.filter(c => c.practiced >= 1).sort((a, b) => (a.accuracy ?? 0) - (b.accuracy ?? 0) || b.mistakes - a.mistakes).slice(0, 6);
  const most = [...charStats].sort((a, b) => b.practiced - a.practiced).slice(0, 6);
  const maxP = Math.max(1, ...most.map(c => c.practiced));

  const rank = (list, valueOf, noteOf) => list.length
    ? list.map(c => `<a href="#/stats"><span class="h">${esc(c.char)}</span>
        <span class="bar"><i style="width:${valueOf(c)}%"></i></span>
        <span class="n">${noteOf(c)}</span></a>`).join('')
    : '<p class="muted" style="margin:6px 2px">Practice a quiz and this fills in.</p>';

  view.innerHTML = `
    <div class="page-head">
      <div><h1>Dashboard</h1><div class="page-sub">Your practice at a glance — stored on this device, works offline.</div></div>
      <div class="head-actions"><a class="btn primary" href="#/practice">✎ Start practicing</a></div>
    </div>

    <div class="stat-row">
      <div class="card stat-card"><div class="v">🔥 ${streak}</div><div class="k">Day streak</div></div>
      <div class="card stat-card"><div class="v">${charStats.length}</div><div class="k">Characters learned</div></div>
      <div class="card stat-card"><div class="v">${totalPracticed}</div><div class="k">Total repetitions</div></div>
      <div class="card stat-card"><div class="v">${history.length}</div><div class="k">Quizzes completed</div></div>
      <div class="card stat-card"><div class="v">${fmtDur(totalTime)}</div><div class="k">Study time</div></div>
      <div class="card stat-card"><div class="v">${quizzes.filter(q => !q.archived).length}</div><div class="k">Active quizzes</div></div>
    </div>

    <div class="two-col" style="margin-bottom:16px">
      <div class="card panel"><h3>Weekly activity <span class="muted" style="font-weight:400">· sessions per day</span></h3>
        <canvas id="chartWeek" style="width:100%;height:170px"></canvas></div>
      <div class="card panel" style="display:grid;place-items:center"><h3 style="justify-self:start">Average accuracy</h3>
        <canvas id="chartAcc" style="width:150px;height:150px"></canvas></div>
    </div>

    <div class="two-col" style="margin-bottom:16px">
      <div class="card panel"><h3>Monthly activity <span class="muted" style="font-weight:400">· sessions per month</span></h3>
        <canvas id="chartMonth" style="width:100%;height:170px"></canvas></div>
      <div class="card panel"><h3>Mistake review</h3>
        ${wrongSet.length
          ? `<p class="muted" style="margin:0 0 12px">${wrongSet.length} character${wrongSet.length > 1 ? 's' : ''} waiting for review:</p>
             <div style="font-family:var(--font-hanzi);font-size:24px;letter-spacing:8px;margin-bottom:14px">${esc(wrongSet.slice(0, 12).join(''))}${wrongSet.length > 12 ? '…' : ''}</div>
             <a class="btn danger" href="#/practice/mistakes">↻ Review mistakes now</a>`
          : '<p class="muted" style="margin:0">Nothing to review — every recent character was written correctly. 好极了!</p>'}
      </div>
    </div>

    <div class="two-col">
      <div class="card panel"><h3>Most difficult characters</h3>
        <div class="char-rank">${rank(hardest, c => 100 - (c.accuracy ?? 0), c => `${c.accuracy ?? 0}% · ${c.mistakes} miss`)}</div></div>
      <div class="card panel"><h3>Most practiced</h3>
        <div class="char-rank">${rank(most, c => (c.practiced / maxP) * 100, c => `${c.practiced}× · ${c.accuracy ?? 0}%`)}</div></div>
    </div>`;

  barChart(view.querySelector('#chartWeek'), week, { color: '#B7392E' });
  barChart(view.querySelector('#chartMonth'), months, { color: '#2F7A63' });
  donut(view.querySelector('#chartAcc'), avgAcc, { label: 'all characters' });
}
