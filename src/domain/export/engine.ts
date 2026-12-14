import {
  computePeriodSummary,
  isDisplayableTransaction,
} from "@/domain/finance/engine";
import { isSavingsWallet } from "@/domain/savings/engine";
import { toSafeCsvCell } from "@/lib/security/sanitize";
import {
  formatIstDate,
  formatIstDateTime,
  getExportPresetRangeUtc,
  getIstDateKey,
  getIstDayRangeUtc,
  isValidIstDateKey,
  type ExportDatePreset,
} from "@/lib/utils/dates";
import { formatPaiseForInput } from "@/lib/utils/money";
import type {
  CategoryRecord,
  ContactRecord,
  DatabaseSnapshot,
  PaymentMethod,
  TransactionRecord,
  TransactionSource,
  TransactionType,
  WalletRecord,
} from "@/types/domain";

export interface ExportFilterInput {
  format?: "csv" | "pdf";
  preset?: ExportDatePreset;
  startDate?: string; // YYYY-MM-DD (IST)
  endDate?: string; // YYYY-MM-DD (IST)
  startUtc?: string; // Optional direct UTC ISO (when mirrored from Activity)
  endUtc?: string;
  walletId?: string;
  categoryId?: string;
  type?: TransactionType | "";
  paymentMethod?: PaymentMethod | "";
  contactId?: string;
  source?: TransactionSource | "";
  q?: string;
  status?: "all" | "posted" | "voided";
  includeVoided?: boolean;
  hasExplicitParams?: boolean;
}

export interface ExportCategoryBreakdownItem {
  category_id: string;
  name: string;
  amount_paise: number;
  percentage: number;
}

export interface ExportStatementSummary {
  total_income_paise: number;
  gross_expense_paise: number;
  refund_offset_paise: number;
  net_expense_paise: number;
  savings_deposits_paise: number;
  savings_withdrawals_paise: number;
  net_savings_contribution_paise: number;
  lending_paise: number;
  borrowing_paise: number;
  repayment_received_paise: number;
  debt_repayment_paise: number;
  internal_transfer_count: number;
  internal_transfer_volume_paise: number;
  opening_balance_paise: number | null;
  closing_balance_paise: number | null;
  posted_count: number;
  voided_or_reversal_count: number;
}

export interface PreparedStatementExport {
  format: "csv" | "pdf";
  filename: string;
  periodLabel: string;
  startDateKey: string | null;
  endDateKey: string | null;
  generatedAtIst: string;
  userDisplayName: string;
  activeFilterLabels: string[];
  isFilteredSubset: boolean;
  transactions: TransactionRecord[];
  walletMap: Map<string, string>;
  categoryMap: Map<string, string>;
  contactMap: Map<string, string>;
  categoryBreakdown: ExportCategoryBreakdownItem[];
  summary: ExportStatementSummary;
}

export class ExportValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ExportValidationError";
  }
}

export const EXPORT_CSV_HEADERS = [
  "Transaction ID",
  "Date (IST)",
  "Type",
  "Amount (INR)",
  "Source Wallet",
  "Destination Wallet",
  "Category",
  "Person",
  "Merchant",
  "Payment Method",
  "Note",
  "Source",
  "External Reference",
  "Status",
];

function computeLedgerBalanceAtMs(
  wallets: WalletRecord[],
  transactions: TransactionRecord[],
  ledgerEntries: DatabaseSnapshot["ledgerEntries"],
  cutoffMs: number,
  inclusive: boolean
): number {
  const txMap = new Map(transactions.map((t) => [t.transaction_id, t]));
  const walletIds = new Set(wallets.map((w) => w.wallet_id));

  let total = 0;
  for (const w of wallets) {
    const openingMs = Date.parse(w.opening_balance_at);
    if (inclusive ? openingMs <= cutoffMs : openingMs < cutoffMs) {
      total += w.opening_balance_paise;
    }
  }

  for (const entry of ledgerEntries) {
    if (entry.account_type !== "wallet" || !walletIds.has(entry.account_id)) {
      continue;
    }
    const tx = txMap.get(entry.transaction_id);
    if (!tx) continue;
    const txMs = Date.parse(tx.occurred_at);
    const w = wallets.find((item) => item.wallet_id === entry.account_id);
    if (!w) continue;
    const openingMs = Date.parse(w.opening_balance_at);
    if (txMs < openingMs) continue;
    if (inclusive ? txMs <= cutoffMs : txMs < cutoffMs) {
      total += entry.signed_amount_paise;
    }
  }
  return total;
}

export function buildExportFilename(params: {
  format: "csv" | "pdf";
  startDateKey: string | null;
  endDateKey: string | null;
  hasExplicitParams?: boolean;
}): string {
  const ext = params.format;
  if (!params.hasExplicitParams && ext === "csv") {
    return "traco-ledger-export.csv";
  }
  if (params.startDateKey && params.endDateKey) {
    return `Traco_Activity_${params.startDateKey}_to_${params.endDateKey}.${ext}`;
  }
  if (params.startDateKey) {
    return `Traco_Activity_from_${params.startDateKey}.${ext}`;
  }
  if (params.endDateKey) {
    return `Traco_Activity_until_${params.endDateKey}.${ext}`;
  }
  return `Traco_Activity_All_Time.${ext}`;
}

export function prepareTransactionExport(params: {
  snapshot: DatabaseSnapshot;
  userId: string;
  userDisplayName: string;
  input: ExportFilterInput;
  referenceDate?: Date;
}): PreparedStatementExport {
  const { snapshot, userId, userDisplayName, input } = params;
  const refDate = params.referenceDate ?? new Date();
  const format = input.format === "pdf" ? "pdf" : "csv";

  let startUtc: string | null = null;
  let endUtc: string | null = null;
  let startDateKey: string | null = null;
  let endDateKey: string | null = null;

  if (input.preset && input.preset !== "custom" && input.preset !== "all_time") {
    const resolved = getExportPresetRangeUtc(input.preset, refDate);
    startUtc = resolved.startUtc;
    endUtc = resolved.endUtc;
    startDateKey = resolved.startDateKey;
    endDateKey = resolved.endDateKey;
  } else if (input.startDate || input.endDate) {
    if (input.startDate && !isValidIstDateKey(input.startDate)) {
      throw new ExportValidationError(`Invalid start date "${input.startDate}". Expected YYYY-MM-DD.`);
    }
    if (input.endDate && !isValidIstDateKey(input.endDate)) {
      throw new ExportValidationError(`Invalid end date "${input.endDate}". Expected YYYY-MM-DD.`);
    }
    if (input.startDate && input.endDate && input.startDate > input.endDate) {
      throw new ExportValidationError("Start date cannot be after end date.");
    }
    if (input.startDate) {
      startDateKey = input.startDate;
      startUtc = getIstDayRangeUtc(input.startDate).startUtc;
    }
    if (input.endDate) {
      endDateKey = input.endDate;
      endUtc = getIstDayRangeUtc(input.endDate).endUtc;
    }
  } else if (input.startUtc || input.endUtc) {
    if (input.startUtc) {
      const ms = Date.parse(input.startUtc);
      if (Number.isNaN(ms)) throw new ExportValidationError("Invalid start timestamp.");
      startUtc = input.startUtc;
      startDateKey = getIstDateKey(input.startUtc);
    }
    if (input.endUtc) {
      const ms = Date.parse(input.endUtc);
      if (Number.isNaN(ms)) throw new ExportValidationError("Invalid end timestamp.");
      endUtc = input.endUtc;
      endDateKey = getIstDateKey(input.endUtc);
    }
    if (startUtc && endUtc && Date.parse(startUtc) > Date.parse(endUtc)) {
      throw new ExportValidationError("Start date cannot be after end date.");
    }
  }

  const startMs = startUtc ? Date.parse(startUtc) : null;
  const endMs = endUtc ? Date.parse(endUtc) : null;

  const userWallets = snapshot.wallets.filter(
    (w) => w.user_id === userId && w.status !== "archived"
  );
  const userCategories = snapshot.categories.filter((c) => c.user_id === userId);
  const userContacts = snapshot.contacts.filter((c) => c.user_id === userId);
  const userTxs = snapshot.transactions.filter((t) => t.user_id === userId);
  const userEntries = snapshot.ledgerEntries.filter((e) => e.user_id === userId);

  const walletMap = new Map<string, string>(
    snapshot.wallets
      .filter((w) => w.user_id === userId)
      .map((w) => [w.wallet_id, w.name])
  );
  const categoryMap = new Map<string, string>(
    userCategories.map((c: CategoryRecord) => [c.category_id, c.name])
  );
  const contactMap = new Map<string, string>(
    userContacts.map((c: ContactRecord) => [c.contact_id, c.name])
  );

  const savingsIds = new Set(
    userWallets.filter(isSavingsWallet).map((w) => w.wallet_id)
  );

  const includeVoided = Boolean(input.includeVoided) || input.status === "voided";
  const statusFilter = input.status ?? "all";
  const qNorm = input.q?.trim().toLowerCase() ?? "";

  const matched = userTxs
    .filter((tx) => {
      const isVoidedOrReversal = tx.status === "voided" || Boolean(tx.reversal_of);

      if (statusFilter === "posted" && isVoidedOrReversal) return false;
      if (statusFilter === "voided" && !isVoidedOrReversal) return false;
      if (statusFilter === "all" && !includeVoided && !isDisplayableTransaction(tx)) {
        return false;
      }

      if (
        input.walletId &&
        tx.source_wallet_id !== input.walletId &&
        tx.destination_wallet_id !== input.walletId
      ) {
        return false;
      }
      if (input.categoryId && tx.category_id !== input.categoryId) return false;
      if (input.type && tx.type !== input.type) return false;
      if (input.paymentMethod && tx.payment_method !== input.paymentMethod) {
        return false;
      }
      if (input.contactId && tx.contact_id !== input.contactId) return false;
      if (input.source && tx.source !== input.source) return false;

      const occurredMs = Date.parse(tx.occurred_at);
      if (startMs !== null && occurredMs < startMs) return false;
      if (endMs !== null && occurredMs > endMs) return false;

      if (qNorm) {
        const hay = `${tx.merchant} ${tx.note} ${tx.external_reference} ${tx.type}`.toLowerCase();
        if (!hay.includes(qNorm)) return false;
      }

      return true;
    })
    .sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at));

  // Financial summaries MUST strictly aggregate posted, non-reversal records only.
  const postedMatched = matched.filter(isDisplayableTransaction);
  const voidedOrReversalCount = matched.length - postedMatched.length;

  const minMs = postedMatched.length
    ? Math.min(...postedMatched.map((t) => Date.parse(t.occurred_at)))
    : 0;
  const maxMs = postedMatched.length
    ? Math.max(...postedMatched.map((t) => Date.parse(t.occurred_at)))
    : Date.now();

  const summaryStartUtc = startUtc ?? new Date(minMs).toISOString();
  const summaryEndUtc = endUtc ?? new Date(maxMs).toISOString();

  const periodSummary = computePeriodSummary(
    postedMatched,
    summaryStartUtc,
    summaryEndUtc
  );

  let savingsDepositsPaise = 0;
  let savingsWithdrawalsPaise = 0;
  let lendingPaise = 0;
  let borrowingPaise = 0;
  let repaymentReceivedPaise = 0;
  let debtRepaymentPaise = 0;
  let internalTransferCount = 0;
  let internalTransferVolumePaise = 0;

  const catTotals = new Map<string, number>();

  for (const tx of postedMatched) {
    if (tx.type === "transfer") {
      internalTransferCount += 1;
      internalTransferVolumePaise += tx.amount_paise;
      const srcSavings = savingsIds.has(tx.source_wallet_id);
      const dstSavings = savingsIds.has(tx.destination_wallet_id);
      if (!srcSavings && dstSavings) {
        savingsDepositsPaise += tx.amount_paise;
      } else if (srcSavings && !dstSavings) {
        savingsWithdrawalsPaise += tx.amount_paise;
      }
    } else if (tx.type === "expense") {
      if (savingsIds.has(tx.source_wallet_id)) {
        savingsWithdrawalsPaise += tx.amount_paise;
      }
      const catId = tx.category_id || "uncategorized";
      catTotals.set(catId, (catTotals.get(catId) ?? 0) + tx.amount_paise);
    } else if (tx.type === "refund") {
      const catId = tx.category_id || "uncategorized";
      catTotals.set(catId, (catTotals.get(catId) ?? 0) - tx.amount_paise);
    } else if (tx.type === "lend") {
      lendingPaise += tx.amount_paise;
    } else if (tx.type === "borrow") {
      borrowingPaise += tx.amount_paise;
    } else if (tx.type === "repayment_received") {
      repaymentReceivedPaise += tx.amount_paise;
    } else if (tx.type === "debt_repayment") {
      debtRepaymentPaise += tx.amount_paise;
    }
  }

  const positiveCatSum = Array.from(catTotals.values()).reduce(
    (sum, v) => (v > 0 ? sum + v : sum),
    0
  );
  const categoryBreakdown: ExportCategoryBreakdownItem[] = Array.from(catTotals.entries())
    .filter(([, amt]) => amt > 0)
    .map(([categoryId, amt]) => ({
      category_id: categoryId,
      name: categoryMap.get(categoryId) ?? "Uncategorized",
      amount_paise: amt,
      percentage:
        positiveCatSum > 0 ? Math.round((amt * 100) / positiveCatSum) : 0,
    }))
    .sort((a, b) => b.amount_paise - a.amount_paise);

  const nonBalanceFilterLabels: string[] = [];
  if (input.walletId) {
    nonBalanceFilterLabels.push(`Wallet: ${walletMap.get(input.walletId) ?? input.walletId}`);
  }
  if (input.categoryId) {
    nonBalanceFilterLabels.push(
      `Category: ${categoryMap.get(input.categoryId) ?? input.categoryId}`
    );
  }
  if (input.type) nonBalanceFilterLabels.push(`Type: ${input.type}`);
  if (input.paymentMethod) nonBalanceFilterLabels.push(`Method: ${input.paymentMethod}`);
  if (input.contactId) {
    nonBalanceFilterLabels.push(
      `Person: ${contactMap.get(input.contactId) ?? input.contactId}`
    );
  }
  if (input.source) nonBalanceFilterLabels.push(`Source: ${input.source}`);
  if (qNorm) nonBalanceFilterLabels.push(`Search: "${input.q?.trim()}"`);
  if (includeVoided) nonBalanceFilterLabels.push("Includes undone/reversed audit entries");

  // Subset filters (category, type, method, contact, source, query) do not form a complete wallet ledger stream
  const hasNarrowingSubtypeFilter = Boolean(
    input.categoryId ||
      input.type ||
      input.paymentMethod ||
      input.contactId ||
      input.source ||
      qNorm ||
      statusFilter === "voided"
  );

  let openingBalancePaise: number | null = null;
  let closingBalancePaise: number | null = null;
  if (!hasNarrowingSubtypeFilter) {
    const scopeWallets = input.walletId
      ? userWallets.filter((w) => w.wallet_id === input.walletId)
      : userWallets;
    if (scopeWallets.length > 0) {
      openingBalancePaise =
        startMs !== null
          ? computeLedgerBalanceAtMs(scopeWallets, userTxs, userEntries, startMs, false)
          : scopeWallets.reduce((s, w) => s + w.opening_balance_paise, 0);
      closingBalancePaise = computeLedgerBalanceAtMs(
        scopeWallets,
        userTxs,
        userEntries,
        endMs ?? refDate.getTime(),
        true
      );
    }
  }

  const periodLabel =
    startDateKey && endDateKey
      ? `${formatIstDate(getIstDayRangeUtc(startDateKey).startUtc)} to ${formatIstDate(
          getIstDayRangeUtc(endDateKey).endUtc
        )} (IST)`
      : startDateKey
      ? `From ${formatIstDate(getIstDayRangeUtc(startDateKey).startUtc)} (IST)`
      : endDateKey
      ? `Up to ${formatIstDate(getIstDayRangeUtc(endDateKey).endUtc)} (IST)`
      : "All recorded activity (IST)";

  return {
    format,
    filename: buildExportFilename({
      format,
      startDateKey,
      endDateKey,
      hasExplicitParams: input.hasExplicitParams,
    }),
    periodLabel,
    startDateKey,
    endDateKey,
    generatedAtIst: formatIstDateTime(refDate.toISOString()),
    userDisplayName,
    activeFilterLabels: nonBalanceFilterLabels,
    isFilteredSubset: hasNarrowingSubtypeFilter || Boolean(input.walletId),
    transactions: matched,
    walletMap,
    categoryMap,
    contactMap,
    categoryBreakdown,
    summary: {
      total_income_paise: periodSummary.income_paise,
      gross_expense_paise: periodSummary.gross_expense_paise,
      refund_offset_paise: periodSummary.refund_offset_paise,
      net_expense_paise: periodSummary.net_expense_paise,
      savings_deposits_paise: savingsDepositsPaise,
      savings_withdrawals_paise: savingsWithdrawalsPaise,
      net_savings_contribution_paise: savingsDepositsPaise - savingsWithdrawalsPaise,
      lending_paise: lendingPaise,
      borrowing_paise: borrowingPaise,
      repayment_received_paise: repaymentReceivedPaise,
      debt_repayment_paise: debtRepaymentPaise,
      internal_transfer_count: internalTransferCount,
      internal_transfer_volume_paise: internalTransferVolumePaise,
      opening_balance_paise: openingBalancePaise,
      closing_balance_paise: closingBalancePaise,
      posted_count: postedMatched.length,
      voided_or_reversal_count: voidedOrReversalCount,
    },
  };
}

export function generateExportCsv(prepared: PreparedStatementExport): string {
  const rows = prepared.transactions.map((t) =>
    [
      t.transaction_id,
      formatIstDateTime(t.occurred_at),
      t.type,
      formatPaiseForInput(t.amount_paise),
      prepared.walletMap.get(t.source_wallet_id) ?? "",
      prepared.walletMap.get(t.destination_wallet_id) ?? "",
      prepared.categoryMap.get(t.category_id) ?? "",
      prepared.contactMap.get(t.contact_id) ?? "",
      t.merchant,
      t.payment_method,
      t.note,
      t.source,
      t.external_reference,
      t.reversal_of ? "reversal" : t.status,
    ]
      .map(toSafeCsvCell)
      .join(",")
  );

  return [EXPORT_CSV_HEADERS.map(toSafeCsvCell).join(","), ...rows].join("\r\n");
}
