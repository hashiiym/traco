# TRACO V1.0 Setup & Deployment Guide

This guide walks through setting up TRACO locally and deploying it to production on Vercel using **Clerk Authentication** (with Google OAuth), **Google Sheets** (`TRACO_DATABASE`), and the **Google Apps Script** serialized write gateway.

---

## 1. Required Environment Variables

Copy `.env.example` to `.env.local` for local development and configure the production equivalents in Vercel. Never prefix `CLERK_SECRET_KEY`, `GOOGLE_PRIVATE_KEY`, or `APPS_SCRIPT_SIGNING_SECRET` with `NEXT_PUBLIC_`.

| Variable | Scope | Purpose |
|---|---|---|
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Public | Clerk Frontend publishable key (`pk_test_...` in dev, `pk_live_...` in production). |
| `CLERK_SECRET_KEY` | Server-only | Clerk Backend secret key (`sk_test_...` in dev, `sk_live_...` in production). |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL` | Public | `/login` |
| `NEXT_PUBLIC_CLERK_SIGN_UP_URL` | Public | `/sign-up` |
| `NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL` | Public | `/dashboard` |
| `NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL` | Public | `/onboarding` |
| `ALLOWED_EMAIL` | Server-only | Single authorized Google email address permitted to access this Traco workspace. |
| `GOOGLE_SHEET_ID` | Server-only | ID of the private `TRACO_DATABASE` Google Spreadsheet. |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | Server-only | Email of the dedicated Google Cloud service account (`...@...iam.gserviceaccount.com`). |
| `GOOGLE_PRIVATE_KEY` | Server-only | Service account PEM private key (keep `\n` escaped inside quotes in `.env`). |
| `APPS_SCRIPT_URL` | Server-only | Deployed Google Apps Script Web App `/exec` URL. |
| `APPS_SCRIPT_SIGNING_SECRET` | Server-only | Shared HMAC-SHA256 secret matching `TRACO_SIGNING_SECRET` in Apps Script. |
| `TRACO_DEV_MODE` | Server-only | Set to `false` (strictly ignored/disabled in production and on Vercel). |

---

## 2. Clerk & Google OAuth Setup

### Local Development / Preview Testing (Clerk Development Instance)
1. Create a Clerk application in the [Clerk Dashboard](https://dashboard.clerk.com/).
2. Enable **Google** as a social SSO connection under **User & Authentication → SSO Connections**.
3. Copy your **Development** `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` (`pk_test_...`) and `CLERK_SECRET_KEY` (`sk_test_...`) into `.env.local`.
4. Set `ALLOWED_EMAIL` to your verified Google email address.

### Production Deployment (Clerk Production Instance)
- **Never mix development (`pk_test_`/`sk_test_`) and production (`pk_live_`/`sk_live_`) keys.**
- Development keys work for local testing or Vercel Preview/staging, **not** as a production-ready configuration.
- For production:
  1. Switch your Clerk Dashboard instance to **Production**.
  2. Configure your production **Domain** and **Google OAuth credentials** (Client ID + Client Secret in Clerk Dashboard → SSO Connections → Google, with Clerk's Authorized Redirect URI registered in Google Cloud Console).
  3. Set the production `pk_live_...` and `sk_live_...` keys in Vercel **Production** Environment Variables.
  4. Verify `ALLOWED_EMAIL` is set to your exact single authorized Google account.

---

## 3. Google Cloud & Google Sheets Setup

1. Create a Google Cloud project in [Google Cloud Console](https://console.cloud.google.com/) and enable the **Google Sheets API**.
2. Create a dedicated Service Account (`traco-sheets-reader`), generate a JSON key, and extract `client_email` (`GOOGLE_SERVICE_ACCOUNT_EMAIL`) and `private_key` (`GOOGLE_PRIVATE_KEY`).
3. Create a private Google Spreadsheet named `TRACO_DATABASE`, share **Editor** access with `GOOGLE_SERVICE_ACCOUNT_EMAIL` (keep general link access **Restricted**), and set `GOOGLE_SHEET_ID`.
4. **Before migrating an existing spreadsheet from Auth.js to Clerk**, back up the spreadsheet (`File → Make a copy`). Clerk identity linking uses an additive `Settings` mapping (`clerk_user_id`) and preserves your existing `Users.user_id`, `Users.google_subject`, `Wallets`, `Transactions`, `Debts`, `Categories`, and onboarding state.

---

## 4. Initialize & Validate the 18 Database Sheets (V1.2)

```bash
npm run db:setup
npm run db:validate
```

Creates and validates all 14 core V1.0 sheets, 3 V1.1 savings sheets (`SavingsTargets`, `SavingsGoals`, `GoalAllocations`), and the V1.2 `Wishlist` sheet (`Users`, `Wallets`, `Transactions`, `LedgerEntries`, `Contacts`, `Debts`, `Settlements`, `Categories`, `Budgets`, `ImportBatches`, `MerchantRules`, `Reconciliations`, `AuditLogs`, `Settings`, `SavingsTargets`, `SavingsGoals`, `GoalAllocations`, `Wishlist`). Running `npm run db:setup` on an existing spreadsheet idempotently appends only missing feature tabs without altering existing records.

---

## 5. Deploy the Google Apps Script Write Gateway

1. Open [script.google.com](https://script.google.com/) and create `TRACO_WRITE_GATEWAY`.
2. Paste `apps-script/appsscript.json` and `apps-script/Code.gs`.
3. Set Script Properties `TRACO_SHEET_ID` and `TRACO_SIGNING_SECRET`.
4. Deploy as Web App (**Execute as: Me**, **Who has access: Anyone**) and set `APPS_SCRIPT_URL`.

---

## 6. Local Verification & Vercel Deployment

1. Run `npm install` and `npm run dev`.
2. Verify safe auth config diagnostics via `GET /api/health/auth` (`auth_provider: "clerk"`).
3. After signing in, verify Sheets + Apps Script connectivity via `GET /api/health/db` (or **Settings → Verify database connectivity**).
4. Push to GitHub and configure all environment variables in Vercel (`TRACO_DEV_MODE=false`), then redeploy.
