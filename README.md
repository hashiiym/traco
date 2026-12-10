# TRACO — Money, made clear.

TRACO V1.0 is a privacy-focused personal finance management Progressive Web Application built with Next.js App Router, TypeScript, Tailwind CSS, Auth.js, Google Sheets REST API, Google Apps Script (`LockService`), and local browser PDF.js extraction.

## Features

- **Cash & Bank Wallets**: Separate balances with opening-balance cutoff dates, internal transfers, and balance reconciliation.
- **Ledger-Driven Financial Engine**: Integer paise accounting, atomic corrections via reversals, and `Asia/Kolkata` date calculations.
- **Personal Debt Management**: Dedicated People section for lending, borrowing, and partial or full settlements without distorting ordinary expense budgets.
- **Browser-Local Google Pay PDF Import**: Local PDF.js extraction, versioned parser, deterministic category suggestions, duplicate detection, manual-entry linking, and batch reversal.
- **Budgets, Insights & CSV Export**: Monthly overall and category budgets, safe-to-spend daily estimate, Recharts visualizations, and formula-safe CSV export.
- **PWA Support**: Installable manifest, standalone display mode, static asset service worker, and offline fallback screen.

## Quick Start (Local Development)

1. Install dependencies:
   ```bash
   npm install
   ```
2. Run the development server (automatically uses `.traco-local/db.json` when Google credentials are unset):
   ```bash
   npm run dev
   ```
3. Open `http://localhost:3000`, sign in with the local dev form, and complete onboarding.

## Production Setup (Google Cloud + Google Sheets + Apps Script + Vercel)

1. Copy `.env.example` to `.env.local` and configure:
   - `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `ALLOWED_EMAIL`
   - `GOOGLE_SHEET_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY`
   - `APPS_SCRIPT_URL`, `APPS_SCRIPT_SIGNING_SECRET`
2. Share the private `TRACO_DATABASE` Google Sheet with your service account email (Editor access).
3. Initialize all 14 sheets and headers:
   ```bash
   npm run db:setup
   npm run db:validate
   ```
4. Deploy `apps-script/Code.gs` as a Google Apps Script Web App with Script Properties `TRACO_SHEET_ID` and `TRACO_SIGNING_SECRET`.
5. Run checks and deploy to Vercel:
   ```bash
   npm run typecheck
   npm run lint
   npm test
   npm run build
   ```
