import { describe, expect, it } from "vitest";
import { parseGooglePayStatementLines } from "@/lib/pdf-parser/parser";
import { detectDuplicateCandidate } from "@/lib/pdf-parser/dedupe";
import { suggestCategoryForMerchant } from "@/lib/pdf-parser/categorizer";
import type { CategoryRecord, TransactionRecord } from "@/types/domain";

const sampleCategories: CategoryRecord[] = [
  {
    category_id: "cat_food",
    user_id: "u_1",
    name: "Food and dining",
    type: "expense",
    icon: "Utensils",
    colour: "#202123",
    status: "active",
  },
  {
    category_id: "cat_travel",
    user_id: "u_1",
    name: "Travel",
    type: "expense",
    icon: "Train",
    colour: "#8197CF",
    status: "active",
  },
];

describe("Google Pay PDF parser", () => {
  it("parses completed, failed, credit, and self-transfer blocks without inventing fields", () => {
    const lines = [
      "Google Pay Transaction Statement",
      "10 Dec, 2026 Paid to Swiggy ₹249.50",
      "01:15 PM UPI Transaction ID: 634512345678 Completed",
      "Paid by SBI Bank XXXX1234",
      "10 Dec, 2026 Paid to KSRTC Bus ₹80",
      "05:00 PM UPI Transaction ID: 634599998888 Failed",
      "11 Dec, 2026 Received from Aarav Sharma ₹500",
      "11:30 AM UPI Transaction ID: 634600001111 Completed",
      "11 Dec, 2026 Self transfer UPI Lite top-up ₹200",
      "12:00 PM UPI Transaction ID: 634600002222 Completed",
    ];

    const result = parseGooglePayStatementLines(lines);
    expect(result.rows).toHaveLength(4);

    expect(result.rows[0].amount_paise).toBe(24950);
    expect(result.rows[0].direction).toBe("debit");
    expect(result.rows[0].merchant).toBe("Swiggy");
    expect(result.rows[0].status).toBe("completed");
    expect(result.rows[0].external_reference).toBe("634512345678");

    expect(result.rows[1].status).toBe("failed");
    expect(result.rows[1].needs_review).toBe(true);

    expect(result.rows[2].direction).toBe("credit");
    expect(result.rows[2].needs_review).toBe(true);

    expect(result.rows[3].suggested_type).toBe("transfer");
  });

  it("rejects empty or non-statement text", () => {
    expect(() => parseGooglePayStatementLines(["Random document text"])).toThrow();
  });
});

describe("duplicate detection & categorizer", () => {
  const existing: TransactionRecord[] = [
    {
      transaction_id: "tx_manual_1",
      user_id: "u_1",
      operation_id: "op_1",
      type: "expense",
      amount_paise: 15000,
      source_wallet_id: "w_bank",
      destination_wallet_id: "",
      category_id: "cat_food",
      contact_id: "",
      debt_id: "",
      payment_method: "gpay",
      merchant: "ABC Restaurant",
      note: "",
      occurred_at: "2026-12-10T11:00:00.000Z",
      source: "manual",
      external_reference: "",
      import_batch_id: "",
      status: "posted",
      reversal_of: "",
      created_at: "2026-12-10T11:00:00.000Z",
    },
    {
      transaction_id: "tx_imp_1",
      user_id: "u_1",
      operation_id: "op_2",
      type: "expense",
      amount_paise: 24950,
      source_wallet_id: "w_bank",
      destination_wallet_id: "",
      category_id: "cat_food",
      contact_id: "",
      debt_id: "",
      payment_method: "gpay",
      merchant: "Swiggy",
      note: "",
      occurred_at: "2026-12-10T07:45:00.000Z",
      source: "pdf_import",
      external_reference: "634512345678",
      import_batch_id: "batch_1",
      status: "posted",
      reversal_of: "",
      created_at: "2026-12-10T08:00:00.000Z",
    },
  ];

  it("blocks exact external references and suggests linking matching manual records", () => {
    const exact = detectDuplicateCandidate(
      {
        occurred_at: "2026-12-10T07:45:00.000Z",
        amount_paise: 24950,
        direction: "debit",
        merchant: "Swiggy",
        external_reference: "634512345678",
      },
      existing
    );
    expect(exact.status).toBe("exact_duplicate");

    const manualMatch = detectDuplicateCandidate(
      {
        occurred_at: "2026-12-10T12:00:00.000Z",
        amount_paise: 15000,
        direction: "debit",
        merchant: "ABC Restaurant",
        external_reference: "999888777666",
      },
      existing
    );
    expect(manualMatch.status).toBe("possible_manual_match");
    expect(manualMatch.matched_transaction_id).toBe("tx_manual_1");

    // Same amount on the same day at a DIFFERENT merchant must NOT be flagged duplicate
    const distinctSameAmount = detectDuplicateCandidate(
      {
        occurred_at: "2026-12-10T14:00:00.000Z",
        amount_paise: 15000,
        direction: "debit",
        merchant: "Metro Station",
        external_reference: "999888777111",
      },
      existing
    );
    expect(distinctSameAmount.status).toBe("unique");
  });

  it("suggests categories deterministically from rules and keywords", () => {
    const swiggy = suggestCategoryForMerchant({
      merchant: "Swiggy Instamart",
      direction: "debit",
      categories: sampleCategories,
      merchantRules: [],
    });
    expect(swiggy.category_id).toBe("cat_food");

    const ksrtc = suggestCategoryForMerchant({
      merchant: "KSRTC Online",
      direction: "debit",
      categories: sampleCategories,
      merchantRules: [],
    });
    expect(ksrtc.category_id).toBe("cat_travel");
  });
});
