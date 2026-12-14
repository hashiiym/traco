import { describe, expect, it } from "vitest";
import { computeContactSummaries, computeDebtWithBalance } from "@/domain/debts/engine";
import { computeBudgetUtilizations, computeSafeToSpendEstimatePaise } from "@/domain/budgets/engine";
import type { DatabaseSnapshot } from "@/types/domain";

function emptySnapshot(): DatabaseSnapshot {
  return {
    users: [],
    wallets: [],
    transactions: [],
    ledgerEntries: [],
    contacts: [],
    debts: [],
    settlements: [],
    categories: [
      {
        category_id: "cat_food",
        user_id: "u_1",
        name: "Food and dining",
        type: "expense",
        icon: "Utensils",
        colour: "#202123",
        status: "active",
      },
    ],
    budgets: [],
    importBatches: [],
    merchantRules: [],
    reconciliations: [],
    auditLogs: [],
    settings: [],
    savingsTargets: [],
    savingsGoals: [],
    goalAllocations: [],
    wishlist: [],
  };
}

describe("debt engine (partial settlements & non-offsetting)", () => {
  it("tracks partial repayments accurately (500 - 150 - 100 = 250)", () => {
    const snap = emptySnapshot();
    snap.contacts.push({
      contact_id: "c_1",
      user_id: "u_1",
      name: "Aarav",
      nickname: "",
      note: "",
      status: "active",
      created_at: "2026-12-01T00:00:00.000Z",
    });
    snap.debts.push({
      debt_id: "d_1",
      user_id: "u_1",
      contact_id: "c_1",
      direction: "lent",
      original_amount_paise: 50000,
      opening_transaction_id: "tx_lend",
      due_at: "",
      created_at: "2026-12-01T00:00:00.000Z",
      status: "open",
    });
    snap.transactions.push(
      {
        transaction_id: "tx_lend",
        user_id: "u_1",
        operation_id: "op_1",
        type: "lend",
        amount_paise: 50000,
        source_wallet_id: "w_bank",
        destination_wallet_id: "",
        category_id: "",
        contact_id: "c_1",
        debt_id: "d_1",
        payment_method: "gpay",
        merchant: "Aarav",
        note: "",
        occurred_at: "2026-12-01T10:00:00.000Z",
        source: "manual",
        external_reference: "",
        import_batch_id: "",
        status: "posted",
        reversal_of: "",
        created_at: "2026-12-01T10:00:00.000Z",
      },
      {
        transaction_id: "tx_rep_1",
        user_id: "u_1",
        operation_id: "op_2",
        type: "repayment_received",
        amount_paise: 15000,
        source_wallet_id: "",
        destination_wallet_id: "w_bank",
        category_id: "",
        contact_id: "c_1",
        debt_id: "d_1",
        payment_method: "gpay",
        merchant: "Aarav",
        note: "",
        occurred_at: "2026-12-02T10:00:00.000Z",
        source: "manual",
        external_reference: "",
        import_batch_id: "",
        status: "posted",
        reversal_of: "",
        created_at: "2026-12-02T10:00:00.000Z",
      },
      {
        transaction_id: "tx_rep_2",
        user_id: "u_1",
        operation_id: "op_3",
        type: "repayment_received",
        amount_paise: 10000,
        source_wallet_id: "",
        destination_wallet_id: "w_bank",
        category_id: "",
        contact_id: "c_1",
        debt_id: "d_1",
        payment_method: "gpay",
        merchant: "Aarav",
        note: "",
        occurred_at: "2026-12-03T10:00:00.000Z",
        source: "manual",
        external_reference: "",
        import_batch_id: "",
        status: "posted",
        reversal_of: "",
        created_at: "2026-12-03T10:00:00.000Z",
      }
    );
    snap.settlements.push(
      {
        settlement_id: "s_1",
        user_id: "u_1",
        debt_id: "d_1",
        transaction_id: "tx_rep_1",
        amount_paise: 15000,
        settled_at: "2026-12-02T10:00:00.000Z",
      },
      {
        settlement_id: "s_2",
        user_id: "u_1",
        debt_id: "d_1",
        transaction_id: "tx_rep_2",
        amount_paise: 10000,
        settled_at: "2026-12-03T10:00:00.000Z",
      }
    );

    const debtBal = computeDebtWithBalance(snap.debts[0], snap);
    expect(debtBal.repaid_paise).toBe(25000);
    expect(debtBal.outstanding_paise).toBe(25000);
    expect(debtBal.status).toBe("partial");

    // Also add a separate borrowed debt and verify receivables & payables are kept separate
    snap.debts.push({
      debt_id: "d_2",
      user_id: "u_1",
      contact_id: "c_1",
      direction: "borrowed",
      original_amount_paise: 10000,
      opening_transaction_id: "onboarding",
      due_at: "",
      created_at: "2026-12-01T00:00:00.000Z",
      status: "open",
    });

    const summaries = computeContactSummaries(snap, "u_1");
    expect(summaries[0].outstanding_receivable_paise).toBe(25000);
    expect(summaries[0].outstanding_payable_paise).toBe(10000);
  });
});

describe("budgets engine", () => {
  it("excludes transfers, lending, and borrowing from monthly expense budgets", () => {
    const snap = emptySnapshot();
    snap.budgets.push({
      budget_id: "b_overall",
      user_id: "u_1",
      category_id: "overall",
      month: "2026-12",
      limit_paise: 500000,
      created_at: "2026-12-01T00:00:00.000Z",
    });
    snap.transactions.push(
      {
        transaction_id: "tx_1",
        user_id: "u_1",
        operation_id: "op_1",
        type: "expense",
        amount_paise: 120000,
        source_wallet_id: "w_bank",
        destination_wallet_id: "",
        category_id: "cat_food",
        contact_id: "",
        debt_id: "",
        payment_method: "gpay",
        merchant: "Mess",
        note: "",
        occurred_at: "2026-12-05T10:00:00.000Z",
        source: "manual",
        external_reference: "",
        import_batch_id: "",
        status: "posted",
        reversal_of: "",
        created_at: "2026-12-05T10:00:00.000Z",
      },
      {
        transaction_id: "tx_2",
        user_id: "u_1",
        operation_id: "op_2",
        type: "lend",
        amount_paise: 200000,
        source_wallet_id: "w_bank",
        destination_wallet_id: "",
        category_id: "",
        contact_id: "c_1",
        debt_id: "d_1",
        payment_method: "gpay",
        merchant: "Friend",
        note: "",
        occurred_at: "2026-12-06T10:00:00.000Z",
        source: "manual",
        external_reference: "",
        import_batch_id: "",
        status: "posted",
        reversal_of: "",
        created_at: "2026-12-06T10:00:00.000Z",
      }
    );

    const util = computeBudgetUtilizations(
      snap.budgets,
      snap.categories,
      snap.transactions,
      "2026-12"
    );
    expect(util.overall?.spent_paise).toBe(120000);
    expect(util.overall?.remaining_paise).toBe(380000);

    const safe = computeSafeToSpendEstimatePaise({
      availableBalancePaise: 300000,
      overallBudgetRemainingPaise: util.overall?.remaining_paise ?? null,
      referenceDate: new Date("2026-12-22T10:00:00.000Z"), // 10 days left (Dec 22..31)
    });
    expect(safe.days_remaining).toBe(10);
    expect(safe.daily_estimate_paise).toBe(30000);
  });
});
