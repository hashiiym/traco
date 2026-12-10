import { normalizeMerchantKey } from "@/lib/security/sanitize";
import { getIstDateKey } from "@/lib/utils/dates";
import type { TransactionRecord } from "@/types/domain";

export type DuplicateStatus =
  | "unique"
  | "exact_duplicate"
  | "possible_manual_match"
  | "possible_duplicate";

export interface DuplicateMatchResult {
  status: DuplicateStatus;
  matched_transaction_id: string | null;
  reason: string;
}

function getTxDirection(tx: TransactionRecord): "debit" | "credit" | "transfer" {
  switch (tx.type) {
    case "expense":
    case "lend":
    case "debt_repayment":
      return "debit";
    case "income":
    case "borrow":
    case "repayment_received":
    case "refund":
      return "credit";
    case "transfer":
    case "balance_adjustment":
      return "transfer";
  }
}

function isSameDirection(
  candidateDir: "debit" | "credit",
  tx: TransactionRecord
): boolean {
  const txDir = getTxDirection(tx);
  if (txDir === "transfer") return true;
  return txDir === candidateDir;
}

/**
 * Evaluates a normalized import candidate against existing posted transactions.
 * - Exact external_reference matches -> exact_duplicate.
 * - Two payments of the same amount on the same day are NOT marked duplicate if merchants differ and no ref collides.
 * - Matching manual entries (same amount, direction, IST date, and similar/empty merchant) -> possible_manual_match.
 */
export function detectDuplicateCandidate(
  candidate: {
    occurred_at: string;
    amount_paise: number;
    direction: "debit" | "credit";
    merchant: string;
    external_reference: string;
    wallet_id?: string;
  },
  existingTransactions: TransactionRecord[]
): DuplicateMatchResult {
  const activeTxs = existingTransactions.filter(
    (tx) => tx.status === "posted" && !tx.reversal_of
  );

  // 1. Exact external reference match
  const trimmedRef = candidate.external_reference.trim();
  if (trimmedRef) {
    const exact = activeTxs.find(
      (tx) =>
        tx.external_reference.trim() !== "" &&
        tx.external_reference.trim().toLowerCase() === trimmedRef.toLowerCase() &&
        tx.amount_paise === candidate.amount_paise
    );
    if (exact) {
      return {
        status: "exact_duplicate",
        matched_transaction_id: exact.transaction_id,
        reason: `Matches existing UPI reference ${trimmedRef}`,
      };
    }
  }

  const candidateDay = getIstDateKey(candidate.occurred_at);
  const candidateMerchant = normalizeMerchantKey(candidate.merchant);

  // 2. Check similar records on the same IST day with same amount and direction
  for (const tx of activeTxs) {
    if (tx.amount_paise !== candidate.amount_paise) continue;
    if (!isSameDirection(candidate.direction, tx)) continue;

    const txDay = getIstDateKey(tx.occurred_at);
    if (txDay !== candidateDay) continue;

    // If wallet is specified on both and they differ (and not a transfer), don't treat as duplicate
    if (candidate.wallet_id) {
      const txWallet =
        candidate.direction === "debit" ? tx.source_wallet_id : tx.destination_wallet_id;
      if (txWallet && txWallet !== candidate.wallet_id) {
        continue;
      }
    }

    const txMerchant = normalizeMerchantKey(tx.merchant);
    const merchantsSimilar =
      candidateMerchant !== "" &&
      txMerchant !== "" &&
      (candidateMerchant === txMerchant ||
        candidateMerchant.includes(txMerchant) ||
        txMerchant.includes(candidateMerchant));

    if (tx.source === "manual" && (merchantsSimilar || txMerchant === "")) {
      return {
        status: "possible_manual_match",
        matched_transaction_id: tx.transaction_id,
        reason: "Matches a manual entry with the same amount and date",
      };
    }

    if (merchantsSimilar) {
      return {
        status: "possible_duplicate",
        matched_transaction_id: tx.transaction_id,
        reason: "Same amount, date, direction, and merchant as an existing record",
      };
    }
  }

  return {
    status: "unique",
    matched_transaction_id: null,
    reason: "",
  };
}
