# Hanzi Studio — Architecture

Static, offline-first Chinese character learning platform. No backend. Deploys to GitHub Pages.

## Stack
- Vanilla ES modules (no build step)
- HanziWriter 3.7.3 vendored in `/vendor` (stroke data runtime-cached from jsDelivr)
- IndexedDB primary storage, LocalStorage fallback (`js/db.js` exposes one async API)
- Service worker: precached app shell + runtime cache for stroke data ⇒ full offline PWA

## Data model (IndexedDB `hanzi-studio` v1)
- `quizzes {id, title, description, chars[], tags[], color, collectionId, favorite, archived, createdAt, updatedAt}`
- `collections {id, name, color, favorite, createdAt}`
- `charStats {char, practiced, correct, mistakes, accuracy, lastPracticed, totalTimeMs, favorite}`
- `history {id, ts, quizId, quizTitle, mode, chars, correct, mistakes, durationMs, accuracy}`
- `trash {id, type, payload, deletedAt}`
- `kv {key, value}` → settings, activeSession, wrongSet, streak, scoreboard

## Modules
- `js/app.js` — hash router, boot, session recovery prompt
- `js/engine.js` — practice engine for all modes: write, stroke, timed, exam, mistakes, random
- `js/views/*` — dashboard, library, editor, collections, practice, teacher, stats, history, settings, trash
- `js/importexport.js` — TXT / CSV / JSON import & export, full backup / restore
- `js/charts.js` — dependency-free canvas bar/line charts
- `js/util.js` — toasts, modals, confirm+undo, ids, dates, seed data

## Guarantees
- Every mutation writes immediately (auto-save, no Save button)
- Deletes go to Trash with Undo toast; Trash supports restore/purge
- Unexpected close ⇒ "Resume previous session?" on next launch
- Works after refresh, restart, reboot, offline
