# 写 Hanzi Studio

A production-grade, offline-first Chinese character learning platform. Pure static files — no server, no backend, no build step. Runs entirely in the browser on IndexedDB (LocalStorage fallback).

## Features
- **Quiz Builder** — unlimited quiz sets with title, description, character list, tags, color labels, collections; instant auto-save on every keystroke
- **Quiz Library** — create, edit, duplicate, rename, delete (to Trash with Undo), archive/restore, search, sort, filter, favorites, multi-select export
- **7 practice modes** — writing quiz, stroke-order practice (with play/pause/replay + slow/normal/fast), timed challenge, exam mode, mistake review, random practice, and fullscreen **Teacher/Smart-board mode** with reveal-answer, stroke animation, and a persistent classroom scoreboard
- **Analytics** — per-character stats (times practiced, correct, mistakes, accuracy, last practiced, average time), streaks, study time, weekly/monthly activity charts, hardest/most-practiced rankings, full study history
- **Wrong-character queue** — every miss is auto-collected for targeted review
- **Import / Export** — TXT (`你好/谢谢/老师/学生`), CSV, JSON; single, selected, or all quizzes; full backup & restore of everything
- **Reliability** — confirmation dialogs, Undo toasts, Recycle Bin, unexpected-close session recovery ("Resume previous session?")
- **PWA** — installable, works completely offline; stroke data is cached the first time each character is seen

## Deploy to GitHub Pages
1. Create a repository and push these files to its root (or `/docs`).
2. Repo **Settings → Pages → Source: Deploy from a branch**, pick the branch/folder.
3. Open `https://<user>.github.io/<repo>/` — done. All paths are relative, so subdirectory hosting works out of the box.

To test locally: `python3 -m http.server` in this folder, then open http://localhost:8000 (service workers need http(s), not `file://`).

## Stack
Vanilla ES modules · [HanziWriter](https://hanziwriter.org) 3.7.3 (vendored) · IndexedDB · Service Worker.
Stroke data: `hanzi-writer-data` via jsDelivr, runtime-cached for offline use.

See `ARCHITECTURE.md` for the data model and module map.
