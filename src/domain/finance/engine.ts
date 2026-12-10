import { assertSafePaise } from "@/lib/utils/money";
import type {
  DatabaseSnapshot,
  LedgerEntryRecord,
  PaymentMethod,
  TransactionRecord,
  TransactionSource,
  TransactionType,
  WalletRecord,
  WalletWithBalance,
} from "@/types/domain";

export interface BuildLedgerParams {
  transactionId: string;
  userId: string;
  type: TransactionType;
  amountPaise: number;
  sourceWalletId: string;
  destinationWalletId: string;
  categoryId: string;
  debtId: string;
  adjustmentDirection?: "increase" | "decrease";
  createdAt: string;
  makeId: () => string;
}

/**
 * Generates balanced double-entry-inspired ledger entries for a financial transaction.
 * Guarantees integer paise and centralized accounting semantics.
 */
export function buildLedgerEntriesForTransaction(
  params: BuildLedgerParams
): LedgerEntryRecord[] {
  const amount = assertSafePaise(params.amountPaise, "amountPaise");
  if (amount <= 0) {
    throw new Error("Transaction amount must be greater than zero");
  }

  const entry = (
    accountType: LedgerEntryRecord["account_type"],
    accountId: string,
    signedAmountPaise: number
  ): LedgerEntryRecord => ({
    entry_id: params.makeId(),
    transaction_id: params.transactionId,
    user_id: params.userId,
    account_type: accountType,
    account_id: accountId,
    signed_amount_paise: assertSafePaise(signedAmountPaise, "signedAmountPaise"),
    created_at: params.createdAt,
  });

  switch (params.type) {
    case "income": {
      if (!params.destinationWalletId) throw new Error("Destination wallet is required for income");
      if (!params.categoryId) throw new Error("Category is required for income");
      return [
        entry("wallet", params.destinationWalletId, amount),
        entry("income", params.categoryId, amount),
      ];
    }
    case "expense": {
      if (!params.sourceWalletId) throw new Error("Source wallet is required for expense");
      if (!params.categoryId) throw new Error("Category is required for expense");
      return [
        entry("wallet", params.sourceWalletId, -amount),
        entry("expense", params.categoryId, amount),
      ];
    }
    case "transfer": {
      if (!params.sourceWalletId || !params.destinationWalletId) {
        throw new Error("Source and destination wallets are required for transfer");
      }
      if (params.sourceWalletId === params.destinationWalletId) {
        throw new Error("Source and destination wallets must be different");
      }
      return [
        entry("wallet", params.sourceWalletId, -amount),
        entry("wallet", params.destinationWalletId, amount),
      ];
    }
    case "lend": {
      if (!params.sourceWalletId) throw new Error("Source wallet is required for lending");
      if (!params.debtId) throw new Error("Debt ID is required for lending");
      return [
        entry("wallet", params.sourceWalletId, -amount),
        entry("receivable", params.debtId, amount),
      ];
    }
    case "borrow": {
      if (!params.destinationWalletId) throw new Error("Destination wallet is required for borrowing");
      if (!params.debtId) throw new Error("Debt ID is required for borrowing");
      return [
        entry("wallet", params.destinationWalletId, amount),
        entry("payable", params.debtId, amount),
      ];
    }
    case "repayment_received": {
      if (!params.destinationWalletId) throw new Error("Destination wallet is required for repayment received");
      if (!params.debtId) throw new Error("Debt ID is required for repayment received");
      return [
        entry("wallet", params.destinationWalletId, amount),
        entry("receivable", params.debtId, -amount),
      ];
    }
    case "debt_repayment": {
      if (!params.sourceWalletId) throw new Error("Source wallet is required for debt repayment");
      if (!params.debtId) throw new Error("Debt ID is required for debt repayment");
      return [
        entry("wallet", params.sourceWalletId, -amount),
        entry("payable", params.debtId, -amount),
      ];
    }
    case "refund": {
      if (!params.destinationWalletId) throw new Error("Destination wallet is required for refund");
      const categoryId = params.categoryId || "uncategorized";
      return [
        entry("wallet", params.destinationWalletId, amount),
        entry("expense", categoryId, -amount),
      ];
    }
    case "balance_adjustment": {
      if (params.destinationWalletId && !params.sourceWalletId) {
        return [
          entry("wallet", params.destinationWalletId, amount),
          entry("adjustment", "reconciliation", -amount),
        ];
      }
      if (params.sourceWalletId && !params.destinationWalletId) {
        return [
          entry("wallet", params.sourceWalletId, -amount),
          entry("adjustment", "reconciliation", amount),
        ];
      }
      throw new Error("Balance adjustment requires either source or destination wallet");
    }
  }
}

export function buildReversalLedgerEntries(
  originalEntries: LedgerEntryRecord[],
  reversalTransactionId: string,
  createdAt: string,
  makeId: () => string
): LedgerEntryRecord[] {
  return originalEntries.map((entry) => ({
    entry_id: makeId(),
    transaction_id: reversalTransactionId,
    user_id: entry.user_id,
    account_type: entry.account_type,
    account_id: entry.account_id,
    signed_amount_paise: -entry.signed_amount_paise,
    created_at: createdAt,
  }));
}

/**
 * Computes a wallet's balance strictly from its opening balance and all ledger entries
 * belonging to transactions that occurred at or after `wallet.opening_balance_at`.
 */
export function computeWalletBalancePaise(
  wallet: WalletRecord,
  transactions: TransactionRecord[],
  ledgerEntries: LedgerEntryRecord[]
): number {
  const txMap = new Map<string, TransactionRecord>();
  for (const tx of transactions) {
    txMap.set(tx.transaction_id, tx);
  }

  const openingMs = Date.parse(wallet.opening_balance_at);
  let total = assertSafePaise(wallet.opening_balance_paise, "opening_balance_paise");

  for (const entry of ledgerEntries) {
    if (entry.account_type !== "wallet" || entry.account_id !== wallet.wallet_id) {
      continue;
    }
    const tx = txMap.get(entry.transaction_id);
    if (!tx) continue;
    const occurredMs = Date.parse(tx.occurred_at);
    if (occurredMs < openingMs) {
      // Historical transactions before the opening balance timestamp must not alter active balance.
      continue;
    }
    total += entry.signed_amount_paise;
  }

  return total;
}

export function computeWalletsWithBalances(
  snapshot: DatabaseSnapshot,
  userId: string
): WalletWithBalance[] {
  const userWallets = snapshot.wallets.filter((w) => w.user_id === userId && w.status !== "archived");
  const userTxs = snapshot.transactions.filter((t) => t.user_id === userId);
  const userEntries = snapshot.ledgerEntries.filter((e) => e.user_id === userId);
  const userReconciliations = snapshot.reconciliations.filter((r) => r.user_id === userId);

  return userWallets.map((wallet) => {
    const balance = computeWalletBalancePaise(wallet, userTxs, userEntries);
    const walletRecons = userReconciliations
      .filter((r) => r.wallet_id === wallet.wallet_id)
      .sort((a, b) => Date.parse(b.reconciled_at) - Date.parse(a.reconciled_at));

    return {
      ...wallet,
      current_balance_paise: balance,
      reconciliation_warning: wallet.type !== "cash" && balance < 0,
      last_reconciled_at: walletRecons[0]?.reconciled_at ?? null,
    };
  });
}

/**
 * Validates whether applying new ledger entries would violate cash wallet non-negativity.
 */
export function assertCashWalletNonNegative(
  wallets: WalletRecord[],
  transactions: TransactionRecord[],
  ledgerEntries: LedgerEntryRecord[],
  candidateTx: TransactionRecord,
  candidateEntries: LedgerEntryRecord[]
): void {
  const nextTransactions = [...transactions, candidateTx];
  const nextEntries = [...ledgerEntries, ...candidateEntries];

  for (const entry of candidateEntries) {
    if (entry.account_type !== "wallet") continue;
    const wallet = wallets.find((w) => w.wallet_id === entry.account_id);
    if (!wallet || wallet.type !== "cash") continue;
    const nextBalance = computeWalletBalancePaise(wallet, nextTransactions, nextEntries);
    if (nextBalance < 0) {
      throw new Error(
        `Cash wallet "${wallet.name}" cannot become negative (projected balance would be ₹${(
          nextBalance / 100
        ).toFixed(2)})`
      );
    }
  }
}

export function isDisplayableTransaction(tx: TransactionRecord): boolean {
  return tx.status === "posted" && !tx.reversal_of;
}

export interface PeriodSummary {
  income_paise: number;
  gross_expense_paise: number;
  refund_offset_paise: number;
  net_expense_paise: number;
  total_inflow_paise: number;
  total_outflow_paise: number;
  surplus_paise: number;
}

/**
 * Computes period metrics from posted, non-reversal transactions in [startUtc, endUtc].
 * - Ordinary income/expense excludes transfers, borrowing, lending, repayments, and balance adjustments.
 * - Refunds offset net expenses.
 * - Cash flow inflow/outflow includes borrowing, lending, and repayments, but excludes internal transfers.
 */
export function computePeriodSummary(
  transactions: TransactionRecord[],
  startUtc: string,
  endUtc: string,
  filters?: { walletId?: string; categoryId?: string; type?: TransactionType }
): PeriodSummary {
  const startMs = Date.parse(startUtc);
  const endMs = Date.parse(endUtc);

  let incomePaise = 0;
  let grossExpensePaise = 0;
  let refundOffsetPaise = 0;
  let totalInflowPaise = 0;
  let totalOutflowPaise = 0;

  for (const tx of transactions) {
    if (!isDisplayableTransaction(tx)) continue;
    const ms = Date.parse(tx.occurred_at);
    if (ms < startMs || ms > endMs) continue;

    if (filters?.walletId) {
      if (
        tx.source_wallet_id !== filters.walletId &&
        tx.destination_wallet_id !== filters.walletId
      ) {
        continue;
      }
    }
    if (filters?.categoryId && tx.category_id !== filters.categoryId) {
      continue;
    }
    if (filters?.type && tx.type !== filters.type) {
      continue;
    }

    switch (tx.type) {
      case "income":
        incomePaise += tx.amount_paise;
        totalInflowPaise += tx.amount_paise;
        break;
      case "expense":
        grossExpensePaise += tx.amount_paise;
        totalOutflowPaise += tx.amount_paise;
        break;
      case "refund":
        refundOffsetPaise += tx.amount_paise;
        totalInflowPaise += tx.amount_paise;
        break;
      case "borrow":
      case "repayment_received":
        totalInflowPaise += tx.amount_paise;
        break;
      case "lend":
      case "debt_repayment":
        totalOutflowPaise += tx.amount_paise;
        break;
      case "transfer":
      case "balance_adjustment":
        // Internal transfers and reconciliations never inflate income, expense, or consolidated cash flow.
        break;
    }
  }

  const netExpensePaise = Math.max(0, grossExpensePaise - refundOffsetPaise);
  return {
    income_paise: incomePaise,
    gross_expense_paise: grossExpensePaise,
    refund_offset_paise: refundOffsetPaise,
    net_expense_paise: netExpensePaise,
    total_inflow_paise: totalInflowPaise,
    total_outflow_paise: totalOutflowPaise,
    surplus_paise: incomePaise - netExpensePaise,
  };
}

export function buildNewTransactionRecord(input: {
  transactionId: string;
  userId: string;
  operationId: string;
  type: TransactionType;
  amountPaise: number;
  sourceWalletId?: string;
  destinationWalletId?: string;
  categoryId?: string;
  contactId?: string;
  debtId?: string;
  paymentMethod?: PaymentMethod;
  merchant?: string;
  note?: string;
  occurredAt: string;
  source: TransactionSource;
  externalReference?: string;
  importBatchId?: string;
  reversalOf?: string;
  createdAt: string;
}): TransactionRecord {
  return {
    transaction_id: input.transactionId,
    user_id: input.userId,
    operation_id: input.operationId,
    type: input.type,
    amount_paise: assertSafePaise(input.amountPaise, "amountPaise"),
    source_wallet_id: input.sourceWalletId ?? "",
    destination_wallet_id: input.destinationWalletId ?? "",
    category_id: input.categoryId ?? "",
    contact_id: input.contactId ?? "",
    debt_id: input.debtId ?? "",
    payment_method: input.paymentMethod ?? "gpay",
    merchant: input.merchant ?? "",
    note: input.note ?? "",
    occurred_at: input.occurredAt,
    source: input.source,
    external_reference: input.externalReference ?? "",
    import_batch_id: input.importBatchId ?? "",
    status: "posted",
    reversal_of: input.reversalOf ?? "",
    created_at: input.createdAt,
  };
}
