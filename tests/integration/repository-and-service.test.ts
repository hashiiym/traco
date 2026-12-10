import fs from "fs/promises";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LocalJsonRepository } from "@/lib/repositories/local-repository";
import { DomainConflictError, DomainValidationError, TracoService } from "@/lib/repositories/service";
import { signGatewayPayload } from "@/lib/google-sheets/apps-script-gateway";

describe("TracoService integration (persistence, concurrency, idempotency)", () => {
  let tmpDir: string;
  let service: TracoService;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "traco-int-"));
    const repo = new LocalJsonRepository(path.join(tmpDir, "db.json"));
    service = new TracoService(repo);
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("handles onboarding, concurrent writes, idempotent retries, and debt dependency locks", async () => {
    const user = await service.ensureUser({
      google_subject: "sub_123",
      email: "student@example.com",
      display_name: "Hashim",
    });

    const onboard = await service.completeOnboarding(user.user_id, {
      operation_id: "op_onboard_1",
      display_name: "Hashim",
      opening_balance_at: "2026-12-01T00:00:00.000Z",
      cash_wallet_name: "Cash in hand",
      cash_opening_balance_paise: 100000, // ₹1,000
      bank_wallets: [
        {
          name: "SBI Main",
          type: "bank",
          bank_name: "SBI",
          masked_identifier: "XXXX1234",
          opening_balance_paise: 500000, // ₹5,000
        },
      ],
      monthly_budget_paise: 400000,
      existing_debts: [
        {
          person_name: "Rohan",
          direction: "lent",
          amount_paise: 25000,
          note: "Old hostel mess split",
        },
      ],
    });
    expect(onboard.wallets_created).toBe(2);

    const wallets = await service.getWalletsWithBalances(user.user_id);
    const cash = wallets.find((w) => w.type === "cash")!;
    const bank = wallets.find((w) => w.type === "bank")!;

    // Onboarding existing debt must NOT change wallet balances
    expect(cash.current_balance_paise).toBe(100000);
    expect(bank.current_balance_paise).toBe(500000);

    // Concurrent expenses against bank wallet + idempotent retry of op_exp_1
    await Promise.all([
      service.createTransaction(user.user_id, {
        operation_id: "op_exp_1",
        type: "expense",
        amount_paise: 15000,
        source_wallet_id: bank.wallet_id,
        destination_wallet_id: "",
        category_id: `cat_${user.user_id.slice(0, 8)}_food-dining`,
        contact_id: "",
        debt_id: "",
        payment_method: "gpay",
        merchant: "=HYPERLINK(\"http://evil\",\"Mess\")",
        note: "Dinner",
        occurred_at: "2026-12-05T12:00:00.000Z",
      }),
      service.createTransaction(user.user_id, {
        operation_id: "op_exp_2",
        type: "expense",
        amount_paise: 5000,
        source_wallet_id: bank.wallet_id,
        destination_wallet_id: "",
        category_id: `cat_${user.user_id.slice(0, 8)}_travel`,
        contact_id: "",
        debt_id: "",
        payment_method: "gpay",
        merchant: "Metro",
        note: "",
        occurred_at: "2026-12-05T13:00:00.000Z",
      }),
    ]);

    // Retry op_exp_1 with same operation_id -> idempotent, must NOT deduct twice
    await service.createTransaction(user.user_id, {
      operation_id: "op_exp_1",
      type: "expense",
      amount_paise: 15000,
      source_wallet_id: bank.wallet_id,
      destination_wallet_id: "",
      category_id: `cat_${user.user_id.slice(0, 8)}_food-dining`,
      contact_id: "",
      debt_id: "",
      payment_method: "gpay",
      merchant: "Mess",
      note: "Dinner",
      occurred_at: "2026-12-05T12:00:00.000Z",
    });

    const walletsAfter = await service.getWalletsWithBalances(user.user_id);
    const bankAfter = walletsAfter.find((w) => w.wallet_id === bank.wallet_id)!;
    expect(bankAfter.current_balance_paise).toBe(480000); // 5000 - 150 - 50

    // Create a contact, lend ₹300, receive ₹100 partial repayment, block voiding opening debt
    const contact = await service.createContact(user.user_id, {
      operation_id: "op_contact_1",
      name: "Meera",
      nickname: "",
      note: "",
    });
    const lendRes = await service.createDebt(user.user_id, {
      operation_id: "op_lend_1",
      contact_id: contact.contact_id,
      direction: "lent",
      amount_paise: 30000,
      wallet_id: bank.wallet_id,
      payment_method: "gpay",
      occurred_at: "2026-12-06T10:00:00.000Z",
      due_at: "",
      note: "Lunch",
      is_opening_balance: false,
    });
    await service.settleDebt(user.user_id, lendRes.debt.debt_id, {
      operation_id: "op_settle_1",
      amount_paise: 10000,
      wallet_id: cash.wallet_id,
      payment_method: "cash",
      occurred_at: "2026-12-07T10:00:00.000Z",
      note: "Partial",
    });

    // Attempting to overpay remaining ₹200 with ₹250 must fail
    await expect(
      service.settleDebt(user.user_id, lendRes.debt.debt_id, {
        operation_id: "op_settle_over",
        amount_paise: 25000,
        wallet_id: cash.wallet_id,
        payment_method: "cash",
        occurred_at: "2026-12-07T11:00:00.000Z",
        note: "Too much",
      })
    ).rejects.toThrow(DomainValidationError);

    // Attempting to void the opening lend transaction while repayment exists must fail
    await expect(
      service.voidTransaction(
        user.user_id,
        lendRes.transaction!.transaction_id,
        "op_void_blocked"
      )
    ).rejects.toThrow(DomainConflictError);
  });

  it("commits and reverses an import batch cleanly", async () => {
    const user = await service.ensureUser({
      google_subject: "sub_imp",
      email: "imp@example.com",
      display_name: "Imp",
    });
    await service.completeOnboarding(user.user_id, {
      operation_id: "op_onboard_imp",
      display_name: "Imp",
      opening_balance_at: "2026-12-01T00:00:00.000Z",
      cash_wallet_name: "Cash",
      cash_opening_balance_paise: 50000,
      bank_wallets: [
        {
          name: "HDFC",
          type: "bank",
          bank_name: "HDFC",
          masked_identifier: "XXXX5678",
          opening_balance_paise: 200000,
        },
      ],
      existing_debts: [],
    });
    const wallets = await service.getWalletsWithBalances(user.user_id);
    const hdfc = wallets.find((w) => w.type === "bank")!;

    const committed = await service.commitImportBatch(user.user_id, {
      operation_id: "op_batch_1",
      file_fingerprint: "sha256_sample_pdf_123",
      period_start: "2026-12-01T00:00:00.000Z",
      period_end: "2026-12-10T00:00:00.000Z",
      parser_version: "gpay-in-v2",
      rows: [
        {
          client_row_id: "r1",
          occurred_at: "2026-12-04T10:00:00.000Z",
          amount_paise: 25000,
          direction: "debit",
          type: "expense",
          merchant: "Swiggy",
          status: "completed",
          external_reference: "UPI12345678",
          wallet_id: hdfc.wallet_id,
          destination_wallet_id: "",
          category_id: `cat_${user.user_id.slice(0, 8)}_food-dining`,
          payment_method: "gpay",
          note: "",
          link_transaction_id: "",
          skip: false,
          learn_merchant_rule: true,
        },
        {
          client_row_id: "r2",
          occurred_at: "2026-12-05T10:00:00.000Z",
          amount_paise: 50000,
          direction: "debit",
          type: "expense",
          merchant: "Failed Merchant",
          status: "failed",
          external_reference: "UPI99999999",
          wallet_id: hdfc.wallet_id,
          destination_wallet_id: "",
          category_id: "",
          payment_method: "gpay",
          note: "",
          link_transaction_id: "",
          skip: false,
          learn_merchant_rule: false,
        },
      ],
    });

    expect(committed.imported_count).toBe(1);
    expect(committed.skipped_count).toBe(1);
    expect(committed.net_impact_paise).toBe(-25000);

    let updated = await service.getWalletsWithBalances(user.user_id);
    expect(updated.find((w) => w.wallet_id === hdfc.wallet_id)?.current_balance_paise).toBe(175000);

    const rev = await service.reverseImportBatch(
      user.user_id,
      committed.batch.batch_id,
      "op_rev_batch_1"
    );
    expect(rev.reversed_count).toBe(1);

    updated = await service.getWalletsWithBalances(user.user_id);
    expect(updated.find((w) => w.wallet_id === hdfc.wallet_id)?.current_balance_paise).toBe(200000);
  });

  it("signs Apps Script gateway requests deterministically with HMAC-SHA256", () => {
    const sig1 = signGatewayPayload("secret123", "1700000000", "nonce1", '{"a":1}');
    const sig2 = signGatewayPayload("secret123", "1700000000", "nonce1", '{"a":1}');
    const sig3 = signGatewayPayload("secret123", "1700000001", "nonce1", '{"a":1}');
    expect(sig1).toBe(sig2);
    expect(sig1).toHaveLength(64);
    expect(sig1).not.toBe(sig3);
  });

  it("handles atomic transaction correction and prevents double-voiding", async () => {
    const user = await service.ensureUser({
      google_subject: "sub_corr",
      email: "corr@example.com",
      display_name: "Corr",
    });
    await service.completeOnboarding(user.user_id, {
      operation_id: "op_onboard_corr",
      display_name: "Corr",
      opening_balance_at: "2026-12-01T00:00:00.000Z",
      cash_wallet_name: "Cash",
      cash_opening_balance_paise: 100000,
      bank_wallets: [
        {
          name: "Bank",
          type: "bank",
          bank_name: "SBI",
          masked_identifier: "XXXX0001",
          opening_balance_paise: 200000,
        },
      ],
      existing_debts: [],
    });
    const wallets = await service.getWalletsWithBalances(user.user_id);
    const cash = wallets.find((w) => w.type === "cash")!;

    const created = await service.createTransaction(user.user_id, {
      operation_id: "op_tx_initial",
      type: "expense",
      amount_paise: 40000,
      source_wallet_id: cash.wallet_id,
      destination_wallet_id: "",
      category_id: `cat_${user.user_id.slice(0, 8)}_food-dining`,
      contact_id: "",
      debt_id: "",
      payment_method: "cash",
      merchant: "Canteen",
      note: "",
      occurred_at: "2026-12-05T10:00:00.000Z",
    });

    const corrected = await service.correctTransaction(
      user.user_id,
      created.transaction.transaction_id,
      {
        operation_id: "op_tx_correct",
        amount_paise: 25000,
        merchant: "Canteen Revised",
      }
    );
    expect(corrected.transaction.amount_paise).toBe(25000);

    let after = await service.getWalletsWithBalances(user.user_id);
    expect(after.find((w) => w.wallet_id === cash.wallet_id)?.current_balance_paise).toBe(75000);

    await service.voidTransaction(
      user.user_id,
      corrected.transaction.transaction_id,
      "op_tx_void"
    );
    after = await service.getWalletsWithBalances(user.user_id);
    expect(after.find((w) => w.wallet_id === cash.wallet_id)?.current_balance_paise).toBe(100000);

    await expect(
      service.voidTransaction(
        user.user_id,
        corrected.transaction.transaction_id,
        "op_tx_void_again"
      )
    ).rejects.toThrow(DomainConflictError);
  });
});
