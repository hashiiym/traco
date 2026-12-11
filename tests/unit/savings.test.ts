import fs from "fs/promises";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LocalJsonRepository } from "@/lib/repositories/local-repository";
import {
  DomainConflictError,
  DomainValidationError,
  TracoService,
} from "@/lib/repositories/service";
import {
  computeBudgetUtilizations,
  computeSafeToSpendEstimatePaise,
} from "@/domain/budgets/engine";
import { isDisplayableTransaction } from "@/domain/finance/engine";

describe("Traco V1.1 Savings Tracker & Transaction Undo", () => {
  let tmpDir: string;
  let service: TracoService;
  let userId: string;
  let cashId: string;
  let bankId: string;
  let savingsPrimaryId: string;
  let savingsSecondaryId: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "traco-v11-savings-"));
    const repo = new LocalJsonRepository(path.join(tmpDir, "db.json"));
    service = new TracoService(repo);

    const user = await service.ensureUser({
      google_subject: "sub_v11_test",
      email: "v11@traco.local",
      display_name: "V11 Tester",
    });
    userId = user.user_id;

    await service.completeOnboarding(userId, {
      operation_id: "op_v11_onboard",
      display_name: "V11 Tester",
      opening_balance_at: "2026-12-01T00:00:00.000Z",
      cash_wallet_name: "Cash in hand",
      cash_opening_balance_paise: 100_000, // ₹1,000
      bank_wallets: [
        {
          name: "Primary Bank",
          type: "bank",
          bank_name: "SBI",
          masked_identifier: "1234",
          opening_balance_paise: 500_000, // ₹5,000
        },
        {
          name: "Savings Vault",
          type: "savings",
          bank_name: "SBI Savings",
          masked_identifier: "9001",
          opening_balance_paise: 200_000, // ₹2,000 opening balance
        },
        {
          name: "Secondary Jar",
          type: "savings",
          bank_name: "Post Office",
          masked_identifier: "9002",
          opening_balance_paise: 50_000, // ₹500 opening balance
        },
      ],
      monthly_budget_paise: 300_000, // ₹3,000 overall expense budget
      existing_debts: [],
    });

    const wallets = await service.getWalletsWithBalances(userId);
    cashId = wallets.find((w) => w.name === "Cash in hand")!.wallet_id;
    bankId = wallets.find((w) => w.name === "Primary Bank")!.wallet_id;
    savingsPrimaryId = wallets.find((w) => w.name === "Savings Vault")!.wallet_id;
    savingsSecondaryId = wallets.find((w) => w.name === "Secondary Jar")!.wallet_id;
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("handles deposits, withdrawals, opening balance exclusion, and budget independence", async () => {
    // 1. Opening balances must NOT count as Dec 2026 monthly contributions
    let overview = await service.getSavingsOverview(userId, "2026-12");
    expect(overview.balances.total_wallet_balance_paise).toBe(850_000); // ₹8,500
    expect(overview.balances.total_savings_balance_paise).toBe(250_000); // ₹2,500
    expect(overview.balances.spendable_outside_savings_paise).toBe(600_000); // ₹6,000
    expect(overview.target.net_saved_paise).toBe(0);

    // 2. Deposit ₹1,500 from Primary Bank -> Savings Vault
    await service.depositToSavings(userId, {
      operation_id: "op_sav_dep_1",
      amount_paise: 150_000,
      source_wallet_id: bankId,
      destination_wallet_id: savingsPrimaryId,
      goal_id: "",
      payment_method: "bank_transfer",
      note: "Dec deposit",
      occurred_at: "2026-12-05T10:00:00.000Z",
    });

    overview = await service.getSavingsOverview(userId, "2026-12");
    // Consolidated total wallet balance remains unchanged at ₹8,500
    expect(overview.balances.total_wallet_balance_paise).toBe(850_000);
    expect(overview.balances.total_savings_balance_paise).toBe(400_000); // ₹4,000
    expect(overview.balances.spendable_outside_savings_paise).toBe(450_000); // ₹4,500
    expect(overview.target.deposits_paise).toBe(150_000);
    expect(overview.target.net_saved_paise).toBe(150_000);

    // 3. Withdraw ₹500 from Savings Vault -> Cash
    await service.withdrawFromSavings(userId, {
      operation_id: "op_sav_wd_1",
      amount_paise: 50_000,
      source_wallet_id: savingsPrimaryId,
      destination_wallet_id: cashId,
      goal_id: "",
      payment_method: "bank_transfer",
      note: "Emergency cash",
      occurred_at: "2026-12-06T10:00:00.000Z",
    });

    overview = await service.getSavingsOverview(userId, "2026-12");
    expect(overview.balances.total_wallet_balance_paise).toBe(850_000);
    expect(overview.balances.total_savings_balance_paise).toBe(350_000);
    expect(overview.target.deposits_paise).toBe(150_000);
    expect(overview.target.withdrawals_paise).toBe(50_000);
    expect(overview.target.net_saved_paise).toBe(100_000);

    // 4. Verify budget & ordinary income/expenses are unaffected
    const snapshot = await service.getSnapshot();
    const userTxs = snapshot.transactions.filter((t) => t.user_id === userId);
    const budgets = computeBudgetUtilizations(
      snapshot.budgets.filter((b) => b.user_id === userId),
      snapshot.categories.filter((c) => c.user_id === userId),
      userTxs,
      "2026-12"
    );
    expect(budgets.total_net_expense_paise).toBe(0);
    expect(budgets.overall?.remaining_paise).toBe(300_000);
  });

  it("excludes savings-to-savings transfers and reconciliation adjustments, but tracks direct savings expenses", async () => {
    // Transfer between two savings wallets
    await service.createTransaction(userId, {
      operation_id: "op_sav_to_sav",
      type: "transfer",
      amount_paise: 50_000,
      source_wallet_id: savingsPrimaryId,
      destination_wallet_id: savingsSecondaryId,
      category_id: "",
      contact_id: "",
      debt_id: "",
      payment_method: "bank_transfer",
      merchant: "",
      note: "Rebalance jars",
      occurred_at: "2026-12-07T09:00:00.000Z",
      due_at: "",
    });

    // Balance adjustment via reconciliation on savings wallet
    await service.reconcileWallet(userId, savingsPrimaryId, {
      operation_id: "op_sav_reconcile",
      observed_balance_paise: 175_000, // +₹250 interest correction
      note: "Bank interest sync",
    });

    let overview = await service.getSavingsOverview(userId, "2026-12");
    expect(overview.target.deposits_paise).toBe(0);
    expect(overview.target.withdrawals_paise).toBe(0);
    expect(overview.target.net_saved_paise).toBe(0);
    // Total accumulated balance reflects actual reconciled balance (1750 + 1000 = 2750)
    expect(overview.balances.total_savings_balance_paise).toBe(275_000);

    // Direct expense paid from savings wallet
    const snapshot = await service.getSnapshot();
    const foodCat = snapshot.categories.find(
      (c) => c.user_id === userId && c.type === "expense"
    )!;
    await service.createTransaction(userId, {
      operation_id: "op_sav_direct_exp",
      type: "expense",
      amount_paise: 25_000, // ₹250
      source_wallet_id: savingsPrimaryId,
      destination_wallet_id: "",
      category_id: foodCat.category_id,
      contact_id: "",
      debt_id: "",
      payment_method: "upi",
      merchant: "Bookshop",
      note: "",
      occurred_at: "2026-12-08T12:00:00.000Z",
      due_at: "",
    });

    overview = await service.getSavingsOverview(userId, "2026-12");
    expect(overview.target.direct_expense_paise).toBe(25_000);
    expect(overview.target.net_saved_paise).toBe(-25_000);
    expect(overview.balances.total_savings_balance_paise).toBe(250_000);
  });

  it("computes monthly targets, default fallback targets, and clean monthly rollover without auto-deposits", async () => {
    await service.upsertSavingsTarget(userId, {
      operation_id: "op_target_default",
      month: "default",
      target_paise: 200_000, // ₹2,000 default
    });
    await service.upsertSavingsTarget(userId, {
      operation_id: "op_target_dec",
      month: "2026-12",
      target_paise: 300_000, // ₹3,000 override for Dec
    });

    await service.depositToSavings(userId, {
      operation_id: "op_dec_dep",
      amount_paise: 300_000,
      source_wallet_id: bankId,
      destination_wallet_id: savingsPrimaryId,
      goal_id: "",
      payment_method: "bank_transfer",
      note: "",
      occurred_at: "2026-12-10T10:00:00.000Z",
    });

    const decOverview = await service.getSavingsOverview(userId, "2026-12");
    expect(decOverview.target.target_paise).toBe(300_000);
    expect(decOverview.target.is_default_fallback).toBe(false);
    expect(decOverview.target.percent_completed).toBe(100);
    expect(decOverview.target.achieved).toBe(true);
    expect(decOverview.target.remaining_paise).toBe(0);

    // Month rollover to Jan 2027 uses default target ₹2,000 with 0 auto-created deposits
    const janOverview = await service.getSavingsOverview(userId, "2027-01");
    expect(janOverview.target.target_paise).toBe(200_000);
    expect(janOverview.target.is_default_fallback).toBe(true);
    expect(janOverview.target.net_saved_paise).toBe(0);
    expect(janOverview.target.deposits_paise).toBe(0);
    expect(janOverview.target.remaining_paise).toBe(200_000);
    expect(janOverview.target.achieved).toBe(false);
  });

  it("enforces non-overlapping explicit goal allocations and prevents double counting", async () => {
    const goal1 = await service.createSavingsGoal(userId, {
      operation_id: "op_goal_1",
      name: "Emergency fund",
      target_amount_paise: 200_000,
      target_date: "2027-06-01",
      linked_wallet_id: savingsPrimaryId, // has ₹2,000 balance
      icon: "ShieldCheck",
      description: "",
      initial_allocation_paise: 150_000, // ₹1,500 allocated, leaves ₹500 free
    });
    expect(goal1.goal.name).toBe("Emergency fund");

    // Trying to allocate ₹800 to Goal 2 from the same wallet exceeds remaining ₹500 unallocated!
    await expect(
      service.createSavingsGoal(userId, {
        operation_id: "op_goal_2_over",
        name: "New laptop",
        target_amount_paise: 500_000,
        target_date: "",
        linked_wallet_id: savingsPrimaryId,
        icon: "Laptop",
        description: "",
        initial_allocation_paise: 80_000,
      })
    ).rejects.toThrow(DomainValidationError);

    // Allocating ₹500 succeeds cleanly
    const goal2 = await service.createSavingsGoal(userId, {
      operation_id: "op_goal_2_ok",
      name: "New laptop",
      target_amount_paise: 500_000,
      target_date: "2027-04-01",
      linked_wallet_id: savingsPrimaryId,
      icon: "Laptop",
      description: "",
      initial_allocation_paise: 50_000,
    });

    const overview = await service.getSavingsOverview(userId, "2026-12");
    const vaultSummary = overview.savings_wallets.find(
      (w) => w.wallet_id === savingsPrimaryId
    )!;
    expect(vaultSummary.allocated_paise).toBe(200_000);
    expect(vaultSummary.unallocated_paise).toBe(0);

    const g1 = overview.goals.find((g) => g.goal_id === goal1.goal.goal_id)!;
    const g2 = overview.goals.find((g) => g.goal_id === goal2.goal.goal_id)!;
    expect(g1.allocated_paise).toBe(150_000);
    expect(g1.remaining_paise).toBe(50_000);
    expect(g1.percent_completed).toBe(75);
    expect(g2.allocated_paise).toBe(50_000);
    expect(g2.estimated_monthly_contribution_paise).toBeGreaterThan(0);
  });

  it("undoes savings deposits + goal allocations atomically and blocks duplicate undo requests", async () => {
    const { goal } = await service.createSavingsGoal(userId, {
      operation_id: "op_undo_goal",
      name: "Travel fund",
      target_amount_paise: 300_000,
      target_date: "",
      linked_wallet_id: savingsPrimaryId,
      icon: "Plane",
      description: "",
      initial_allocation_paise: 0,
    });

    const { transaction } = await service.depositToSavings(userId, {
      operation_id: "op_undo_dep",
      amount_paise: 100_000, // ₹1,000
      source_wallet_id: bankId,
      destination_wallet_id: savingsPrimaryId,
      goal_id: goal.goal_id,
      payment_method: "bank_transfer",
      note: "To be undone",
      occurred_at: "2026-12-11T10:00:00.000Z",
    });

    let overview = await service.getSavingsOverview(userId, "2026-12");
    expect(overview.balances.total_savings_balance_paise).toBe(350_000);
    expect(overview.target.net_saved_paise).toBe(100_000);
    expect(overview.goals[0]!.allocated_paise).toBe(100_000);

    // Undo the deposit
    await service.voidTransaction(userId, transaction.transaction_id, "op_undo_exec_1");

    overview = await service.getSavingsOverview(userId, "2026-12");
    expect(overview.balances.total_savings_balance_paise).toBe(250_000); // Restored!
    expect(overview.target.net_saved_paise).toBe(0); // Restored!
    expect(overview.goals[0]!.allocated_paise).toBe(0); // Goal allocation reversed!

    // Original transaction retained in audit ledger but hidden from ordinary queries by default
    const snapAfterUndo = await service.getSnapshot();
    const normalTxs = snapAfterUndo.transactions.filter(
      (t) => t.user_id === userId && isDisplayableTransaction(t) && !t.reversal_of
    );
    expect(normalTxs.some((t) => t.transaction_id === transaction.transaction_id)).toBe(false);

    const auditTxs = snapAfterUndo.transactions.filter((t) => t.user_id === userId);
    expect(auditTxs.some((t) => t.transaction_id === transaction.transaction_id)).toBe(true);
    expect(auditTxs.some((t) => t.reversal_of === transaction.transaction_id)).toBe(true);

    // Duplicate undo requests (whether same or different operation_id) must reject cleanly without double-reversing
    await expect(
      service.voidTransaction(userId, transaction.transaction_id, "op_undo_exec_1")
    ).rejects.toThrow(DomainConflictError);

    await expect(
      service.voidTransaction(userId, transaction.transaction_id, "op_undo_exec_2")
    ).rejects.toThrow(DomainConflictError);
  });

  it("supports excluding designated savings wallets from daily safe-to-spend estimate", async () => {
    // By default, reserved savings are safely excluded from daily safe-to-spend
    let overview = await service.getSavingsOverview(userId, "2026-12");
    expect(overview.exclude_savings_from_safe_to_spend).toBe(true);

    const exclPool = overview.exclude_savings_from_safe_to_spend
      ? overview.balances.spendable_outside_savings_paise
      : overview.balances.total_wallet_balance_paise;
    const exclEstimate = computeSafeToSpendEstimatePaise({
      availableBalancePaise: exclPool, // ₹6,000 outside savings
      overallBudgetRemainingPaise: null,
      referenceDate: new Date("2026-12-22T10:00:00.000Z"), // 10 days left
    });
    expect(exclEstimate.daily_estimate_paise).toBe(60_000); // ₹600/day

    // User can explicitly include savings in safe-to-spend
    await service.upsertSavingsTarget(userId, {
      operation_id: "op_toggle_sts",
      exclude_savings_from_safe_to_spend: false,
    });

    overview = await service.getSavingsOverview(userId, "2026-12");
    expect(overview.exclude_savings_from_safe_to_spend).toBe(false);

    const inclPool = overview.exclude_savings_from_safe_to_spend
      ? overview.balances.spendable_outside_savings_paise
      : overview.balances.total_wallet_balance_paise;
    const inclEstimate = computeSafeToSpendEstimatePaise({
      availableBalancePaise: inclPool, // ₹8,500 consolidated
      overallBudgetRemainingPaise: null,
      referenceDate: new Date("2026-12-22T10:00:00.000Z"),
    });
    expect(inclEstimate.daily_estimate_paise).toBe(85_000); // ₹850/day
  });
});
