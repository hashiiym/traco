import { describe, expect, it } from "vitest";
import {
  assertCashWalletNonNegative,
  buildLedgerEntriesForTransaction,
  buildNewTransactionRecord,
  buildReversalLedgerEntries,
  computePeriodSummary,
  computeWalletBalancePaise,
} from "@/domain/finance/engine";
import type { LedgerEntryRecord, TransactionRecord, WalletRecord } from "@/types/domain";

let seq = 1;
const makeId = () => `id_${seq++}`;

const cashWallet: WalletRecord = {
  wallet_id: "w_cash",
  user_id: "u_1",
  name: "Cash in hand",
  type: "cash",
  bank_name: "",
  masked_identifier: "",
  opening_balance_paise: 100000, // ₹1,000
  opening_balance_at: "2026-12-01T00:00:00.000Z",
  status: "active",
  created_at: "2026-12-01T00:00:00.000Z",
};

const bankWallet: WalletRecord = {
  wallet_id: "w_bank",
  user_id: "u_1",
  name: "SBI Bank",
  type: "bank",
  bank_name: "SBI",
  masked_identifier: "XXXX1234",
  opening_balance_paise: 500000, // ₹5,000
  opening_balance_at: "2026-12-01T00:00:00.000Z",
  status: "active",
  created_at: "2026-12-01T00:00:00.000Z",
};

describe("financial transaction engine", () => {
  it("handles income, expense, transfer, refund, and balance adjustments accurately", () => {
    const txs: TransactionRecord[] = [];
    const entries: LedgerEntryRecord[] = [];

    const add = (tx: TransactionRecord) => {
      const built = buildLedgerEntriesForTransaction({
        transactionId: tx.transaction_id,
        userId: tx.user_id,
        type: tx.type,
        amountPaise: tx.amount_paise,
        sourceWalletId: tx.source_wallet_id,
        destinationWalletId: tx.destination_wallet_id,
        categoryId: tx.category_id,
        debtId: tx.debt_id,
        createdAt: tx.created_at,
        makeId,
      });
      assertCashWalletNonNegative([cashWallet, bankWallet], txs, entries, tx, built);
      txs.push(tx);
      entries.push(...built);
    };

    // 1. Income ₹2,000 into bank
    add(
      buildNewTransactionRecord({
        transactionId: "t1",
        userId: "u_1",
        operationId: "op_1",
        type: "income",
        amountPaise: 200000,
        destinationWalletId: "w_bank",
        categoryId: "cat_allowance",
        occurredAt: "2026-12-02T10:00:00.000Z",
        source: "manual",
        createdAt: "2026-12-02T10:00:00.000Z",
      })
    );

    // 2. Withdraw ₹500 from bank to cash (transfer must not change total available money or expense)
    add(
      buildNewTransactionRecord({
        transactionId: "t2",
        userId: "u_1",
        operationId: "op_2",
        type: "transfer",
        amountPaise: 50000,
        sourceWalletId: "w_bank",
        destinationWalletId: "w_cash",
        occurredAt: "2026-12-03T10:00:00.000Z",
        source: "manual",
        createdAt: "2026-12-03T10:00:00.000Z",
      })
    );

    // 3. Expense ₹300 from cash
    add(
      buildNewTransactionRecord({
        transactionId: "t3",
        userId: "u_1",
        operationId: "op_3",
        type: "expense",
        amountPaise: 30000,
        sourceWalletId: "w_cash",
        categoryId: "cat_food",
        occurredAt: "2026-12-04T10:00:00.000Z",
        source: "manual",
        createdAt: "2026-12-04T10:00:00.000Z",
      })
    );

    // 4. Refund ₹100 into bank
    add(
      buildNewTransactionRecord({
        transactionId: "t4",
        userId: "u_1",
        operationId: "op_4",
        type: "refund",
        amountPaise: 10000,
        destinationWalletId: "w_bank",
        categoryId: "cat_food",
        occurredAt: "2026-12-05T10:00:00.000Z",
        source: "manual",
        createdAt: "2026-12-05T10:00:00.000Z",
      })
    );

    expect(computeWalletBalancePaise(cashWallet, txs, entries)).toBe(120000); // 1000 + 500 - 300 = 1200
    expect(computeWalletBalancePaise(bankWallet, txs, entries)).toBe(660000); // 5000 + 2000 - 500 + 100 = 6600

    const summary = computePeriodSummary(txs, "2026-12-01T00:00:00.000Z", "2026-12-31T23:59:59.000Z");
    expect(summary.income_paise).toBe(200000);
    expect(summary.gross_expense_paise).toBe(30000);
    expect(summary.refund_offset_paise).toBe(10000);
    expect(summary.net_expense_paise).toBe(20000);
    expect(summary.surplus_paise).toBe(180000);
  });

  it("does not apply transactions preceding opening_balance_at to active wallet balance", () => {
    const oldTx = buildNewTransactionRecord({
      transactionId: "t_old",
      userId: "u_1",
      operationId: "op_old",
      type: "expense",
      amountPaise: 40000,
      sourceWalletId: "w_bank",
      categoryId: "cat_food",
      occurredAt: "2026-11-25T10:00:00.000Z",
      source: "pdf_import",
      createdAt: "2026-12-05T10:00:00.000Z",
    });
    const oldEntries = buildLedgerEntriesForTransaction({
      transactionId: oldTx.transaction_id,
      userId: "u_1",
      type: "expense",
      amountPaise: 40000,
      sourceWalletId: "w_bank",
      destinationWalletId: "",
      categoryId: "cat_food",
      debtId: "",
      createdAt: oldTx.created_at,
      makeId,
    });

    expect(computeWalletBalancePaise(bankWallet, [oldTx], oldEntries)).toBe(500000);
  });

  it("blocks cash wallet from becoming negative while permitting negative bank balance for reconciliation warning", () => {
    const overspendCash = buildNewTransactionRecord({
      transactionId: "t_over_cash",
      userId: "u_1",
      operationId: "op_over_cash",
      type: "expense",
      amountPaise: 200000,
      sourceWalletId: "w_cash",
      categoryId: "cat_food",
      occurredAt: "2026-12-04T10:00:00.000Z",
      source: "manual",
      createdAt: "2026-12-04T10:00:00.000Z",
    });
    const cashEntries = buildLedgerEntriesForTransaction({
      transactionId: overspendCash.transaction_id,
      userId: "u_1",
      type: "expense",
      amountPaise: 200000,
      sourceWalletId: "w_cash",
      destinationWalletId: "",
      categoryId: "cat_food",
      debtId: "",
      createdAt: overspendCash.created_at,
      makeId,
    });

    expect(() =>
      assertCashWalletNonNegative([cashWallet, bankWallet], [], [], overspendCash, cashEntries)
    ).toThrow(/negative/i);

    const overspendBank = buildNewTransactionRecord({
      transactionId: "t_over_bank",
      userId: "u_1",
      operationId: "op_over_bank",
      type: "expense",
      amountPaise: 600000,
      sourceWalletId: "w_bank",
      categoryId: "cat_food",
      occurredAt: "2026-12-04T10:00:00.000Z",
      source: "manual",
      createdAt: "2026-12-04T10:00:00.000Z",
    });
    const bankEntries = buildLedgerEntriesForTransaction({
      transactionId: overspendBank.transaction_id,
      userId: "u_1",
      type: "expense",
      amountPaise: 600000,
      sourceWalletId: "w_bank",
      destinationWalletId: "",
      categoryId: "cat_food",
      debtId: "",
      createdAt: overspendBank.created_at,
      makeId,
    });
    expect(() =>
      assertCashWalletNonNegative([cashWallet, bankWallet], [], [], overspendBank, bankEntries)
    ).not.toThrow();
    expect(computeWalletBalancePaise(bankWallet, [overspendBank], bankEntries)).toBe(-100000);
  });

  it("reverses financial effects completely via reversal ledger entries", () => {
    const tx = buildNewTransactionRecord({
      transactionId: "t_orig",
      userId: "u_1",
      operationId: "op_orig",
      type: "expense",
      amountPaise: 25000,
      sourceWalletId: "w_bank",
      categoryId: "cat_food",
      occurredAt: "2026-12-06T10:00:00.000Z",
      source: "manual",
      createdAt: "2026-12-06T10:00:00.000Z",
    });
    const origEntries = buildLedgerEntriesForTransaction({
      transactionId: tx.transaction_id,
      userId: "u_1",
      type: "expense",
      amountPaise: 25000,
      sourceWalletId: "w_bank",
      destinationWalletId: "",
      categoryId: "cat_food",
      debtId: "",
      createdAt: tx.created_at,
      makeId,
    });

    const revTx: TransactionRecord = {
      ...tx,
      transaction_id: "t_rev",
      operation_id: "op_rev",
      reversal_of: tx.transaction_id,
    };
    const revEntries = buildReversalLedgerEntries(origEntries, revTx.transaction_id, revTx.created_at, makeId);

    const voidedOrig: TransactionRecord = { ...tx, status: "voided" };
    expect(
      computeWalletBalancePaise(bankWallet, [voidedOrig, revTx], [...origEntries, ...revEntries])
    ).toBe(500000);
  });
});
