import {
  ArrowLeftRight,
  Award,
  Briefcase,
  Film,
  Gift,
  GraduationCap,
  HandCoins,
  HeartPulse,
  Home,
  Layers,
  PlusCircle,
  RefreshCw,
  Repeat,
  RotateCcw,
  ShoppingBag,
  ShoppingBasket,
  Sparkles,
  Train,
  Utensils,
  Wallet,
  Wifi,
  type LucideIcon,
} from "lucide-react";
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

const ICON_BY_NAME: Record<string, LucideIcon> = {
  Utensils,
  Home,
  ShoppingBasket,
  Train,
  GraduationCap,
  ShoppingBag,
  Film,
  Wifi,
  HeartPulse,
  Repeat,
  Sparkles,
  Layers,
  Wallet,
  Award,
  Briefcase,
  Gift,
  PlusCircle,
};

export function getTransactionIcon(
  tx: TransactionRecord,
  categoryIconName?: string
): LucideIcon {
  if (tx.type === "transfer") return ArrowLeftRight;
  if (
    tx.type === "lend" ||
    tx.type === "borrow" ||
    tx.type === "repayment_received" ||
    tx.type === "debt_repayment"
  ) {
    return HandCoins;
  }
  if (tx.type === "refund") return RotateCcw;
  if (tx.type === "balance_adjustment") return RefreshCw;
  if (categoryIconName && ICON_BY_NAME[categoryIconName]) {
    return ICON_BY_NAME[categoryIconName];
  }
  return Layers;
}
