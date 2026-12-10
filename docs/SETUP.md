# TRACO V1.0 Setup & Deployment Guide

This guide walks through setting up TRACO locally and deploying it to production on Vercel using Google OAuth, Google Sheets (`TRACO_DATABASE`), and the Google Apps Script serialized write gateway.

---

## 1. Required Server Environment Variables

Copy `.env.example` to `.env.local` (for local development) and configure the same nine variables in Vercel for production. Never prefix any secret variable with `NEXT_PUBLIC_`.

| Variable | Purpose |
|---|---|
| `AUTH_SECRET` | Random 32+ byte secret used by Auth.js to sign/encrypt session JWT cookies (`openssl rand -base64 32`). |
| `AUTH_GOOGLE_ID` | Google OAuth 2.0 Web Client ID. |
| `AUTH_GOOGLE_SECRET` | Google OAuth 2.0 Web Client Secret. |
| `ALLOWED_EMAIL` | Single authorized Google account email address permitted to access this Traco workspace. |
| `GOOGLE_SHEET_ID` | ID of the private `TRACO_DATABASE` Google Spreadsheet (`https://docs.google.com/spreadsheets/d/<ID>/edit`). |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | Email of the dedicated Google Cloud service account (`...@...iam.gserviceaccount.com`). |
| `GOOGLE_PRIVATE_KEY` | Service account PEM private key (keep `\n` escaped inside quotes in `.env`). |
| `APPS_SCRIPT_URL` | Deployed Google Apps Script Web App `/exec` URL. |
| `APPS_SCRIPT_SIGNING_SECRET` | Strong random shared HMAC-SHA256 secret matching `TRACO_SIGNING_SECRET` in Apps Script. |

---

## 2. Google Cloud & Google Sheets Setup

1. Create a Google Cloud project in [Google Cloud Console](https://console.cloud.google.com/).
2. Enable the **Google Sheets API**.
3. **Configure Google OAuth**:
   - Open **APIs & Services → OAuth consent screen** (External, Testing mode with your email added as a Test User, or Internal).
   - Request scopes `openid`, `email`, `profile` only.
   - Create an **OAuth Client ID** (Application type: **Web application**).
   - Add Authorized redirect URIs:
     - Local: `http://localhost:3000/api/auth/callback/google`
     - Production: `https://<your-vercel-domain>/api/auth/callback/google`
   - Copy Client ID and Client Secret to `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET`.
4. **Create a Dedicated Service Account**:
   - Open **IAM & Admin → Service Accounts** and create `traco-sheets-reader`.
   - Create a JSON key and extract `client_email` (`GOOGLE_SERVICE_ACCOUNT_EMAIL`) and `private_key` (`GOOGLE_PRIVATE_KEY`).
5. **Create `TRACO_DATABASE` Spreadsheet**:
   - Create a new private Google Sheet named `TRACO_DATABASE`.
   - Click **Share** and grant **Editor** access to `GOOGLE_SERVICE_ACCOUNT_EMAIL` (keep general link sharing **Restricted**).
   - Copy the spreadsheet ID into `GOOGLE_SHEET_ID`.

---

## 3. Initialize & Validate the 14 Database Sheets

Run the idempotent schema initialization script from the project root:

```bash
npm run db:setup
npm run db:validate
```

This creates and verifies all 14 versioned sheets (`Users`, `Wallets`, `Transactions`, `LedgerEntries`, `Contacts`, `Debts`, `Settlements`, `Categories`, `Budgets`, `ImportBatches`, `MerchantRules`, `Reconciliations`, `AuditLogs`, `Settings`).

---

## 4. Deploy the Google Apps Script Write Gateway

All financial mutations route exclusively through the Apps Script gateway so `LockService` serializes concurrent writes.

1. Open [script.google.com](https://script.google.com/) and create a new project named `TRACO_WRITE_GATEWAY`.
2. Enable **Show "appsscript.json" manifest file in editor** under Project Settings, and paste the contents of `apps-script/appsscript.json`.
3. Paste the contents of `apps-script/Code.gs` into `Code.gs`.
4. In **Project Settings → Script Properties**, add:
   - `TRACO_SHEET_ID`: your `GOOGLE_SHEET_ID`
   - `TRACO_SIGNING_SECRET`: a strong random hex/base64 secret matching `APPS_SCRIPT_SIGNING_SECRET`
5. Click **Deploy → New deployment → Web app**:
   - **Execute as**: `Me`
   - **Who has access**: `Anyone` (requests without a valid HMAC-SHA256 signature, fresh timestamp, and unused nonce are rejected immediately)
6. Copy the resulting Web App URL (`.../exec`) into `APPS_SCRIPT_URL`.

---

## 5. Local Development & Connectivity Verification

1. Install dependencies:
   ```bash
   npm install
   ```
2. Start the local server:
   ```bash
   npm run dev
   ```
   - When Google credentials are omitted or still set to placeholders, Traco runs in local development mode under `.traco-local/db.json`.
   - Once real credentials are configured in `.env.local`, restart `npm run dev`, sign in with Google, and visit **Settings → Verify database connectivity** (or `GET /api/health/db` while signed in) to confirm both Google Sheets and the Apps Script gateway respond cleanly without exposing secrets.

---

## 6. Vercel Deployment

1. Push the repository to a **private** GitHub repository with secret scanning enabled.
2. Import the repository into Vercel.
3. Add all 9 required environment variables from Section 1 in **Vercel Project → Settings → Environment Variables** (`Production` and `Preview`). Do **not** set `TRACO_DEV_MODE`.
4. Add `https://<your-vercel-domain>/api/auth/callback/google` to your Google OAuth Client's Authorized Redirect URIs.
5. Trigger a production deployment, sign in with `ALLOWED_EMAIL`, complete onboarding, and run **Verify database connectivity** from `/settings`.
