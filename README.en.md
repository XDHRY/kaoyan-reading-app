# Postgraduate Reading Assistant (纸上功夫 / Paper Kung Fu)

> An ink-wash styled app for the Chinese postgraduate entrance exam (考研) **English I traditional reading**: **68 real passages / 340 questions from 2010–2026**, fully usable offline on phone or desktop. **Official-answer-first grading**, the **SOP six-step study method**, a **five-stage AI analysis pipeline**, mistake loop, vocabulary book and essay workshop.

<div align="center">

[![CI](https://github.com/XDHRY/kaoyan-reading-app/actions/workflows/ci.yml/badge.svg)](https://github.com/XDHRY/kaoyan-reading-app/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/github/license/XDHRY/kaoyan-reading-app)](LICENSE)
[![Release](https://img.shields.io/github/v/release/XDHRY/kaoyan-reading-app)](https://github.com/XDHRY/kaoyan-reading-app/releases)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

### 📱 [Download the latest release →](https://github.com/XDHRY/kaoyan-reading-app/releases/latest)

| Platform | Download | Size | Notes |
|---|---|---|---|
| 📱 Android | [kaoyan-5.12.6-android.apk](https://github.com/XDHRY/kaoyan-reading-app/releases/download/v5.12.6/kaoyan-5.12.6-android.apk) | ~5 MB | Install and go; bundled corpus and offline DB; **no server, no network** |
| 💻 Windows portable | [kaoyan-5.12.5-win.exe](https://github.com/XDHRY/kaoyan-reading-app/releases/download/v5.12.5/kaoyan-5.12.5-win.exe) | ~119 MB | No registry writes; requires local MySQL 8 (or set `KYSOP_MYSQL_BIN`) |
| 💻 Windows installer | [kaoyan-5.12.5-setup.exe](https://github.com/XDHRY/kaoyan-reading-app/releases/download/v5.12.5/kaoyan-5.12.5-setup.exe) | ~119 MB | Shortcuts and uninstaller; Windows build remains v5.12.5 |
| 🧪 Android (v5.13.0 pre-release) | [kaoyan-5.13.0-debug.apk](https://github.com/XDHRY/kaoyan-reading-app/releases/download/v5.13.0/kaoyan-5.13.0-debug.apk) | ~15 MB | CI **debug, unsigned** build with the unified line and CLI; testing only, use v5.12.6 for daily use |

> ℹ️ **v5.12.6 remains the recommended stable build.** v5.13.0 is a pre-release with an unsigned debug APK only; it will become Latest once signed builds are available.
>
> ⚠️ **v5.12.6 uses a new Android signing key and cannot be installed over v5.12.5.** Export your data first, uninstall the old build, install the new APK, then import the backup.
>
> No iPhone/iPad client yet; iOS users can self-host the web build. The latest file is always on [Releases / latest](https://github.com/XDHRY/kaoyan-reading-app/releases/latest).

</div>

## What you get

| Capability | Value | Best for |
|---|---|---|
| **Offline corpus** | 2010–2026 English I, 68 passages / 340 questions; the APK bundles a SQLite database | Commuting, library, unstable networks |
| **Official-answer-first grading** | Official answers are the single grading authority; AI answers are used only when an official answer is missing and are clearly labelled | Anyone who needs verifiable scores |
| **SOP six-step + five-stage AI pipeline** | Study method: mark paragraphs → read questions → locate → set scope → compare options → fallback. AI analysis runs as five stages (structure → question → locate → solve → cross-check) with pause/resume/retry | Learners who want a repeatable method |
| **In-place sentence breakdown** | Tap a sentence to expand its skeleton and meaning clusters without leaving the passage | Readers who lose the thread on long sentences |
| **Mistake loop** | Wrong answers are collected automatically; six mistake categories + AI diagnosis + redo + mark-as-mastered | People who repeat the same mistake type |
| **Essay workshop** | Guided relay / one-shot modes, paragraph-by-paragraph revision, personal material library | Writers who want iterative feedback |
| **Vocabulary book + mind maps** | Tap-to-save words, definitions, familiarity levels, word images, optional passage/vocabulary maps | Building vocabulary while reading |
| **AI passages + CLI** | Generate mock passages by topic/difficulty; the `kaoyan` CLI supports offline batch grading, pipelines and JSON output | Extra practice; automation and regression work |

> AI features need an OpenAI/Anthropic-compatible channel. Without one, all local features (real exams, grading, mistakes, vocabulary, stats, guided practice) still work.

## Get started in 3 minutes

### Option 1: Android APK (recommended, zero dependencies)

1. Download [kaoyan-5.12.6-android.apk](https://github.com/XDHRY/kaoyan-reading-app/releases/download/v5.12.6/kaoyan-5.12.6-android.apk)
2. Allow installation from this source when prompted
3. Register with a nickname and password (local account, no phone number)
4. Open the exam library and start practising — offline

### Option 2: Windows EXE

1. Download the [portable](https://github.com/XDHRY/kaoyan-reading-app/releases/download/v5.12.5/kaoyan-5.12.5-win.exe) or [installer](https://github.com/XDHRY/kaoyan-reading-app/releases/download/v5.12.5/kaoyan-5.12.5-setup.exe) build
2. Install MySQL 8 locally, or point `KYSOP_MYSQL_BIN` to `mysqld.exe`
3. Double-click; a local browser page opens
4. Register, then configure AI under “Settings → API Nodes” if needed

### Option 3: Self-hosted web

```bash
# Prerequisites: Node.js ≥ 20, MySQL 8+ (started in UTC)
cp .env.example .env    # DATABASE_URL, APP_ID, APP_SECRET, ADMIN_PASSWORD
npm ci
npm run build           # frontend vite + backend esbuild → dist/boot.js
NODE_ENV=production node dist/boot.js
```

Open `http://localhost:3000`. First startup creates tables (idempotent migrations), seeds content and creates the admin account. See [docs/部署指南.md](docs/部署指南.md) (Chinese).

### Option 4: CLI on a cloud desktop

```bash
npm ci
npm run db:offline        # build public/offline.db from the content snapshot
npm run cli -- doctor     # 68 passages / 340 questions / 16 cards / 64 clauses
npm run cli -- passage list --year 2010
npm run cli -- practice batch --ids 1-68 --official --ephemeral
npm run cli -- stats --json
```

The CLI reuses the in-app tRPC caller and the SQLite offline DB, so grading and mistake writes match the app. `--json` is script-friendly; `--ephemeral` / `--readonly` isolate runs. Full reference: [docs/CLI 使用指南.md](docs/CLI%20使用指南.md) (Chinese).

## Feature map

| Home · ink-wash scroll | Exam library | Reading | Guided practice |
|---|---|---|---|
| ![home](docs/screenshots/02-home.png) | ![library](docs/screenshots/03-exam-library.png) | ![reading](docs/screenshots/05-reading.png) | ![practice](docs/screenshots/06-practice.png) |

| Five-stage pipeline | Mistake book | Essay workshop | Vocabulary book |
|---|---|---|---|
| ![pipeline](docs/screenshots/07-pipeline.png) | ![mistakes](docs/screenshots/08-wrong-questions.png) | ![essay](docs/screenshots/10-essay.png) | ![vocab](docs/screenshots/11-vocab.png) |

| Statistics | Learning archive | Per-question analysis | CLI |
|---|---|---|---|
| ![stats](docs/screenshots/12-stats.png) | ![history](docs/screenshots/16-history.png) | ![analysis](docs/screenshots/23-analysis.png) | ![cli](docs/screenshots/24-cli.png) |

> Screenshots are generated from the current `main` build with the offline DB via `npm run shots` / `npm run shots:cli`. They contain no real keys, usernames or private channel URLs. See [docs/SCREENSHOTS.md](docs/SCREENSHOTS.md).

## Status and timeline

| Item | Status |
|---|---|
| Current version | **v5.12.6** (released 2026-12-17; recommended stable; new Android signing key) |
| Latest pre-release | **v5.13.0** (released 2026-12-18; unified line + privacy hardening; unsigned debug APK only) |
| Main line | `main`, with the visual, offline/CLI and security lines merged |
| CI | Node 22 gates, Vitest, offline DB, CLI end-to-end, Chromium smoke, Android debug APK |
| Next | **v5.13.0 stable build** (signed APK, then promote to Latest) |
| Branching & releases | [docs/BRANCHES.md](docs/BRANCHES.md) |
| Changelog | [CHANGELOG.md](CHANGELOG.md) |
| Known limitations | [docs/STATUS.md](docs/STATUS.md) |

| When | Milestone |
|---|---|
| 2026-08-05 | v5.9: faster solving, better sentence breakdown, visual API settings |
| 2026-08-08 | v5.10 / v5.11: GitHub delivery, timezone/build fixes, SSRF hardening, 137 boundary checks |
| 2026-12-17 | v5.12.6: security hardening and Android signing change |
| 2026-12-18 | Unified line merged into `main`: visual redesign + offline APK + CLI + security |
| 2026-12-18 | v5.13.0 pre-release: 137-endpoint CLI, sanitized snapshot, rebuilt docs/screenshots (debug APK) |
| Planned | v5.13.0 stable: signed APK/Windows builds and post-release regression |

## Privacy and security

- **Offline first**: the APK keeps the corpus and personal records in a local SQLite DB; a self-hosted web deployment stores data only in your MySQL. No account cloud sync, telemetry or third-party analytics.
- **Keys stay server-side**: channel API keys live only in the DB/env and are masked in the UI. Public builds ship no author keys. Passwords are stored as scrypt salted hashes.
- **No user data in the repo**: `db/dump.tar.gz` contains content tables only (analyses, knowledge cards, clauses, prompts, announcements) and excludes users, sessions, mistakes, essays, vocabulary and channels. `.env`, local databases and Android keystores are ignored.
- **Channel URL protection**: base URLs must be `https://`; credential URLs, internal/loopback/link-local addresses and redirect bypasses are rejected (SSRF boundary tests).
- **Reporting**: do not open a public issue with exploit details; follow [SECURITY.md](SECURITY.md).
- **Full details and reproducible checks**: [docs/SECURITY-PRIVACY.md](docs/SECURITY-PRIVACY.md).

## Contributing

```
contracts/          Shared contracts: constants (question/mistake types), types, errors
db/                 schema.ts → drizzle-kit generate → migrations/ (idempotent at startup)
api/                Hono + tRPC backend (router.ts, middleware.ts, lib/, llm/client.ts)
src/                React frontend (pages/, components/ink/, components/analysis/)
cli/                Lightweight CLI over the offline caller + SQLite
scripts/            Offline DB build, screenshots, CLI tests and coverage gate
verifier/           Acceptance criteria and run records (append-only)
docs/               Usage, deployment, architecture, testing, branches, security, screenshots
```

```bash
npm run check        # tsc -b
npm run lint         # eslint
npm test             # Vitest
npm run build        # frontend + backend bundle
npm run db:offline   # content snapshot → public/offline.db
npm run cli:test     # 137/137 endpoint coverage + end-to-end assertions
npm run shots        # regenerate docs/screenshots/
npm run shots:cli    # regenerate the CLI screenshot
```

Documentation index: [docs/README.md](docs/README.md). Most in-depth docs are written in Chinese; README-level English coverage is provided here.

## Data and copyright

- **Exam corpus**: the real-exam passages and question bank in this repo are **for personal study/research only**. Commercial use and redistribution are prohibited; copyright belongs to the original owners.
- **Content snapshot** (`db/dump.tar.gz`): sanitized content only — **no users, sessions, passwords, personal records or channel keys**.
- **Channel keys**: API keys are never shipped with the code, images or standard APK builds. Configure your own under “Settings → API Nodes”.
- Code is licensed under [LICENSE](LICENSE) (MIT); **data and corpus are not covered by the code license** and remain subject to the terms above.
