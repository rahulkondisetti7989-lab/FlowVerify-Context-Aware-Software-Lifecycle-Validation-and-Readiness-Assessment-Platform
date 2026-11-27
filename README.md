# FlowVerify

FlowVerify is a local engineering-readiness workspace for organizing software projects and reviewing their quality signals. Choose a software development lifecycle (SDLC) method, record project scores, see phase-gate results, and get prioritized improvement suggestions.

> **Local demo:** FlowVerify uses local authentication and JSON files for account and project storage. It is not a production identity provider or a replacement for a managed database.

## What it does

- **Local accounts:** Create multiple accounts, sign in and out, update profile details, and change passwords.
- **Private project lists:** Each account sees and manages only its own projects.
- **Project portfolio:** Create, search, filter, inspect, edit, and delete projects.
- **SDLC-aware assessments:** Select Agile, Waterfall, or V-Model and a project phase. FlowVerify applies methodology weightings and phase gates to the entered scores.
- **Six engineering signals:** Code quality, functional completeness, API health, testing readiness, documentation health, and development progress.
- **Readiness overview:** Review software quality, SDLC compliance, project readiness, and projects that need attention.
- **Engineering recommendations:** Get next steps based on unmet phase gates and lower-scoring dimensions.
- **SDLC guidance:** Answer a few questions about requirements, assurance, and delivery cadence for a suggested starting methodology.
- **Password recovery:** Request a single-use, time-limited email reset link when SMTP is configured.

Scores are **self-reported inputs**; FlowVerify does not automatically scan your source repository.

## Requirements

- Node.js (the project has been validated with Node.js 22)
- pnpm (the package manager declared in `package.json`)
- Python is optional; it is only needed for the optional local recommendation model.

## Get started

From the project directory:

```powershell
pnpm install
pnpm dev
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). Create the first local account, or sign in with an existing account. The same setup works in a terminal on other platforms that have Node.js and pnpm installed.

For a production build:

```powershell
pnpm build
pnpm start
```

## How project assessment works

For each project, provide six integer scores from 0 to 100. FlowVerify computes:

- **Software quality:** the weighted average of the six scores. Weightings depend on the selected methodology.
- **SDLC compliance:** the percentage of applicable gates for the selected phase that meet their thresholds.
- **Project readiness:** `45% software quality + 30% SDLC compliance + 25% development progress`.

The phase gates change as a project moves from Planning through Deployment. Use the results as decision support; they do not guarantee that a project is ready to ship.

## Data and account privacy

The local JSON store is under the `data` directory:

- `data/account.json` stores local account records.
- `data/projects.json` stores projects and their owner account IDs.

These files are ignored by Git. Protect them and any backups; deleting them removes local workspace data. Project API operations are scoped to the signed-in account. Do not use the local demo authentication or JSON store as a production security or backup strategy.

## Optional email password recovery

Basic account and project use does not require SMTP. To enable email reset links:

1. Copy `.env.example` to `.env.local`.
2. Set `GMAIL_APP_PASSWORD` in `.env.local` to a Gmail App Password. Never put a real credential in source control, this README, or chat.
3. Set `FLOWVERIFY_APP_URL` to the app's origin (the default local URL is `http://127.0.0.1:3000`).
4. Restart the app.

Optional `SMTP_HOST`, `SMTP_PORT`, and `SMTP_SECURE` settings can be used with a local mail-capture server. The reset flow sends a single-use link that expires after 30 minutes; it never emails a password.

## Optional local recommendation model

The app can use the local Python service in [`services/local-model`](./services/local-model) for recommendations during development. If that service or its model is unavailable, FlowVerify falls back to transparent score-based guidance.

To run the optional service, install its dependencies in a Python environment, then start it from the project directory:

```powershell
python -m pip install -r services/local-model/requirements.txt
python services/local-model/server.py
```

The service listens on `127.0.0.1:8001` by default and loads the configured Qwen GGUF model from Hugging Face on startup. Model download and local inference require additional time, disk space, and system resources. This service is optional.

## Validation

Type-check the project:

```powershell
pnpm exec tsc --noEmit
```

Run the browser end-to-end tests:

```powershell
pnpm test:e2e
```

The Playwright tests use uniquely identified temporary accounts and remove the test identities and their projects after each test. See [`playwright.config.ts`](./playwright.config.ts) and [`tests/e2e`](./tests/e2e) for the suite.

## Project layout

| Path | Purpose |
|---|---|
| `app/` | Next.js pages and API routes, including authentication and project endpoints |
| `components/` | Dashboard, project and profile forms, and shared UI |
| `lib/assessment.ts` | SDLC weighting, phase-gate thresholds, and readiness calculations |
| `lib/local-auth.ts` | Local account, session, profile, and password operations |
| `lib/db/` | JSON-backed project persistence and owner-scoped project operations |
| `services/local-model/` | Optional local Python recommendation service |
| `tests/e2e/` | Playwright browser journeys |
| `docs/` | Beginner operating guide, presentation, and runtime validation report |

## Further reading

- [Beginner operating guide](./docs/FlowVerify-Beginner-Guide.docx)
- [Beginner walkthrough presentation](./docs/FlowVerify-Beginner-Tour.pptx)
- [Runtime validation report](./docs/runtime-validation-report.md)
