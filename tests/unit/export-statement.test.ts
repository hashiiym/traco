import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import {
  ExportValidationError,
  generateExportCsv,
  prepareTransactionExport,
} from "@/domain/export/engine";
import { generateExportPdf } from "@/domain/export/pdf";
import { emptySnapshot } from "@/lib/google-sheets/schema";
import type { TransactionRecord } from "@/types/domain";

function buildTestSnapshot(extraTransactions: TransactionRecord[] = []) {
  const base = emptySnapshot();
  return {
    ...base,
    wallets: [
      {
        wallet_id: "w_bank",
        user_id: "u1",
        name: "SBI Bank",
        type: "bank" as const,
        bank_name: "SBI",
        masked_identifier: "1234",
        opening_balance_paise: 1_000_000, // ₹10,000
        opening_balance_at: "2026-12-01T00:00:00.000Z",
        status: "active" as const,
        created_at: "2026-12-01T00:00:00.000Z",
      },
      {
        wallet_id: "w_sav",
        user_id: "u1",
        name: "Savings Vault",
        type: "savings" as const,
        bank_name: "SBI",
        masked_identifier: "9001",
        opening_balance_paise: 200_000, // ₹2,000
        opening_balance_at: "2026-12-01T00:00:00.000Z",
        status: "active" as const,
        created_at: "2026-12-01T00:00:00.000Z",
      },
    ],
    categories: [
      {
        category_id: "cat_food",
        user_id: "u1",
        name: "Food and dining",
        type: "expense" as const,
        icon: "Utensils",
        colour: "#202123",
        status: "active" as const,
      },
      {
        category_id: "cat_inc",
        user_id: "u1",
        name: "Allowance",
        type: "income" as const,
        icon: "Wallet",
        colour: "#67B54B",
        status: "active" as const,
      },
    ],
    contacts: [
      {
        contact_id: "c_kabir",
        user_id: "u1",
        name: "Kabir",
        nickname: "",
        note: "",
        status: "active" as const,
        created_at: "2026-12-01T00:00:00.000Z",
      },
    ],
    transactions: [
      // Nov 30 23:59 IST = 2026-11-30T18:29:00.000Z -> MUST BE EXCLUDED for 2026-12-01..2026-12-14
      {
        transaction_id: "tx_nov_late",
        user_id: "u1",
        operation_id: "op_nov",
        type: "expense" as const,
        amount_paise: 50_000,
        source_wallet_id: "w_bank",
        destination_wallet_id: "",
        category_id: "cat_food",
        contact_id: "",
        debt_id: "",
        payment_method: "gpay" as const,
        merchant: "Nov Late Cafe",
        note: "",
        occurred_at: "2026-11-30T18:29:00.000Z",
        source: "manual" as const,
        external_reference: "",
        import_batch_id: "",
        status: "posted" as const,
        reversal_of: "",
        created_at: "2026-11-30T18:29:00.000Z",
      },
      // Dec 01 00:05 IST = 2026-11-30T18:35:00.000Z -> MUST BE INCLUDED for 2026-12-01!
      {
        transaction_id: "tx_inc_dec1",
        user_id: "u1",
        operation_id: "op_inc",
        type: "income" as const,
        amount_paise: 500_000, // ₹5,000
        source_wallet_id: "",
        destination_wallet_id: "w_bank",
        category_id: "cat_inc",
        contact_id: "",
        debt_id: "",
        payment_method: "bank_transfer" as const,
        merchant: "Monthly Allowance",
        note: "",
        occurred_at: "2026-11-30T18:35:00.000Z",
        source: "manual" as const,
        external_reference: "",
        import_batch_id: "",
        status: "posted" as const,
        reversal_of: "",
        created_at: "2026-11-30T18:35:00.000Z",
      },
      // Formula injection merchant test + Food expense ₹1,000
      {
        transaction_id: "tx_exp_food",
        user_id: "u1",
        operation_id: "op_exp1",
        type: "expense" as const,
        amount_paise: 100_000,
        source_wallet_id: "w_bank",
        destination_wallet_id: "",
        category_id: "cat_food",
        contact_id: "",
        debt_id: "",
        payment_method: "gpay" as const,
        merchant: "=HYPERLINK(\"http://evil\",\"Mess\")",
        note: "+SUM(A1)",
        occurred_at: "2026-12-05T08:00:00.000Z",
        source: "pdf_import" as const,
        external_reference: "UPI123",
        import_batch_id: "batch1",
        status: "posted" as const,
        reversal_of: "",
        created_at: "2026-12-05T08:00:00.000Z",
      },
      // Refund ₹200 -> net expense should be ₹800
      {
        transaction_id: "tx_refund",
        user_id: "u1",
        operation_id: "op_ref",
        type: "refund" as const,
        amount_paise: 20_000,
        source_wallet_id: "",
        destination_wallet_id: "w_bank",
        category_id: "cat_food",
        contact_id: "",
        debt_id: "",
        payment_method: "gpay" as const,
        merchant: "Swiggy Refund",
        note: "",
        occurred_at: "2026-12-06T10:00:00.000Z",
        source: "manual" as const,
        external_reference: "",
        import_batch_id: "",
        status: "posted" as const,
        reversal_of: "",
        created_at: "2026-12-06T10:00:00.000Z",
      },
      // Savings deposit ₹1,500 (internal transfer -> MUST NOT count as expense!)
      {
        transaction_id: "tx_sav_dep",
        user_id: "u1",
        operation_id: "op_sav",
        type: "transfer" as const,
        amount_paise: 150_000,
        source_wallet_id: "w_bank",
        destination_wallet_id: "w_sav",
        category_id: "",
        contact_id: "",
        debt_id: "",
        payment_method: "bank_transfer" as const,
        merchant: "Savings Vault",
        note: "Dec saving",
        occurred_at: "2026-12-07T09:00:00.000Z",
        source: "manual" as const,
        external_reference: "",
        import_batch_id: "",
        status: "posted" as const,
        reversal_of: "",
        created_at: "2026-12-07T09:00:00.000Z",
      },
      // Lend ₹400 to Kabir + Repayment received ₹150 (NOT ordinary expense/income!)
      {
        transaction_id: "tx_lend",
        user_id: "u1",
        operation_id: "op_lend",
        type: "lend" as const,
        amount_paise: 40_000,
        source_wallet_id: "w_bank",
        destination_wallet_id: "",
        category_id: "",
        contact_id: "c_kabir",
        debt_id: "d1",
        payment_method: "upi" as const,
        merchant: "Kabir",
        note: "",
        occurred_at: "2026-12-08T12:00:00.000Z",
        source: "manual" as const,
        external_reference: "",
        import_batch_id: "",
        status: "posted" as const,
        reversal_of: "",
        created_at: "2026-12-08T12:00:00.000Z",
      },
      {
        transaction_id: "tx_repay_in",
        user_id: "u1",
        operation_id: "op_rep_in",
        type: "repayment_received" as const,
        amount_paise: 15_000,
        source_wallet_id: "",
        destination_wallet_id: "w_bank",
        category_id: "",
        contact_id: "c_kabir",
        debt_id: "d1",
        payment_method: "upi" as const,
        merchant: "Kabir",
        note: "",
        occurred_at: "2026-12-14T18:20:00.000Z", // Dec 14 23:50 IST -> Included!
        source: "manual" as const,
        external_reference: "",
        import_batch_id: "",
        status: "posted" as const,
        reversal_of: "",
        created_at: "2026-12-14T18:20:00.000Z",
      },
      // Voided expense ₹999 (MUST BE EXCLUDED by default and NEVER count in totals!)
      {
        transaction_id: "tx_voided",
        user_id: "u1",
        operation_id: "op_voided",
        type: "expense" as const,
        amount_paise: 99_900,
        source_wallet_id: "w_bank",
        destination_wallet_id: "",
        category_id: "cat_food",
        contact_id: "",
        debt_id: "",
        payment_method: "cash" as const,
        merchant: "Mistake Entry",
        note: "",
        occurred_at: "2026-12-10T10:00:00.000Z",
        source: "manual" as const,
        external_reference: "",
        import_batch_id: "",
        status: "voided" as const,
        reversal_of: "",
        created_at: "2026-12-10T10:00:00.000Z",
      },
      ...extraTransactions,
    ],
  };
}

describe("Traco Advanced CSV & PDF Statement Export", () => {
  it("validates invalid dates and reversed date ranges strictly", () => {
    const snap = buildTestSnapshot();
    expect(() =>
      prepareTransactionExport({
        snapshot: snap,
        userId: "u1",
        userDisplayName: "Hashim",
        input: { startDate: "2026-02-30", endDate: "2026-12-14" },
      })
    ).toThrow(ExportValidationError);

    expect(() =>
      prepareTransactionExport({
        snapshot: snap,
        userId: "u1",
        userDisplayName: "Hashim",
        input: { startDate: "2026-12-15", endDate: "2026-12-10" },
      })
    ).toThrow(ExportValidationError);
  });

  it("applies exact Asia/Kolkata boundaries, separates classifications, and protects CSV formulas", () => {
    const snap = buildTestSnapshot();
    const prepared = prepareTransactionExport({
      snapshot: snap,
      userId: "u1",
      userDisplayName: "Hashim",
      input: {
        format: "csv",
        startDate: "2026-12-01",
        endDate: "2026-12-14",
        hasExplicitParams: true,
      },
    });

    expect(prepared.filename).toBe("Traco_Activity_2026-12-01_to_2026-12-14.csv");
    // Excludes Nov 30 23:59 IST and Voided; includes Dec 01 00:05 IST & Dec 14 23:50 IST -> 6 entries
    expect(prepared.transactions.map((t) => t.transaction_id)).not.toContain("tx_nov_late");
    expect(prepared.transactions.map((t) => t.transaction_id)).not.toContain("tx_voided");
    expect(prepared.transactions).toHaveLength(6);

    // Summary accuracy:
    expect(prepared.summary.total_income_paise).toBe(500_000);
    expect(prepared.summary.gross_expense_paise).toBe(100_000);
    expect(prepared.summary.refund_offset_paise).toBe(20_000);
    expect(prepared.summary.net_expense_paise).toBe(80_000);
    expect(prepared.summary.net_savings_contribution_paise).toBe(150_000);
    expect(prepared.summary.lending_paise).toBe(40_000);
    expect(prepared.summary.repayment_received_paise).toBe(15_000);

    const csv = generateExportCsv(prepared);
    expect(csv).not.toContain('"=HYPERLINK');
    expect(csv).toContain("\"'=HYPERLINK");
    expect(csv).toContain("'+SUM(A1)");

    // Audit mode shows voided entry in rows WITHOUT distorting summary totals
    const auditPrepared = prepareTransactionExport({
      snapshot: snap,
      userId: "u1",
      userDisplayName: "Hashim",
      input: {
        startDate: "2026-12-01",
        endDate: "2026-12-14",
        includeVoided: true,
        hasExplicitParams: true,
      },
    });
    expect(auditPrepared.transactions).toHaveLength(7);
    expect(auditPrepared.summary.net_expense_paise).toBe(80_000);
  });

  it("handles empty export sets cleanly and maintains backward-compatible full CSV filename", async () => {
    const snap = buildTestSnapshot();
    const compat = prepareTransactionExport({
      snapshot: snap,
      userId: "u1",
      userDisplayName: "Hashim",
      input: { hasExplicitParams: false },
    });
    expect(compat.filename).toBe("traco-ledger-export.csv");

    const empty = prepareTransactionExport({
      snapshot: snap,
      userId: "u1",
      userDisplayName: "Hashim",
      input: {
        format: "pdf",
        startDate: "2025-01-01",
        endDate: "2025-01-31",
        hasExplicitParams: true,
      },
    });
    expect(empty.transactions).toHaveLength(0);
    expect(generateExportCsv(empty).split("\r\n")).toHaveLength(1);
    const pdfBytes = await generateExportPdf(empty);
    const parsedPdf = await PDFDocument.load(pdfBytes);
    expect(parsedPdf.getPageCount()).toBe(1);
  });

  it("generates paginated multi-page PDF statements with INR glyphs cleanly for large datasets", async () => {
    const extra: TransactionRecord[] = Array.from({ length: 120 }, (_, i) => ({
      transaction_id: `tx_bulk_${i}`,
      user_id: "u1",
      operation_id: `op_bulk_${i}`,
      type: "expense" as const,
      amount_paise: 12_500 + i * 100,
      source_wallet_id: "w_bank",
      destination_wallet_id: "",
      category_id: "cat_food",
      contact_id: "",
      debt_id: "",
      payment_method: "gpay" as const,
      merchant: `Canteen Item #${i + 1}`,
      note: "",
      occurred_at: "2026-12-09T10:00:00.000Z",
      source: "manual" as const,
      external_reference: "",
      import_batch_id: "",
      status: "posted" as const,
      reversal_of: "",
      created_at: "2026-12-09T10:00:00.000Z",
    }));

    const snap = buildTestSnapshot(extra);
    const prepared = prepareTransactionExport({
      snapshot: snap,
      userId: "u1",
      userDisplayName: "Hashim",
      input: {
        format: "pdf",
        startDate: "2026-12-01",
        endDate: "2026-12-14",
        hasExplicitParams: true,
      },
    });

    expect(prepared.filename).toBe("Traco_Activity_2026-12-01_to_2026-12-14.pdf");
    const pdfBytes = await generateExportPdf(prepared);
    expect(Buffer.from(pdfBytes.slice(0, 5)).toString("ascii")).toBe("%PDF-");

    const parsed = await PDFDocument.load(pdfBytes);
    expect(parsed.getPageCount()).toBeGreaterThanOrEqual(3);
  });
});
