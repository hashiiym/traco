import fs from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import { emptySnapshot, type SheetName } from "@/lib/google-sheets/schema";
import { escapeSpreadsheetFormula, unescapeSpreadsheetFormula } from "@/lib/security/sanitize";
import type { AuditLogRecord, DatabaseSnapshot } from "@/types/domain";
import type { RepositoryMutation, TracoRepository } from "./types";

const SHEET_TO_SNAPSHOT_KEY: Record<Exclude<SheetName, "AuditLogs">, keyof DatabaseSnapshot> = {
  Users: "users",
  Wallets: "wallets",
  Transactions: "transactions",
  LedgerEntries: "ledgerEntries",
  Contacts: "contacts",
  Debts: "debts",
  Settlements: "settlements",
  Categories: "categories",
  Budgets: "budgets",
  ImportBatches: "importBatches",
  MerchantRules: "merchantRules",
  Reconciliations: "reconciliations",
  Settings: "settings",
  SavingsTargets: "savingsTargets",
  SavingsGoals: "savingsGoals",
  GoalAllocations: "goalAllocations",
  Wishlist: "wishlist",
};

function sanitizeRecordStrings<T extends object>(record: T): T {
  const clone: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(record)) {
    if (typeof v === "string") {
      clone[k] = unescapeSpreadsheetFormula(escapeSpreadsheetFormula(v));
    } else {
      clone[k] = v;
    }
  }
  return clone as T;
}

export class LocalJsonRepository implements TracoRepository {
  readonly mode = "local_dev" as const;
  private readonly filePath: string;
  private mutex: Promise<void> = Promise.resolve();

  constructor(filePath?: string) {
    this.filePath =
      filePath ?? path.join(process.cwd(), ".traco-local", "db.json");
  }

  private async withLock<T>(fn: () => Promise<T>): Promise<T> {
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    const prev = this.mutex;
    this.mutex = next;
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  }

  private async readUnsafe(): Promise<DatabaseSnapshot> {
    try {
      const raw = await fs.readFile(this.filePath, "utf8");
      const parsed = JSON.parse(raw) as Partial<DatabaseSnapshot>;
      return { ...emptySnapshot(), ...parsed };
    } catch (err: unknown) {
      if (err && typeof err === "object" && "code" in err && err.code === "ENOENT") {
        return emptySnapshot();
      }
      throw err;
    }
  }

  private async writeUnsafe(snapshot: DatabaseSnapshot): Promise<void> {
    const dir = path.dirname(this.filePath);
    await fs.mkdir(dir, { recursive: true });
    const tmpPath = `${this.filePath}.${randomUUID()}.tmp`;
    await fs.writeFile(tmpPath, JSON.stringify(snapshot, null, 2), "utf8");
    await fs.rename(tmpPath, this.filePath);
  }

  async getSnapshot(): Promise<DatabaseSnapshot> {
    return this.withLock(() => this.readUnsafe());
  }

  async commitMutation(
    mutation: RepositoryMutation
  ): Promise<{ status: "committed" | "duplicate_operation" }> {
    return this.withLock(async () => {
      const snapshot = await this.readUnsafe();

      // Idempotency check by operation_id
      if (snapshot.auditLogs.some((a) => a.operation_id === mutation.operation_id)) {
        return { status: "duplicate_operation" };
      }

      // Apply updates
      for (const upd of mutation.updates ?? []) {
        if (upd.sheet === "AuditLogs") continue;
        const key = SHEET_TO_SNAPSHOT_KEY[upd.sheet];
        const list = snapshot[key] as unknown as Array<Record<string, unknown>>;
        const target = list.find((item) => String(item[upd.idColumn]) === upd.idValue);
        if (!target) {
          throw new Error(`Record ${upd.idValue} not found in ${upd.sheet}`);
        }
        for (const [col, val] of Object.entries(upd.updates)) {
          target[col] = typeof val === "string" ? unescapeSpreadsheetFormula(escapeSpreadsheetFormula(val)) : val;
        }
      }

      // Apply appends
      const appends = mutation.appends ?? {};
      for (const [key, items] of Object.entries(appends)) {
        if (!items || items.length === 0) continue;
        const typedKey = key as keyof DatabaseSnapshot;
        const list = snapshot[typedKey] as unknown as object[];
        for (const item of items) {
          list.push(sanitizeRecordStrings(item as object));
        }
      }

      // Append audit log
      const audit: AuditLogRecord = {
        audit_id: randomUUID(),
        user_id: mutation.user_id,
        operation_id: mutation.operation_id,
        action: mutation.action,
        resource_type: mutation.resource_type,
        resource_id: mutation.resource_id,
        created_at: new Date().toISOString(),
      };
      snapshot.auditLogs.push(audit);

      await this.writeUnsafe(snapshot);
      return { status: "committed" };
    });
  }
}
