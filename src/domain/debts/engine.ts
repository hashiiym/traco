import type {
  ContactSummary,
  DatabaseSnapshot,
  DebtRecord,
  DebtStatus,
  DebtWithBalance,
} from "@/types/domain";

/**
 * Derives repaid and outstanding amounts for a debt from posted settlement transactions.
 * Reversed/voided settlements do not reduce the debt balance.
 */
export function computeDebtWithBalance(
  debt: DebtRecord,
  snapshot: DatabaseSnapshot
): DebtWithBalance {
  const postedTxIds = new Set(
    snapshot.transactions
      .filter((t) => t.user_id === debt.user_id && t.status === "posted" && !t.reversal_of)
      .map((t) => t.transaction_id)
  );

  // If the debt itself was opened by a transaction that has since been voided, outstanding is 0.
  if (
    debt.status === "voided" ||
    (debt.opening_transaction_id !== "onboarding" && !postedTxIds.has(debt.opening_transaction_id))
  ) {
    return {
      ...debt,
      status: "voided",
      repaid_paise: 0,
      outstanding_paise: 0,
    };
  }

  let repaidPaise = 0;
  for (const settlement of snapshot.settlements) {
    if (settlement.user_id !== debt.user_id || settlement.debt_id !== debt.debt_id) {
      continue;
    }
    if (!postedTxIds.has(settlement.transaction_id)) {
      continue;
    }
    repaidPaise += settlement.amount_paise;
  }

  const outstandingPaise = Math.max(0, debt.original_amount_paise - repaidPaise);
  const derivedStatus: DebtStatus =
    outstandingPaise === 0
      ? "settled"
      : repaidPaise > 0
      ? "partial"
      : "open";

  return {
    ...debt,
    status: derivedStatus,
    repaid_paise: repaidPaise,
    outstanding_paise: outstandingPaise,
  };
}

export function computeContactSummaries(
  snapshot: DatabaseSnapshot,
  userId: string
): ContactSummary[] {
  const contacts = snapshot.contacts.filter(
    (c) => c.user_id === userId && c.status !== "archived"
  );
  const userDebts = snapshot.debts.filter((d) => d.user_id === userId);

  return contacts.map((contact) => {
    const debts = userDebts
      .filter((d) => d.contact_id === contact.contact_id)
      .map((d) => computeDebtWithBalance(d, snapshot))
      .filter((d) => d.status !== "voided");

    let totalLentPaise = 0;
    let totalBorrowedPaise = 0;
    let outstandingReceivablePaise = 0;
    let outstandingPayablePaise = 0;

    for (const debt of debts) {
      if (debt.direction === "lent") {
        totalLentPaise += debt.original_amount_paise;
        outstandingReceivablePaise += debt.outstanding_paise;
      } else {
        totalBorrowedPaise += debt.original_amount_paise;
        outstandingPayablePaise += debt.outstanding_paise;
      }
    }

    return {
      ...contact,
      total_lent_paise: totalLentPaise,
      total_borrowed_paise: totalBorrowedPaise,
      outstanding_receivable_paise: outstandingReceivablePaise,
      outstanding_payable_paise: outstandingPayablePaise,
      net_paise: outstandingReceivablePaise - outstandingPayablePaise,
      debts,
    };
  });
}

export function computeTotalDebtPosition(
  snapshot: DatabaseSnapshot,
  userId: string
): {
  total_receivable_paise: number;
  total_payable_paise: number;
} {
  const summaries = computeContactSummaries(snapshot, userId);
  let totalReceivable = 0;
  let totalPayable = 0;
  for (const s of summaries) {
    totalReceivable += s.outstanding_receivable_paise;
    totalPayable += s.outstanding_payable_paise;
  }
  return {
    total_receivable_paise: totalReceivable,
    total_payable_paise: totalPayable,
  };
}
