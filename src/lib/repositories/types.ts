import type { SheetName } from "@/lib/google-sheets/schema";
import type {
  BudgetRecord,
  CategoryRecord,
  ContactRecord,
  DatabaseSnapshot,
  DebtRecord,
  GoalAllocationRecord,
  ImportBatchRecord,
  LedgerEntryRecord,
  MerchantRuleRecord,
  ReconciliationRecord,
  SavingsGoalRecord,
  SavingsTargetRecord,
  SettingRecord,
  SettlementRecord,
  TransactionRecord,
  UserRecord,
  WalletRecord,
  WishlistItemRecord,
} from "@/types/domain";

export interface RowUpdateInstruction {
  sheet: SheetName;
  idColumn: string;
  idValue: string;
  updates: Record<string, string | number>;
}

export interface RepositoryMutation {
  operation_id: string;
  user_id: string;
  action: string;
  resource_type: string;
  resource_id: string;
  appends?: Partial<{
    users: UserRecord[];
    wallets: WalletRecord[];
    transactions: TransactionRecord[];
    ledgerEntries: LedgerEntryRecord[];
    contacts: ContactRecord[];
    debts: DebtRecord[];
    settlements: SettlementRecord[];
    categories: CategoryRecord[];
    budgets: BudgetRecord[];
    importBatches: ImportBatchRecord[];
    merchantRules: MerchantRuleRecord[];
    reconciliations: ReconciliationRecord[];
    settings: SettingRecord[];
    savingsTargets: SavingsTargetRecord[];
    savingsGoals: SavingsGoalRecord[];
    goalAllocations: GoalAllocationRecord[];
    wishlist: WishlistItemRecord[];
  }>;
  updates?: RowUpdateInstruction[];
}

export interface TracoRepository {
  readonly mode: "google_sheets" | "local_dev";
  getSnapshot(): Promise<DatabaseSnapshot>;
  commitMutation(
    mutation: RepositoryMutation
  ): Promise<{ status: "committed" | "duplicate_operation" }>;
}
