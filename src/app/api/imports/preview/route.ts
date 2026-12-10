import { NextRequest } from "next/server";
import { z } from "zod";
import { getAuthenticatedContext } from "@/lib/auth/session";
import { suggestCategoryForMerchant } from "@/lib/pdf-parser/categorizer";
import { detectDuplicateCandidate } from "@/lib/pdf-parser/dedupe";
import {
  assertSameOriginMutation,
  enforceApiRateLimit,
  handleApiError,
  privateJson,
} from "@/lib/security/api-utils";
import { TransactionTypeSchema } from "@/domain/validation/schemas";

const PreviewRequestSchema = z.object({
  file_fingerprint: z.string().min(8).max(128),
  rows: z
    .array(
      z.object({
        client_row_id: z.string().min(1),
        occurred_at: z.string().datetime({ offset: true }),
        amount_paise: z.number().int().positive(),
        direction: z.enum(["debit", "credit"]),
        suggested_type: TransactionTypeSchema,
        merchant: z.string().max(120),
        status: z.enum(["completed", "failed", "pending"]),
        external_reference: z.string().max(120).optional().default(""),
        wallet_hint: z.string().max(120).optional().default(""),
        needs_review: z.boolean(),
        review_reasons: z.array(z.string()),
      })
    )
    .max(5000),
});

export async function POST(req: NextRequest) {
  try {
    assertSameOriginMutation(req);
    const { user, service } = await getAuthenticatedContext();
    enforceApiRateLimit(req, `imports:preview:${user.user_id}`);

    const body = await req.json();
    const parsed = PreviewRequestSchema.parse(body);

    const snapshot = await service.getSnapshot();
    const userTxs = snapshot.transactions.filter((t) => t.user_id === user.user_id);
    const userWallets = snapshot.wallets.filter(
      (w) => w.user_id === user.user_id && w.status === "active"
    );
    const userCategories = snapshot.categories.filter(
      (c) => c.user_id === user.user_id && c.status === "active"
    );
    const userRules = snapshot.merchantRules.filter((r) => r.user_id === user.user_id);

    const defaultBankWallet =
      userWallets.find((w) => w.type === "bank") ?? userWallets[0];

    const alreadyImportedBatch = snapshot.importBatches.find(
      (b) =>
        b.user_id === user.user_id &&
        b.file_fingerprint === parsed.file_fingerprint &&
        b.status === "committed"
    );

    const enrichedRows = parsed.rows.map((row) => {
      // Map wallet from hint if bank name / last digits match
      let matchedWallet = defaultBankWallet;
      if (row.wallet_hint) {
        const hintLower = row.wallet_hint.toLowerCase();
        const found = userWallets.find(
          (w) =>
            (w.bank_name && hintLower.includes(w.bank_name.toLowerCase())) ||
            (w.masked_identifier &&
              hintLower.includes(w.masked_identifier.slice(-4).toLowerCase())) ||
            hintLower.includes(w.name.toLowerCase())
        );
        if (found) matchedWallet = found;
      }

      const duplicate = detectDuplicateCandidate(
        {
          occurred_at: row.occurred_at,
          amount_paise: row.amount_paise,
          direction: row.direction,
          merchant: row.merchant,
          external_reference: row.external_reference,
          wallet_id: matchedWallet?.wallet_id,
        },
        userTxs
      );

      const catSuggestion = suggestCategoryForMerchant({
        merchant: row.merchant,
        direction: row.direction,
        categories: userCategories,
        merchantRules: userRules,
      });

      const isPreOpening =
        matchedWallet &&
        Date.parse(row.occurred_at) < Date.parse(matchedWallet.opening_balance_at);

      return {
        ...row,
        wallet_id: matchedWallet?.wallet_id ?? "",
        category_id: catSuggestion.category_id,
        category_name: catSuggestion.category_name,
        duplicate,
        is_before_opening_balance: Boolean(isPreOpening),
        default_skip:
          row.status !== "completed" ||
          duplicate.status === "exact_duplicate" ||
          Boolean(isPreOpening),
      };
    });

    return privateJson({
      already_imported_batch: alreadyImportedBatch ?? null,
      rows: enrichedRows,
      wallets: userWallets,
      categories: userCategories,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
