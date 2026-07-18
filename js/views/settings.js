/* views/settings.js — settings, backup / restore, storage info, PWA install. */
import { db, kv, storageEngine } from '../db.js';
import { $, esc, fmtDate, toast, confirmModal, modal } from '../util.js';
import { downloadBackup, createBackup, restoreBackup } from '../importexport.js';

let deferredInstall = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; });

export async function renderSettings(view) {
  const lastBackup = await kv.get('lastBackupAt');
  const [quizzes, stats, history] = await Promise.all([db.all('quizzes'), db.all('charStats'), db.all('history')]);
  let usage = null;
  try { usage = await navigator.storage?.estimate?.(); } catch { /* unsupported */ }

  view.innerHTML = `
    <div class="page-head"><div><h1>Settings</h1>
      <div class="page-sub">Everything lives on this device — no account, no server, no tracking.</div></div></div>

    <div class="two-col" style="align-items:start">
      <div style="display:flex;flex-direction:column;gap:16px">
        <div class="card panel">
          <h3>Backup</h3>
          <p class="muted" style="margin:0 0 12px;font-size:13.5px">
            A backup contains all quizzes, collections, settings, statistics, and history in one JSON file —
            import it on any device or browser to move your data.
            ${lastBackup ? `Last backup: <b>${fmtDate(lastBackup)}</b>.` : '<b>No backup yet.</b>'}</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn primary" id="b-download">⇩ Create & download backup</button>
            <button class="btn" id="b-preview">Preview contents</button>
            <button class="btn" id="b-restore">⇪ Restore backup…</button>
          </div>
          <input type="file" id="b-file" accept=".json" hidden>
        </div>

        <div class="card panel">
          <h3>Install as an app</h3>
          <p class="muted" style="margin:0 0 12px;font-size:13.5px">
            Hanzi Studio is a PWA: add it to your home screen or desktop and it opens instantly and works
            completely offline. Characters you practice are cached for offline use automatically.</p>
          <button class="btn" id="pwa-install">📲 Add to home screen / Install</button>
        </div>

        <div class="card panel">
          <h3>Danger zone</h3>
          <p class="muted" style="margin:0 0 12px;font-size:13.5px">These cannot be undone (except by restoring a backup).</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn danger" id="d-stats">Reset statistics</button>
            <button class="btn danger" id="d-all">Erase everything…</button>
          </div>
        </div>
      </div>

      <div class="card panel">
        <h3>Storage</h3>
        <table class="table">
          <tr><td>Engine</td><td><b>${esc(storageEngine())}</b></td></tr>
          <tr><td>Quizzes</td><td>${quizzes.length}</td></tr>
          <tr><td>Characters tracked</td><td>${stats.length}</td></tr>
          <tr><td>History entries</td><td>${history.length}</td></tr>
          ${usage?.usage != null ? `<tr><td>Space used</td><td>${(usage.usage / 1024 / 1024).toFixed(1)} MB</td></tr>` : ''}
        </table>
        <p class="muted" style="font-size:12.5px;margin:12px 0 0">
          Data survives refresh, browser restart, and reboot. Only clearing site data in the browser
          removes it — keep a backup for safety.</p>
      </div>
    </div>`;

  $('#b-download', view).onclick = downloadBackup;
  $('#b-preview', view).onclick = async () => {
    const b = await createBackup();
    modal({
      title: 'Backup contents',
      body: `<ul style="margin:0;padding-left:18px">
        <li>${b.quizzes.length} quizzes</li><li>${b.collections.length} collections</li>
        <li>${b.charStats.length} character statistics</li><li>${b.history.length} history entries</li>
        <li>${b.trash.length} trash items</li><li>${b.kv.length} settings entries</li></ul>`,
      actions: [{ label: 'Download', kind: 'primary', onClick: downloadBackup }, { label: 'Close', kind: 'ghost' }],
    });
  };
  $('#b-restore', view).onclick = () => $('#b-file', view).click();
  $('#b-file', view).onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const replace = await confirmModal({
        title: 'Restore backup', danger: false, confirmLabel: 'Replace my data',
        body: `Found ${data.quizzes?.length ?? 0} quizzes from ${esc(data.exportedAt?.slice(0, 10) || 'unknown date')}. This replaces everything currently on this device.`,
      });
      if (!replace) return;
      await restoreBackup(data);
      renderSettings(view);
    } catch (err) {
      toast(err.message || 'That file is not a valid backup', { kind: 'seal' });
    }
  };
  $('#pwa-install', view).onclick = async () => {
    if (deferredInstall) { deferredInstall.prompt(); deferredInstall = null; }
    else modal({
      title: 'Install Hanzi Studio',
      body: `If no install prompt appears: in Chrome/Edge use the install icon in the address bar; on iOS Safari use <b>Share → Add to Home Screen</b>; on Android Chrome use <b>⋮ → Add to Home screen</b>.`,
      actions: [{ label: 'Got it', kind: 'primary' }],
    });
  };
  $('#d-stats', view).onclick = async () => {
    if (!await confirmModal({ title: 'Reset all statistics?', body: 'Character stats, history, streak, and the mistake queue are cleared. Quizzes are kept.' })) return;
    await db.clear('charStats'); await db.clear('history');
    await kv.del('wrongSet'); await kv.del('streak');
    toast('Statistics reset'); renderSettings(view);
  };
  $('#d-all', view).onclick = async () => {
    if (!await confirmModal({ title: 'Erase everything?', body: 'All quizzes, collections, stats, history, and settings on this device are permanently removed.' , confirmLabel: 'Erase all data'})) return;
    for (const s of ['quizzes', 'collections', 'charStats', 'history', 'trash', 'kv']) await db.clear(s);
    toast('All data erased');
    location.hash = '#/dashboard';
  };
}
