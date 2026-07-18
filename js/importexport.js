/* importexport.js — TXT / CSV / JSON export & import, full backup / restore. */
import { db, kv } from './db.js';
import { normalizeQuiz, parseChars, uid, now, toast, dayKey } from './util.js';

/* ---------------- download helper ---------------- */
export function download(filename, text, mime = 'application/octet-stream') {
  const blob = new Blob([text], { type: mime + ';charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
const safeName = s => s.replace(/[^\w\u4e00-\u9fff-]+/g, '_').slice(0, 60) || 'quiz';

/* ---------------- exporters ---------------- */
export function quizToJSON(quizzes) {
  return JSON.stringify({ app: 'hanzi-studio', kind: 'quizzes', version: 1, exportedAt: new Date().toISOString(), quizzes }, null, 2);
}
export function quizToTXT(quiz) {
  return `# ${quiz.title}\n# ${quiz.description || ''}\n${quiz.chars.join('/')}\n`;
}
const csvCell = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
export function quizToCSV(quizzes) {
  const head = 'title,description,characters,tags,color';
  const rows = quizzes.map(q => [q.title, q.description, q.chars.join(''), q.tags.join(';'), q.color].map(csvCell).join(','));
  return [head, ...rows].join('\n');
}

export function exportQuizzes(quizzes, format) {
  const stamp = dayKey();
  if (format === 'json') download(`hanzi-quizzes-${stamp}.json`, quizToJSON(quizzes), 'application/json');
  else if (format === 'csv') download(`hanzi-quizzes-${stamp}.csv`, quizToCSV(quizzes), 'text/csv');
  else if (quizzes.length === 1) download(`${safeName(quizzes[0].title)}.txt`, quizToTXT(quizzes[0]), 'text/plain');
  else download(`hanzi-quizzes-${stamp}.txt`, quizzes.map(quizToTXT).join('\n'), 'text/plain');
  toast(`Exported ${quizzes.length} ${quizzes.length === 1 ? 'quiz' : 'quizzes'} as ${format.toUpperCase()}`, { kind: 'jade' });
}

/* ---------------- importers ---------------- */
function parseCSV(text) {
  // minimal robust CSV parser (handles quoted cells + escaped quotes)
  const rows = []; let row = [], cell = '', inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else inQ = false; }
      else cell += c;
    } else if (c === '"') inQ = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim() !== ''));
}

/* Returns an array of normalized quizzes from a file's text. */
export function quizzesFromText(text, filename = 'import') {
  const ext = (filename.split('.').pop() || '').toLowerCase();
  // JSON — our own format, a bare array, or a single quiz object
  if (ext === 'json' || text.trim().startsWith('{') || text.trim().startsWith('[')) {
    try {
      const data = JSON.parse(text);
      const list = Array.isArray(data) ? data : (data.quizzes || (data.chars || data.title ? [data] : []));
      const out = list.map(q => normalizeQuiz({ ...q, id: uid('q'), createdAt: now(), updatedAt: now() })).filter(q => q.chars.length);
      if (out.length) return out;
    } catch { /* fall through to text handling */ }
  }
  if (ext === 'csv') {
    const rows = parseCSV(text);
    const hasHeader = /title/i.test(rows[0]?.[0] || '');
    const body = hasHeader ? rows.slice(1) : rows;
    return body.map(r => normalizeQuiz({
      title: r[0], description: r[1] || '', chars: parseChars(r[2] || r.join('')),
      tags: (r[3] || '').split(/[;|]/).map(s => s.trim()).filter(Boolean), color: r[4],
    })).filter(q => q.chars.length);
  }
  // TXT — "你好/谢谢/老师/学生", one quiz per file; # lines are title/description
  const lines = text.split(/\n/).map(l => l.trim());
  const meta = lines.filter(l => l.startsWith('#')).map(l => l.replace(/^#\s?/, ''));
  const chars = parseChars(lines.filter(l => !l.startsWith('#')).join(''));
  if (!chars.length) return [];
  return [normalizeQuiz({
    title: meta[0] || filename.replace(/\.[^.]+$/, '') || 'Imported quiz',
    description: meta[1] || `Imported ${new Date().toLocaleDateString()}`,
    chars,
  })];
}

export async function importFiles(fileList) {
  let added = 0;
  for (const file of fileList) {
    const text = await file.text();
    const quizzes = quizzesFromText(text, file.name);
    for (const q of quizzes) { await db.put('quizzes', q); added++; }
  }
  if (added) toast(`Imported ${added} ${added === 1 ? 'quiz' : 'quizzes'}`, { kind: 'jade' });
  else toast('No Chinese characters found in that file', { kind: 'seal' });
  return added;
}

/* ---------------- full backup ---------------- */
export async function createBackup() {
  const [quizzes, collections, charStats, history, trash, kvRows] = await Promise.all(
    ['quizzes', 'collections', 'charStats', 'history', 'trash', 'kv'].map(s => db.all(s)));
  return {
    app: 'hanzi-studio', kind: 'backup', version: 1, exportedAt: new Date().toISOString(),
    quizzes, collections, charStats, history, trash,
    kv: kvRows.filter(r => r.key !== 'activeSession'),
  };
}
export async function downloadBackup() {
  const b = await createBackup();
  download(`hanzi-studio-backup-${dayKey()}.json`, JSON.stringify(b, null, 2), 'application/json');
  await kv.set('lastBackupAt', now());
  toast('Backup downloaded', { kind: 'jade' });
}
export async function restoreBackup(data, { merge = false } = {}) {
  if (data?.kind !== 'backup' || !Array.isArray(data.quizzes)) throw new Error('Not a Hanzi Studio backup file');
  const stores = ['quizzes', 'collections', 'charStats', 'history', 'trash', 'kv'];
  if (!merge) for (const s of stores) await db.clear(s);
  for (const s of stores) if (Array.isArray(data[s])) await db.bulkPut(s, data[s]);
  toast('Backup restored', { kind: 'jade' });
}
