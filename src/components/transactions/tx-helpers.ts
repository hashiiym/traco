import type { TransactionRecord, TransactionType } from "@/types/domain";

export const TRANSACTION_TYPE_LABELS: Record<TransactionType, string> = {
  income: "Income",
  expense: "Expense",
  transfer: "Transfer",
  lend: "Money lent",
  borrow: "Money borrowed",
  repayment_received: "Repayment received",
  debt_repayment: "Debt repaid",
  refund: "Expense refund",
  balance_adjustment: "Balance adjustment",
};

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash: "Cash",
  gpay: "Google Pay",
  upi: "UPI",
  bank_transfer: "Bank transfer",
  card: "Card",
  other: "Other",
};

export function isCreditDirection(tx: TransactionRecord): boolean {
  switch (tx.type) {
    case "income":
    case "borrow":
    case "repayment_received":
    case "refund":
      return true;
    case "balance_adjustment":
      return Boolean(tx.destination_wallet_id);
    default:
      return false;
  }
}

export function isDebitDirection(tx: TransactionRecord): boolean {
  switch (tx.type) {
    case "expense":
    case "lend":
    case "debt_repayment":
      return true;
    case "balance_adjustment":
      return Boolean(tx.source_wallet_id);
    default:
      return false;
  }
}
