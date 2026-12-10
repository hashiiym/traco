# TRACO Architecture

TRACO V1.0 follows a six-layer modular architecture designed so Google Sheets can be replaced with PostgreSQL or Supabase in a future release without changing the UI or financial domain logic.

## Layers

1. **Presentation Layer** (`src/app`, `src/components`): Next.js App Router pages, monochrome design system, TanStack Query data fetching, and browser-local PDF.js extraction.
2. **Authentication Layer** (`src/lib/auth`): Auth.js v5 with Google OAuth, HTTP-only JWT session cookies, and strict single-account (`ALLOWED_EMAIL`) enforcement.
3. **Application API Layer** (`src/app/api`): Protected route handlers validating authentication, ownership, CSRF origin headers, rate limits, and Zod input schemas.
4. **Financial Domain Layer** (`src/domain`): Pure, deterministic financial rules storing all monetary values in integer paise, deriving balances from ledger movements (`LedgerEntries`), computing `Asia/Kolkata` date windows, and enforcing non-negative cash wallets and debt settlement bounds.
5. **Database Abstraction Layer** (`src/lib/repositories`): `TracoRepository` interface with two implementations:
   - `GoogleSheetsRepository`: Reads in a single `values:batchGet` call via Google Sheets REST API v4 and writes atomically through the signed Google Apps Script write gateway.
   - `LocalJsonRepository`: Mutex-serialized JSON store under `.traco-local/db.json` for local development and automated testing when Google credentials are absent.
6. **Persistence Layer** (`src/lib/google-sheets`, `apps-script/Code.gs`): `TRACO_DATABASE` spreadsheet with 14 fixed-header sheets and an Apps Script `LockService` gateway.

## Concurrent Write & Idempotency Strategy

Every mutating request carries a client-generated UUID `operation_id`. The Apps Script gateway acquires `LockService.getScriptLock()`, verifies HMAC-SHA256 signatures, rejects replayed nonces and expired timestamps, checks `AuditLogs` for `operation_id`, and commits all row updates and appends atomically with raw text semantics.
