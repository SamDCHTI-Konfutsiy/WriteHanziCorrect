/* app.js — boot, hash router, session recovery, PWA registration. */
import { initDB, kv, requestPersistence } from './db.js';
import { $, $$, modal, seedIfEmpty, readStreak, esc } from './util.js';
import { renderDashboard } from './views/dashboard.js';
import { renderLibrary } from './views/library.js';
import { renderEditor } from './views/editor.js';
import { renderCollections } from './views/collections.js';
import { renderPractice, resumeSession } from './views/practice.js';
import { renderTeacher } from './views/teacher.js';
import { renderStats } from './views/stats.js';
import { renderHistory } from './views/history.js';
import { renderSettings } from './views/settings.js';
import { renderTrash } from './views/trash.js';

const routes = [
  { re: /^\/dashboard$/, view: renderDashboard, name: 'dashboard', title: 'Dashboard' },
  { re: /^\/library$/, view: renderLibrary, name: 'library', title: 'Quiz Library' },
  { re: /^\/collections$/, view: renderCollections, name: 'collections', title: 'Collections' },
  { re: /^\/quiz\/([^/]+)\/edit$/, view: renderEditor, name: 'library', title: 'Edit Quiz' },
  { re: /^\/practice(?:\/([^/]+))?$/, view: renderPractice, name: 'practice', title: 'Practice' },
  { re: /^\/teacher\/([^/]+)$/, view: renderTeacher, name: 'practice', title: 'Teacher Mode' },
  { re: /^\/stats$/, view: renderStats, name: 'stats', title: 'Characters' },
  { re: /^\/history$/, view: renderHistory, name: 'history', title: 'Study History' },
  { re: /^\/settings$/, view: renderSettings, name: 'settings', title: 'Settings' },
  { re: /^\/trash$/, view: renderTrash, name: 'trash', title: 'Trash' },
];

export async function refreshStreakPill() {
  $('#streakDays').textContent = await readStreak();
}

let currentCleanup = null;
async function route() {
  const path = location.hash.replace(/^#/, '') || '/dashboard';
  const r = routes.find(r => r.re.test(path)) || routes[0];
  const args = path.match(r.re)?.slice(1) || [];
  $$('#nav a').forEach(a => a.classList.toggle('active', a.dataset.route === r.name));
  $('#topbarTitle').textContent = r.title;
  document.title = `${r.title} — Hanzi Studio`;
  $('#sidebar').classList.remove('open');
  $('#scrim').classList.remove('show');
  if (typeof currentCleanup === 'function') { try { currentCleanup(); } catch {} currentCleanup = null; }
  const view = $('#view');
  view.onclick = null;
  view.innerHTML = '';
  view.scrollTop = 0;
  currentCleanup = await r.view(view, ...args);
  refreshStreakPill();
  view.focus({ preventScroll: true });
}

function wireChrome() {
  $('#menuBtn').onclick = () => { $('#sidebar').classList.add('open'); $('#scrim').classList.add('show'); };
  $('#scrim').onclick = () => { $('#sidebar').classList.remove('open'); $('#scrim').classList.remove('show'); };
  const net = () => {
    const p = $('#netPill');
    p.textContent = navigator.onLine ? '● online' : '● offline — everything still works';
    p.classList.toggle('off', !navigator.onLine);
  };
  addEventListener('online', net); addEventListener('offline', net); net();
  addEventListener('hashchange', route);
}

async function offerSessionRecovery() {
  const sess = await kv.get('activeSession');
  if (!sess || !Array.isArray(sess.chars) || sess.i >= sess.chars.length) return;
  const mins = Math.max(1, Math.round((Date.now() - (sess.savedAt || Date.now())) / 60000));
  modal({
    title: 'Resume previous session?',
    body: `You were practicing <b>${esc(sess.quizTitle)}</b> — character ${sess.i + 1} of ${sess.chars.length}, about ${mins} min ago.`,
    actions: [
      { label: 'Start new', kind: 'ghost', onClick: async () => { await kv.del('activeSession'); } },
      { label: 'Continue', kind: 'primary', onClick: () => { resumeSession(sess); } },
    ],
  });
}

async function boot() {
  await initDB();
  await requestPersistence();
  await seedIfEmpty();
  wireChrome();
  await route();
  await offerSessionRecovery();
  if ('serviceWorker' in navigator) {
    try { await navigator.serviceWorker.register('sw.js'); } catch { /* e.g. localhost file:// */ }
  }
}
boot();
