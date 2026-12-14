import { randomUUID } from "crypto";
import { commitViaAppsScriptGateway, type GatewayAppendOp } from "@/lib/google-sheets/apps-script-gateway";
import { readFullSnapshotFromSheets } from "@/lib/google-sheets/client";
import { serializeRowForSheet, type SheetName } from "@/lib/google-sheets/schema";
import type { AuditLogRecord, DatabaseSnapshot } from "@/types/domain";
import type { RepositoryMutation, TracoRepository } from "./types";

const APPEND_KEY_TO_SHEET: Record<
  keyof NonNullable<RepositoryMutation["appends"]>,
  SheetName
> = {
  users: "Users",
  wallets: "Wallets",
  transactions: "Transactions",
  ledgerEntries: "LedgerEntries",
  contacts: "Contacts",
  debts: "Debts",
  settlements: "Settlements",
  categories: "Categories",
  budgets: "Budgets",
  importBatches: "ImportBatches",
  merchantRules: "MerchantRules",
  reconciliations: "Reconciliations",
  settings: "Settings",
  savingsTargets: "SavingsTargets",
  savingsGoals: "SavingsGoals",
  goalAllocations: "GoalAllocations",
  wishlist: "Wishlist",
};

export class GoogleSheetsRepository implements TracoRepository {
  readonly mode = "google_sheets" as const;

  async getSnapshot(): Promise<DatabaseSnapshot> {
    return readFullSnapshotFromSheets();
  }

  async commitMutation(
    mutation: RepositoryMutation
  ): Promise<{ status: "committed" | "duplicate_operation" }> {
    const appends: GatewayAppendOp[] = [];
    for (const [key, records] of Object.entries(mutation.appends ?? {})) {
      if (!records || records.length === 0) continue;
      const sheet =
        APPEND_KEY_TO_SHEET[key as keyof NonNullable<RepositoryMutation["appends"]>];
      if (!sheet) continue;
      appends.push({
        sheet,
        rows: records.map((rec) => serializeRowForSheet(sheet, rec as object)),
      });
    }

    const auditRecord: AuditLogRecord = {
      audit_id: randomUUID(),
      user_id: mutation.user_id,
      operation_id: mutation.operation_id,
      action: mutation.action,
      resource_type: mutation.resource_type,
      resource_id: mutation.resource_id,
      created_at: new Date().toISOString(),
    };

    const updates = (mutation.updates ?? []).map((u) => ({
      sheet: u.sheet,
      idColumn: u.idColumn,
      idValue: u.idValue,
      updates: Object.fromEntries(
        Object.entries(u.updates).map(([k, v]) => [
          k,
          typeof v === "string" ? v : v,
        ])
      ),
    }));

    const res = await commitViaAppsScriptGateway({
      operation_id: mutation.operation_id,
      user_id: mutation.user_id,
      appends,
      updates,
      audit: serializeRowForSheet("AuditLogs", auditRecord),
    });

    return {
      status: res.status === "duplicate_operation" ? "duplicate_operation" : "committed",
    };
  }
}
