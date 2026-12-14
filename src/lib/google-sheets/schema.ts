import { escapeSpreadsheetFormula, unescapeSpreadsheetFormula } from "@/lib/security/sanitize";
import type { DatabaseSnapshot } from "@/types/domain";

export const SCHEMA_VERSION = "1.2.0";
export const SPREADSHEET_NAME = "TRACO_DATABASE";

export const SHEET_HEADERS = {
  Users: [
    "user_id",
    "google_subject",
    "email",
    "display_name",
    "currency",
    "timezone",
    "created_at",
    "status",
  ],
  Wallets: [
    "wallet_id",
    "user_id",
    "name",
    "type",
    "bank_name",
    "masked_identifier",
    "opening_balance_paise",
    "opening_balance_at",
    "status",
    "created_at",
  ],
  Transactions: [
    "transaction_id",
    "user_id",
    "operation_id",
    "type",
    "amount_paise",
    "source_wallet_id",
    "destination_wallet_id",
    "category_id",
    "contact_id",
    "debt_id",
    "payment_method",
    "merchant",
    "note",
    "occurred_at",
    "source",
    "external_reference",
    "import_batch_id",
    "status",
    "reversal_of",
    "created_at",
  ],
  LedgerEntries: [
    "entry_id",
    "transaction_id",
    "user_id",
    "account_type",
    "account_id",
    "signed_amount_paise",
    "created_at",
  ],
  Contacts: [
    "contact_id",
    "user_id",
    "name",
    "nickname",
    "note",
    "status",
    "created_at",
  ],
  Debts: [
    "debt_id",
    "user_id",
    "contact_id",
    "direction",
    "original_amount_paise",
    "opening_transaction_id",
    "due_at",
    "created_at",
    "status",
  ],
  Settlements: [
    "settlement_id",
    "user_id",
    "debt_id",
    "transaction_id",
    "amount_paise",
    "settled_at",
  ],
  Categories: [
    "category_id",
    "user_id",
    "name",
    "type",
    "icon",
    "colour",
    "status",
  ],
  Budgets: [
    "budget_id",
    "user_id",
    "category_id",
    "month",
    "limit_paise",
    "created_at",
  ],
  ImportBatches: [
    "batch_id",
    "user_id",
    "file_fingerprint",
    "period_start",
    "period_end",
    "imported_count",
    "skipped_count",
    "parser_version",
    "created_at",
    "status",
  ],
  MerchantRules: [
    "rule_id",
    "user_id",
    "normalized_merchant",
    "category_id",
    "updated_at",
  ],
  Reconciliations: [
    "reconciliation_id",
    "user_id",
    "wallet_id",
    "recorded_balance_paise",
    "observed_balance_paise",
    "difference_paise",
    "adjustment_transaction_id",
    "reconciled_at",
  ],
  AuditLogs: [
    "audit_id",
    "user_id",
    "operation_id",
    "action",
    "resource_type",
    "resource_id",
    "created_at",
  ],
  Settings: ["user_id", "setting_key", "setting_value", "updated_at"],
  SavingsTargets: [
    "target_id",
    "user_id",
    "month",
    "target_paise",
    "created_at",
    "updated_at",
  ],
  SavingsGoals: [
    "goal_id",
    "user_id",
    "linked_wallet_id",
    "name",
    "target_amount_paise",
    "target_date",
    "icon",
    "description",
    "status",
    "created_at",
    "updated_at",
  ],
  GoalAllocations: [
    "allocation_id",
    "user_id",
    "goal_id",
    "wallet_id",
    "transaction_id",
    "signed_amount_paise",
    "created_at",
  ],
  Wishlist: [
    "wishlist_id",
    "user_id",
    "item_name",
    "category_id",
    "estimated_price_paise",
    "product_url",
    "product_image_url",
    "priority",
    "target_purchase_date",
    "linked_goal_id",
    "notes",
    "status",
    "actual_purchase_paise",
    "purchased_at",
    "linked_transaction_id",
    "created_at",
    "updated_at",
  ],
} as const;

export type SheetName = keyof typeof SHEET_HEADERS;

export const ALL_SHEET_NAMES = Object.keys(SHEET_HEADERS) as SheetName[];

export const OPTIONAL_V1_1_SHEET_NAMES: ReadonlySet<SheetName> = new Set([
  "SavingsTargets",
  "SavingsGoals",
  "GoalAllocations",
]);

export const OPTIONAL_V1_2_SHEET_NAMES: ReadonlySet<SheetName> = new Set([
  "Wishlist",
]);

export const OPTIONAL_SHEET_NAMES: ReadonlySet<SheetName> = new Set([
  ...OPTIONAL_V1_1_SHEET_NAMES,
  ...OPTIONAL_V1_2_SHEET_NAMES,
]);

export const CORE_SHEET_NAMES = ALL_SHEET_NAMES.filter(
  (name) => !OPTIONAL_SHEET_NAMES.has(name)
);

const INTEGER_COLUMNS = new Set([
  "opening_balance_paise",
  "amount_paise",
  "signed_amount_paise",
  "original_amount_paise",
  "limit_paise",
  "target_paise",
  "target_amount_paise",
  "estimated_price_paise",
  "actual_purchase_paise",
  "imported_count",
  "skipped_count",
  "recorded_balance_paise",
  "observed_balance_paise",
  "difference_paise",
]);

export function validateSheetHeader(sheetName: SheetName, actualRow: unknown[] | undefined): void {
  const expected = SHEET_HEADERS[sheetName];
  if (!actualRow || actualRow.length < expected.length) {
    throw new Error(
      `Schema mismatch on sheet "${sheetName}": missing or incomplete header row.`
    );
  }
  for (let i = 0; i < expected.length; i++) {
    const actualVal = String(actualRow[i] ?? "").trim();
    if (actualVal !== expected[i]) {
      throw new Error(
        `Schema mismatch on sheet "${sheetName}" column ${i + 1}: expected "${expected[i]}", got "${actualVal}".`
      );
    }
  }
}

export function serializeRowForSheet(
  sheetName: SheetName,
  record: object
): (string | number)[] {
  const headers = SHEET_HEADERS[sheetName];
  const map = record as Record<string, unknown>;
  return headers.map((col) => {
    const raw = map[col];
    if (raw === null || raw === undefined) return "";
    if (typeof raw === "number") return raw;
    return escapeSpreadsheetFormula(String(raw));
  });
}

export function deserializeSheetRows<T>(
  sheetName: SheetName,
  values: unknown[][] | undefined
): T[] {
  if (!values || values.length === 0) return [];
  validateSheetHeader(sheetName, values[0]);
  const headers = SHEET_HEADERS[sheetName];
  const records: T[] = [];

  for (let rowIdx = 1; rowIdx < values.length; rowIdx++) {
    const row = values[rowIdx];
    if (!row || row.every((cell) => String(cell ?? "").trim() === "")) {
      continue;
    }
    const obj: Record<string, unknown> = {};
    for (let colIdx = 0; colIdx < headers.length; colIdx++) {
      const colName = headers[colIdx];
      const rawCell = row[colIdx] ?? "";
      if (INTEGER_COLUMNS.has(colName)) {
        const parsed =
          typeof rawCell === "number"
            ? Math.trunc(rawCell)
            : Number.parseInt(String(rawCell || "0"), 10);
        obj[colName] = Number.isSafeInteger(parsed) ? parsed : 0;
      } else {
        obj[colName] = unescapeSpreadsheetFormula(String(rawCell));
      }
    }
    records.push(obj as T);
  }
  return records;
}

export function emptySnapshot(): DatabaseSnapshot {
  return {
    users: [],
    wallets: [],
    transactions: [],
    ledgerEntries: [],
    contacts: [],
    debts: [],
    settlements: [],
    categories: [],
    budgets: [],
    importBatches: [],
    merchantRules: [],
    reconciliations: [],
    auditLogs: [],
    settings: [],
    savingsTargets: [],
    savingsGoals: [],
    goalAllocations: [],
    wishlist: [],
  };
}
