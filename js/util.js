/* util.js — helpers, toasts, modals, undo, seed data */
import { db, kv, toTrash } from './db.js';

export const uid = (p = 'q') => `${p}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
export const now = () => Date.now();
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmtDate = ts => ts ? new Date(ts).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '—';
export const fmtTime = ts => ts ? new Date(ts).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : '';
export const fmtDur = ms => {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60), h = Math.floor(m / 60);
  return h ? `${h}h ${m % 60}m` : `${m}m ${s % 60}s`;
};
export const dayKey = (ts = Date.now()) => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/* Extract unique CJK characters from any pasted text: 你好/谢谢, commas, spaces, lines… */
export function parseChars(text) {
  const out = [], seen = new Set();
  for (const ch of String(text || '')) {
    if (/\p{Script=Han}/u.test(ch) && !seen.has(ch)) { seen.add(ch); out.push(ch); }
  }
  return out;
}

export const QUIZ_COLORS = ['#B7392E', '#2F7A63', '#B98A1C', '#3D5A80', '#7A4E8C', '#C1652F', '#4E6E3A', '#8C4A5E'];

export function normalizeQuiz(q = {}) {
  return {
    id: q.id || uid('q'),
    title: q.title || 'Untitled quiz',
    description: q.description || '',
    chars: Array.isArray(q.chars) ? q.chars.filter(c => /\p{Script=Han}/u.test(c)) : parseChars(q.chars),
    tags: Array.isArray(q.tags) ? q.tags.map(String) : [],
    color: q.color || QUIZ_COLORS[0],
    collectionId: q.collectionId || null,
    favorite: !!q.favorite,
    archived: !!q.archived,
    createdAt: q.createdAt || now(),
    updatedAt: q.updatedAt || now(),
  };
}

/* ---------------- DOM ---------------- */
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export function h(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }

/* ---------------- toasts ---------------- */
export function toast(msg, { kind = '', actionLabel, onAction, ms = 3200 } = {}) {
  const box = $('#toasts');
  const el = h(`<div class="toast ${kind}"><span>${esc(msg)}</span></div>`);
  let timer;
  if (actionLabel) {
    const b = h(`<button class="btn small">${esc(actionLabel)}</button>`);
    b.onclick = () => { clearTimeout(timer); el.remove(); onAction?.(); };
    el.appendChild(b);
    ms = 6000;
  }
  box.appendChild(el);
  timer = setTimeout(() => el.remove(), ms);
}

/* ---------------- modal ---------------- */
export function modal({ title, body = '', actions = [], onClose, wide = false }) {
  const root = $('#modal-root');
  const back = h(`<div class="modal-back"><div class="modal" style="${wide ? 'width:min(640px,100%)' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <h2>${esc(title)}</h2><div class="m-body"></div><div class="m-acts"></div></div></div>`);
  const bodyEl = $('.m-body', back);
  if (typeof body === 'string') bodyEl.innerHTML = body; else bodyEl.appendChild(body);
  const close = () => { back.remove(); onClose?.(); };
  back.addEventListener('click', e => { if (e.target === back) close(); });
  document.addEventListener('keydown', function esc_(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', esc_); } });
  const acts = $('.m-acts', back);
  for (const a of actions) {
    const b = h(`<button class="btn ${a.kind || ''}">${esc(a.label)}</button>`);
    b.onclick = async () => { const keep = await a.onClick?.(back); if (!keep) close(); };
    acts.appendChild(b);
  }
  root.appendChild(back);
  $('.btn.primary', back)?.focus();
  return { close, el: back };
}

export function confirmModal({ title, body, confirmLabel = 'Delete', danger = true }) {
  return new Promise(resolve => {
    modal({
      title, body,
      onClose: () => resolve(false),
      actions: [
        { label: 'Cancel', kind: 'ghost', onClick: () => resolve(false) },
        { label: confirmLabel, kind: danger ? 'danger' : 'primary', onClick: () => resolve(true) },
      ],
    });
  });
}

/* Delete with confirmation + recycle bin + undo toast. */
export async function safeDeleteQuiz(quiz, refresh) {
  const ok = await confirmModal({
    title: `Delete “${quiz.title}”?`,
    body: `It moves to Trash, where you can restore it any time.`,
  });
  if (!ok) return false;
  const tr = await toTrash('quiz', quiz);
  await db.del('quizzes', quiz.id);
  refresh?.();
  toast(`Deleted “${quiz.title}”`, {
    actionLabel: 'Undo',
    onAction: async () => { await db.put('quizzes', quiz); await db.del('trash', tr.id); refresh?.(); toast('Restored', { kind: 'jade' }); },
  });
  return true;
}

/* ---------------- streak ---------------- */
export async function touchStreak() {
  const s = await kv.get('streak', { days: 0, last: null });
  const today = dayKey();
  if (s.last === today) return s;
  const yest = dayKey(Date.now() - 86400000);
  s.days = s.last === yest ? s.days + 1 : 1;
  s.last = today;
  await kv.set('streak', s);
  return s;
}
export async function readStreak() {
  const s = await kv.get('streak', { days: 0, last: null });
  const today = dayKey(), yest = dayKey(Date.now() - 86400000);
  return (s.last === today || s.last === yest) ? s.days : 0;
}

/* ---------------- first-run seed ---------------- */
export async function seedIfEmpty() {
  const seeded = await kv.get('seeded');
  if (seeded) return;
  const quizzes = (await db.all('quizzes'));
  if (quizzes.length === 0) {
    const colId = uid('c');
    await db.put('collections', { id: colId, name: 'HSK 1', color: '#2F7A63', favorite: true, createdAt: now() });
    await db.bulkPut('quizzes', [
      normalizeQuiz({ title: 'HSK1 · Lesson 1', description: 'Greetings and first words', chars: '你好我是老师学生吗', tags: ['HSK1', 'starter'], color: '#B7392E', collectionId: colId }),
      normalizeQuiz({ title: 'HSK1 · Numbers', description: '一 through 十', chars: '一二三四五六七八九十', tags: ['HSK1', 'numbers'], color: '#2F7A63', collectionId: colId }),
      normalizeQuiz({ title: 'Food vocabulary', description: 'Order like a local', chars: '茶饭菜水鱼肉米面', tags: ['HSK2', 'food'], color: '#B98A1C' }),
    ]);
  }
  await kv.set('seeded', true);
}
