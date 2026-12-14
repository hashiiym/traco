export type WalletType =
  | "cash"
  | "bank"
  | "savings"
  | "upi_lite"
  | "custom";

export type TransactionType =
  | "income"
  | "expense"
  | "transfer"
  | "lend"
  | "borrow"
  | "repayment_received"
  | "debt_repayment"
  | "refund"
  | "balance_adjustment";

export type PaymentMethod =
  | "cash"
  | "gpay"
  | "upi"
  | "bank_transfer"
  | "card"
  | "other";

export type TransactionSource = "manual" | "pdf_import" | "reconciliation" | "system";

export type TransactionStatus = "posted" | "voided";

export type LedgerAccountType =
  | "wallet"
  | "receivable"
  | "payable"
  | "income"
  | "expense"
  | "adjustment";

export type DebtDirection = "lent" | "borrowed";

export type DebtStatus = "open" | "partial" | "settled" | "voided";

export type CategoryType = "expense" | "income";

export type RecordStatus = "active" | "archived";

export interface UserRecord {
  user_id: string;
  google_subject: string;
  email: string;
  display_name: string;
  currency: "INR";
  timezone: "Asia/Kolkata";
  created_at: string;
  status: "active" | "suspended";
}

export interface WalletRecord {
  wallet_id: string;
  user_id: string;
  name: string;
  type: WalletType;
  bank_name: string;
  masked_identifier: string;
  opening_balance_paise: number;
  opening_balance_at: string;
  status: RecordStatus;
  created_at: string;
}

export interface TransactionRecord {
  transaction_id: string;
  user_id: string;
  operation_id: string;
  type: TransactionType;
  amount_paise: number;
  source_wallet_id: string;
  destination_wallet_id: string;
  category_id: string;
  contact_id: string;
  debt_id: string;
  payment_method: PaymentMethod;
  merchant: string;
  note: string;
  occurred_at: string;
  source: TransactionSource;
  external_reference: string;
  import_batch_id: string;
  status: TransactionStatus;
  reversal_of: string;
  created_at: string;
}

export interface LedgerEntryRecord {
  entry_id: string;
  transaction_id: string;
  user_id: string;
  account_type: LedgerAccountType;
  account_id: string;
  signed_amount_paise: number;
  created_at: string;
}

export interface ContactRecord {
  contact_id: string;
  user_id: string;
  name: string;
  nickname: string;
  note: string;
  status: RecordStatus;
  created_at: string;
}

export interface DebtRecord {
  debt_id: string;
  user_id: string;
  contact_id: string;
  direction: DebtDirection;
  original_amount_paise: number;
  opening_transaction_id: string;
  due_at: string;
  created_at: string;
  status: DebtStatus;
}

export interface SettlementRecord {
  settlement_id: string;
  user_id: string;
  debt_id: string;
  transaction_id: string;
  amount_paise: number;
  settled_at: string;
}

export interface CategoryRecord {
  category_id: string;
  user_id: string;
  name: string;
  type: CategoryType;
  icon: string;
  colour: string;
  status: RecordStatus;
}

export interface BudgetRecord {
  budget_id: string;
  user_id: string;
  category_id: string; // "overall" for monthly overall budget
  month: string; // YYYY-MM in Asia/Kolkata
  limit_paise: number;
  created_at: string;
}

export interface ImportBatchRecord {
  batch_id: string;
  user_id: string;
  file_fingerprint: string;
  period_start: string;
  period_end: string;
  imported_count: number;
  skipped_count: number;
  parser_version: string;
  created_at: string;
  status: "committed" | "reversed";
}

export interface MerchantRuleRecord {
  rule_id: string;
  user_id: string;
  normalized_merchant: string;
  category_id: string;
  updated_at: string;
}

export interface ReconciliationRecord {
  reconciliation_id: string;
  user_id: string;
  wallet_id: string;
  recorded_balance_paise: number;
  observed_balance_paise: number;
  difference_paise: number;
  adjustment_transaction_id: string;
  reconciled_at: string;
}

export interface AuditLogRecord {
  audit_id: string;
  user_id: string;
  operation_id: string;
  action: string;
  resource_type: string;
  resource_id: string;
  created_at: string;
}

export interface SettingRecord {
  user_id: string;
  setting_key: string;
  setting_value: string;
  updated_at: string;
}

export interface SavingsTargetRecord {
  target_id: string;
  user_id: string;
  month: string; // "YYYY-MM" in Asia/Kolkata or "default"
  target_paise: number;
  created_at: string;
  updated_at: string;
}

export type SavingsGoalStatus = "active" | "completed" | "archived";

export interface SavingsGoalRecord {
  goal_id: string;
  user_id: string;
  linked_wallet_id: string;
  name: string;
  target_amount_paise: number;
  target_date: string; // YYYY-MM-DD or ""
  icon: string;
  description: string;
  status: SavingsGoalStatus;
  created_at: string;
  updated_at: string;
}

export interface GoalAllocationRecord {
  allocation_id: string;
  user_id: string;
  goal_id: string;
  wallet_id: string;
  transaction_id: string; // empty for manual wallet allocations, tx ID for deposit/withdraw/reversal
  signed_amount_paise: number;
  created_at: string;
}

export type WishlistPriority = "high" | "medium" | "low";
export type WishlistStatus = "planned" | "purchased" | "cancelled" | "removed";

export interface WishlistItemRecord {
  wishlist_id: string;
  user_id: string;
  item_name: string;
  category_id: string;
  estimated_price_paise: number;
  product_url: string;
  product_image_url: string;
  priority: WishlistPriority;
  target_purchase_date: string; // YYYY-MM-DD or ""
  linked_goal_id: string;
  notes: string;
  status: WishlistStatus;
  actual_purchase_paise: number;
  purchased_at: string; // UTC ISO or ""
  linked_transaction_id: string;
  created_at: string;
  updated_at: string;
}

export interface DatabaseSnapshot {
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
  auditLogs: AuditLogRecord[];
  settings: SettingRecord[];
  savingsTargets: SavingsTargetRecord[];
  savingsGoals: SavingsGoalRecord[];
  goalAllocations: GoalAllocationRecord[];
  wishlist: WishlistItemRecord[];
}

export interface WalletWithBalance extends WalletRecord {
  current_balance_paise: number;
  reconciliation_warning: boolean;
  last_reconciled_at: string | null;
}

export interface DebtWithBalance extends DebtRecord {
  repaid_paise: number;
  outstanding_paise: number;
}

export interface ContactSummary extends ContactRecord {
  total_lent_paise: number;
  total_borrowed_paise: number;
  outstanding_receivable_paise: number;
  outstanding_payable_paise: number;
  net_paise: number; // receivable - payable (display only, never auto-offset)
  debts: DebtWithBalance[];
}
