<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/brand/logo-dark.png">
    <img src="public/brand/logo-light.png" alt="TRACO" width="250">
  </picture>
</p>

<h3 align="center">Money, made clear.</h3>
<p align="center">A private, mobile-first personal finance workspace for students, hostelers, and everyday spending.</p>

<p align="center">
  <img alt="Version 1.0" src="https://img.shields.io/badge/version-1.0.0-202123?style=flat-square">
  <img alt="Next.js" src="https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=nextdotjs&logoColor=white">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white">
  <img alt="Clerk" src="https://img.shields.io/badge/Clerk-6C47FF?style=flat-square&logo=clerk&logoColor=white">
  <img alt="Google Sheets" src="https://img.shields.io/badge/Google%20Sheets-188038?style=flat-square&logo=googlesheets&logoColor=white">
  <img alt="PWA" src="https://img.shields.io/badge/PWA-installable-202123?style=flat-square">
</p>

<p align="center">
  <a href="https://tracoflow.vercel.app"><strong>Live application</strong></a> &nbsp;·&nbsp;
  <a href="#interface">Interface</a> &nbsp;·&nbsp;
  <a href="#architecture">Architecture</a> &nbsp;·&nbsp;
  <a href="#getting-started">Getting started</a>
</p>
<p align="center"><sub>The hosted workspace is restricted to its authorized owner. Set up your own instance to use Traco.</sub></p>

---

## Overview

Living away from home means paying for food, travel, groceries, subscriptions and shared expenses — often across cash, UPI and bank accounts. A transaction history alone cannot explain how much is actually available to spend, who owes you money, or whether you are staying within budget.

**TRACO** brings these pieces together in one personal financial workspace. It keeps spendable money separate from debts, supports manual entries and Google Pay PDF imports, and uses a private Google spreadsheet as its persistent ledger. There is no SMS access, notification scraping or direct connection to your bank account.

Built around a low-cost, modular architecture, Traco is designed to make daily money management transparent without requiring a conventional hosted database.

## Interface

<p align="center"><img src="traco-interface.svg" alt="Illustrative Traco desktop and mobile dashboard: sidebar, balance card, quick actions, debts, monthly overview and floating navigation" width="100%"></p>
<p align="center"><sub>Illustrative UI reconstruction from the repository's current layout and design tokens. All amounts and transactions are fictional; not an authenticated live screenshot.</sub></p>

The design uses a soft gray canvas, white rounded surfaces, a graphite balance card and restrained semantic accents. On smaller screens, quick actions and a floating navigation pill keep everyday tasks within reach. Desktop users get a persistent sidebar and a wider dashboard.

| Screen | What it offers |
| --- | --- |
| **Home** | Available balance, cash/bank split, net financial position, quick actions, debt summaries, monthly overview and recent activity. |
| **Activity** | Transaction history, manual entries and transaction details. |
| **People** | Contact-based receivables, payables, and partial or full settlements. |
| **Insights** | Income versus expenses, spending trends, category distribution and balance breakdowns. |
| **Wallets** | Separate balances, opening balances, transfers and reconciliation. |
| **Savings** | Monthly savings targets, savings wallets, goal allocations and history. |
| **Wishlist** | Planned purchases linked to savings goals, estimated vs actual cost and one-tap purchase conversion. |
| **Import PDF** | Select, extract, review and confirm a Google Pay statement; review import history and reversals. |
| **Budgets** | Overall and category-level limits, progress and remaining budget. |
| **Settings** | Account controls, sign-out and database connectivity checks. |

<details>
<summary><strong>Design tokens</strong></summary>

| Token | Value |
| --- | --- |
| Canvas | `#EDEDED` |
| Surface | `#FFFFFF` |
| Primary | `#202123` |
| Floating navigation | `#101010` |
| Text / muted | `#171717` / `#737373` |
| Income / brand accent | `#67B54B` / `#67F542` |
| Warning / error | `#DF9B52` / `#B84545` |
| Font stack | Geist, Inter, system sans-serif |

</details>

## Features

### Everyday finance

- Record income, expenses and transfers manually; track cash and bank/digital wallets separately.
- Set opening balances and cutoff dates, reconcile observed balances, and review transaction details.
- Track lending, borrowing and repayments by contact, without counting debt movements as ordinary income or spending.
- Calculate available money and net financial position separately using ledger entries.
- Create monthly overall and category budgets, inspect spending trends, and filter/undo reversed transactions with a 10-second Undo prompt.
- Plan savings goals, track monthly savings targets, manage upcoming wishlist items without touching balances, and record or link expenses upon purchase.
- Export date-range and Activity-filtered financial statements in Excel/Sheets-safe **CSV** or formatted monochrome **PDF** (with `₹` formatting, domain summaries, category breakdown and repeating table headers).
- See an estimated daily safe-to-spend amount (with an option to exclude reserved savings), not a guarantee of actual affordability.

### Google Pay PDF import

<p align="center"><img src="traco-import.svg" alt="Illustrative five-step Google Pay PDF import workflow" width="100%"></p>
<p align="center"><sub>Illustrative workflow with sample transaction data.</sub></p>

1. Select a digital Google Pay PDF statement (up to 15 MB and 250 pages).
2. PDF.js extracts and parses text in the browser, with local password handling when supported.
3. Review structured entries, suggested categories, wallet mappings and duplicate candidates; link existing manual entries or skip uncertain rows.
4. Confirm the reviewed import before committing records to the ledger.
5. Inspect import history and reverse an import batch when necessary.

The original PDF, unlock password and raw extracted document text are not uploaded. Normalized transaction data and import metadata are sent to the server for preview, deduplication and confirmed persistence. The parser is format-dependent: scanned/image-only PDFs and unsupported layouts require manual entry or a compatible digital statement. There is no live Google Pay sync.

### Mobile-first PWA

- Installable web app manifest, standalone display and app icons.
- Responsive layouts, touch-sized controls, mobile overlays and bottom navigation.
- Static asset caching and an offline fallback; private pages and API data are not intentionally cached for offline use. Financial synchronization requires a connection.

## Architecture

```mermaid
flowchart TD
    U[Browser / installed PWA] --> A[Next.js App Router]
    U --> P[PDF.js local extraction]
    P -->|Normalized entries| A
    A --> C[Clerk session + verified ALLOWED_EMAIL]
    C --> R[Protected API routes]
    R --> D[Financial domain + repository service]
    D -->|Read: Sheets REST API v4| S[(Private TRACO_DATABASE)]
    D -->|Write: HMAC-signed POST| G[Google Apps Script gateway]
    G -->|LockService + validated batch writes| S
    D -. Local testing .-> L[Local JSON repository]
```

Clerk handles authentication; server-side checks determine who is authorized to access the ledger. Domain logic is separated from storage through a repository interface. Google Sheets REST API handles reads, and the Apps Script gateway serializes signed mutations. The Advanced Sheets service enables RAW batch updates; enable it for intended atomic writes rather than relying on the non-atomic fallback.

### Accounting model

All monetary values are stored as **integer paise**. Dates use UTC timestamps with reporting windows based on `Asia/Kolkata`. Wallet balances are derived from opening balances and signed ledger movements, not independently edited totals.

| Event | Spendable money | Ordinary income/expense |
| --- | --- | --- |
| Income | Increases | Income |
| Expense | Decreases | Expense |
| Internal transfer | Unchanged across wallets | Neither |
| Lending | Decreases; receivable increases | Neither |
| Borrowing | Increases; payable increases | Neither |
| Principal repayment | Changes cash and debt balance | Neither |

Corrections and import reversals are handled through ledger-aware operations. Google Pay is a payment method, not a separate wallet balance.

### Database schema · v1.0.0

The private spreadsheet contains 14 fixed-header sheets:

| Group | Sheets |
| --- | --- |
| Identity & preferences | `Users`, `Settings` |
| Money & ledger | `Wallets`, `Transactions`, `LedgerEntries`, `Reconciliations` |
| People & debts | `Contacts`, `Debts`, `Settlements` |
| Planning | `Categories`, `Budgets` |
| Import & audit | `ImportBatches`, `MerchantRules`, `AuditLogs` |

See [`schema.ts`](src/lib/google-sheets/schema.ts) for exact columns and [`service.ts`](src/lib/repositories/service.ts) for application workflows. Existing Auth.js users are linked to Clerk through settings-based identity mapping, preserving the internal `user_id` when the verified identity matches.

## Technology stack

| Layer | Technology |
| --- | --- |
| Framework | Next.js 16, React, TypeScript |
| UI | Tailwind CSS 4, Lucide, Motion |
| Authentication | Clerk, Google SSO |
| State & forms | TanStack Query, React Hook Form, Zod |
| Charts | Recharts |
| PDF extraction | PDF.js (`pdfjs-dist`) |
| Persistence | Google Sheets API v4, Google Apps Script |
| Quality | Vitest, Playwright, ESLint, TypeScript |
| Hosting | Vercel, GitHub |

## Getting started

### Prerequisites

- Node.js compatible with the installed Next.js version (Node 22 LTS is a suitable starting point) and npm.
- A Clerk application with Google sign-in enabled.
- A Google Cloud project with Google Sheets API enabled, a service account and a private spreadsheet.
- Google Apps Script access for the signed write gateway.

### 1. Clone and install

```bash
git clone https://github.com/hashiiym/traco.git
cd traco
npm ci
```

Copy `.env.example` to `.env.local` (PowerShell: `Copy-Item .env.example .env.local`). Fill in your own credentials. Do not commit `.env.local`.

### 2. Configure environment variables

```dotenv
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=
CLERK_SECRET_KEY=
NEXT_PUBLIC_CLERK_SIGN_IN_URL=/login
NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up
NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL=/dashboard
NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL=/onboarding
ALLOWED_EMAIL=
GOOGLE_SHEET_ID=
GOOGLE_SERVICE_ACCOUNT_EMAIL=
GOOGLE_PRIVATE_KEY=
APPS_SCRIPT_URL=
APPS_SCRIPT_SIGNING_SECRET=
TRACO_DEV_MODE=false
```

| Variable | Where to obtain it |
| --- | --- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` / `CLERK_SECRET_KEY` | Clerk Dashboard → API Keys; use a matching instance pair. |
| `NEXT_PUBLIC_CLERK_*_URL` | Use the application route values above. |
| `ALLOWED_EMAIL` | Your single authorized, verified email address. |
| `GOOGLE_SHEET_ID` | ID between `/d/` and `/edit` in your spreadsheet URL. |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | `client_email` from service account JSON. |
| `GOOGLE_PRIVATE_KEY` | `private_key` from the same JSON; complete PEM, with escaped `\n` supported. |
| `APPS_SCRIPT_URL` | Deployed Web App URL ending in `/exec`. |
| `APPS_SCRIPT_SIGNING_SECRET` | Your own strong random secret, identical to Apps Script's `TRACO_SIGNING_SECRET`. |
| `TRACO_DEV_MODE` | `false` for real authentication and all deployments. |

Only the `NEXT_PUBLIC_` variables are intended for browser exposure. Keep private credentials server-side. Clerk development keys are for local/preview testing, not permanent production use. Configure a supported production domain and Google OAuth credentials in Clerk for a production instance; see [Clerk deployment docs](https://clerk.com/docs/deployments/overview).

### 3. Initialize Google Sheets

1. Enable Google Sheets API in Google Cloud and create a service account.
2. Create a private spreadsheet named `TRACO_DATABASE`.
3. Share it with the service account as Editor for schema setup; keep general access Restricted.
4. Set the Sheets variables in `.env.local`, then run (idempotently creates all **18** versioned V1.2 sheets including `SavingsTargets`, `SavingsGoals`, `GoalAllocations`, and `Wishlist` while preserving existing rows):

```bash
npm run db:setup
npm run db:validate
```

Back up an existing spreadsheet before schema setup or identity migration. Use an isolated test spreadsheet for development writes.

### 4. Deploy the Apps Script gateway

1. Create an Apps Script project, copy [`Code.gs`](apps-script/Code.gs) and configure [`appsscript.json`](apps-script/appsscript.json).
2. In **Services → +**, add **Google Sheets API v4** with identifier `Sheets`.
3. Add these Script Properties in Project Settings:

   | Script property | Value |
   | --- | --- |
   | `TRACO_SHEET_ID` | Same spreadsheet ID as `GOOGLE_SHEET_ID` |
   | `TRACO_SIGNING_SECRET` | Same secret as `APPS_SCRIPT_SIGNING_SECRET` |

   Generate a secret locally if needed: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
4. Run `authorizeGatewayInEditor` from the editor and grant the required spreadsheet permissions.
5. Deploy as a Web App: **Execute as: Me**, **Who has access: Anyone**. Anonymous HTTP reachability is required; signed POST requests still require HMAC verification. Keep the spreadsheet private.
6. Copy the `/exec` URL to `APPS_SCRIPT_URL` and run:

```bash
npm run gateway:verify
```

A signed ping should return `ok: true`, `status: "pong"`. Check that `sheets_service_enabled` is true. This test does not write financial rows. Opening the `/exec` URL in a private window should return the public `online` status, which alone does not verify the signing secret.

### 5. Run Traco

```bash
npm run dev
```

Open [localhost:3000](http://localhost:3000), sign in with the allowed Google account and complete onboarding. An explicitly enabled local-only test harness and JSON repository are available for development without live credentials; do not use them for deployed authentication.

### 6. Deploy to Vercel

Import the GitHub repository, configure the matching environment variables for the target deployment and deploy the intended branch. Use `TRACO_DEV_MODE=false`. Never point preview tests at a live financial ledger. Configure production Clerk keys and domain when moving to a production instance. Redeploy after changing environment variables.

Use [the setup guide](docs/SETUP.md) for additional details. Apps Script changes must be deployed as a **new version** in Google Apps Script; a GitHub push alone does not update the gateway.

## Health checks & troubleshooting

| Check | Expected result |
| --- | --- |
| `GET /api/health/auth` | `auth_provider: "clerk"`, key/configuration flags valid. |
| `GET /api/health/db` | Authorized session required; Sheets schema verified, signed gateway returns `pong`. |
| Apps Script `/exec` (GET) | Public reachability status `online`. |
| `npm run gateway:verify` | Non-mutating signed POST returns `pong`. |

<details>
<summary><strong>Common setup failures</strong></summary>

| Symptom | Check |
| --- | --- |
| Old Auth.js login appears | Confirm the deployed Git commit contains Clerk and refresh stale PWA caches. |
| `MISSING_CONFIGURATION` | Inspect the safe `missing_keys` / `invalid_keys` diagnostics and deployment scope. |
| Sheets permission/schema error | Check service account sharing, API enablement and `db:validate`. |
| Gateway returns HTML | Check the exact `/exec` URL, anonymous Web App access, authorization and deployed version. |
| Signature rejected | Verify the same signing secret on both sides. |
| Profile initialization issue | Verify the signed gateway first, then inspect identity mapping and safe runtime logs. Back up data before any repair. |
| `UNAUTHORIZED` from database health | Sign in with the authorized account in the same browser session. |

</details>

## Security & privacy

- Clerk sessions, verified email and a fail-closed `ALLOWED_EMAIL` restriction on deployed financial access.
- Server-side ownership checks, input validation, same-origin mutation checks and rate limiting.
- HMAC-SHA256 over `timestamp.nonce.payload`, a five-minute timestamp window, nonce replay checks, script locking and operation-ID audit checks.
- Formula-injection defenses for spreadsheet and CSV output.
- Private/no-store API responses, CSP configuration and restricted service worker caching.
- No SMS, OTP or banking credential collection; browser-local PDF extraction.

This is a personal finance tool, not a bank integration or audited financial platform. Keep the spreadsheet private, rotate exposed secrets, back up the ledger, and review imported entries before committing. The current single-account design is not a general multi-tenant SaaS. Sheets and Apps Script quotas and free-plan limits apply. See [security notes](docs/SECURITY.md).

## Development & testing

```bash
npm run typecheck       # TypeScript checks
npm run lint            # ESLint
npm test                # Vitest unit / integration tests
npm run test:e2e        # Playwright workflows
npm run build           # Production build
```

The test suite covers accounting, debts/budgets, PDF parsing, repository operations, authentication configuration, gateway responses and security utilities. Local E2E harness tests are not proof of live Clerk or Apps Script availability; verify these separately before release. Use `npx playwright install` if browsers are not installed.

```text
traco/
├── apps-script/             # HMAC-protected write gateway and manifest
├── docs/                    # Setup, architecture, security and UI assets
├── public/                  # Branding, icons, manifest, service worker, PDF worker
├── scripts/                 # Database setup, validation, gateway verification
├── src/
│   ├── app/                 # App Router UI and API routes
│   ├── components/          # Auth, design system, navigation and PWA components
│   ├── domain/              # Finance, debts, budgets, analytics and validation
│   ├── lib/                 # Auth, Sheets, repositories, PDF parsing, security
│   ├── types/               # Domain models
│   └── proxy.ts             # Clerk route protection
└── tests/                   # Unit, integration and E2E tests
```

## Roadmap

Potential future improvements (not current features): broader statement-format support, enhanced merchant rules, richer spending forecasts, improved accessibility coverage, and a migration path to a transactional database if spreadsheet quotas become limiting.

## Contributing

Feedback and focused improvements are welcome via [GitHub Issues](https://github.com/hashiiym/traco/issues). For a pull request, describe the problem and change, use test credentials and a test spreadsheet, add regression tests, and run the verification commands. Never include real financial records, PDF statements or secrets in issues or commits.

## Author

**Muhammed Hashim CH** — [GitHub](https://github.com/hashiiym)

Built to solve a real everyday problem: knowing where money goes, what is available, and what is owed — without compromising privacy.

No license file is currently present in the repository. A public repository is not automatically open source; reuse and redistribution are subject to applicable rights unless a license is added.

---
<p align="center"><strong>TRACO</strong> &nbsp;·&nbsp; Money, made clear.</p>
