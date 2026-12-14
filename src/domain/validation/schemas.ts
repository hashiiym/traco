import { z } from "zod";
import { sanitizeExternalHttpUrl } from "@/lib/security/sanitize";

export const WalletTypeSchema = z.enum([
  "cash",
  "bank",
  "savings",
  "upi_lite",
  "custom",
]);

export const TransactionTypeSchema = z.enum([
  "income",
  "expense",
  "transfer",
  "lend",
  "borrow",
  "repayment_received",
  "debt_repayment",
  "refund",
  "balance_adjustment",
]);

export const PaymentMethodSchema = z.enum([
  "cash",
  "gpay",
  "upi",
  "bank_transfer",
  "card",
  "other",
]);

export const CreateWalletSchema = z.object({
  operation_id: z.string().min(8).max(100),
  name: z.string().trim().min(1, "Wallet name is required").max(80),
  type: WalletTypeSchema,
  bank_name: z.string().trim().max(80).optional().default(""),
  masked_identifier: z.string().trim().max(24).optional().default(""),
  opening_balance_paise: z.number().int().finite(),
  opening_balance_at: z.string().datetime({ offset: true }),
});

export const UpdateWalletSchema = z.object({
  operation_id: z.string().min(8).max(100),
  name: z.string().trim().min(1).max(80).optional(),
  type: WalletTypeSchema.optional(),
  bank_name: z.string().trim().max(80).optional(),
  masked_identifier: z.string().trim().max(24).optional(),
  opening_balance_paise: z.number().int().finite().optional(),
  opening_balance_at: z.string().datetime({ offset: true }).optional(),
  status: z.enum(["active", "archived"]).optional(),
});

export const ReconcileWalletSchema = z.object({
  operation_id: z.string().min(8).max(100),
  observed_balance_paise: z.number().int().finite(),
  note: z.string().trim().max(240).optional().default("Balance reconciliation"),
  reconciled_at: z.string().datetime({ offset: true }).optional(),
});

export const CreateTransactionSchema = z.object({
  operation_id: z.string().min(8).max(100),
  type: TransactionTypeSchema,
  amount_paise: z.number().int().positive("Amount must be greater than zero"),
  source_wallet_id: z.string().optional().default(""),
  destination_wallet_id: z.string().optional().default(""),
  category_id: z.string().optional().default(""),
  contact_id: z.string().optional().default(""),
  debt_id: z.string().optional().default(""),
  payment_method: PaymentMethodSchema.default("gpay"),
  merchant: z.string().trim().max(120).optional().default(""),
  note: z.string().trim().max(240).optional().default(""),
  occurred_at: z.string().datetime({ offset: true }),
  external_reference: z.string().trim().max(120).optional().default(""),
  due_at: z.string().optional().default(""),
});

export const CorrectTransactionSchema = z.object({
  operation_id: z.string().min(8).max(100),
  type: TransactionTypeSchema.optional(),
  amount_paise: z.number().int().positive().optional(),
  source_wallet_id: z.string().optional(),
  destination_wallet_id: z.string().optional(),
  category_id: z.string().optional(),
  payment_method: PaymentMethodSchema.optional(),
  merchant: z.string().trim().max(120).optional(),
  note: z.string().trim().max(240).optional(),
  occurred_at: z.string().datetime({ offset: true }).optional(),
});

export const CreateContactSchema = z.object({
  operation_id: z.string().min(8).max(100),
  name: z.string().trim().min(1, "Name is required").max(80),
  nickname: z.string().trim().max(60).optional().default(""),
  note: z.string().trim().max(240).optional().default(""),
});

export const CreateDebtSchema = z.object({
  operation_id: z.string().min(8).max(100),
  contact_id: z.string().min(1, "Person is required"),
  direction: z.enum(["lent", "borrowed"]),
  amount_paise: z.number().int().positive("Amount must be greater than zero"),
  wallet_id: z.string().optional().default(""),
  payment_method: PaymentMethodSchema.optional().default("gpay"),
  occurred_at: z.string().datetime({ offset: true }),
  due_at: z.string().optional().default(""),
  note: z.string().trim().max(240).optional().default(""),
  is_opening_balance: z.boolean().optional().default(false),
});

export const SettleDebtSchema = z.object({
  operation_id: z.string().min(8).max(100),
  amount_paise: z.number().int().positive("Repayment amount must be greater than zero"),
  wallet_id: z.string().min(1, "Wallet is required"),
  payment_method: PaymentMethodSchema.optional().default("gpay"),
  occurred_at: z.string().datetime({ offset: true }),
  note: z.string().trim().max(240).optional().default(""),
});

export const CreateBudgetSchema = z.object({
  operation_id: z.string().min(8).max(100),
  category_id: z.string().min(1),
  month: z.string().regex(/^\d{4}-\d{2}$/, "Month must be YYYY-MM"),
  limit_paise: z.number().int().nonnegative(),
});

export const CreateCategorySchema = z.object({
  operation_id: z.string().min(8).max(100),
  name: z.string().trim().min(1).max(60),
  type: z.enum(["expense", "income"]),
  icon: z.string().trim().max(40).optional().default("Tag"),
  colour: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional().default("#202123"),
});

export const OnboardingSchema = z.object({
  operation_id: z.string().min(8).max(100),
  display_name: z.string().trim().min(1, "Display name is required").max(80),
  opening_balance_at: z.string().datetime({ offset: true }),
  cash_wallet_name: z.string().trim().min(1).max(60).default("Cash in hand"),
  cash_opening_balance_paise: z.number().int().nonnegative(),
  bank_wallets: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(80),
        type: z.enum(["bank", "savings", "upi_lite", "custom"]).default("bank"),
        bank_name: z.string().trim().max(80).optional().default(""),
        masked_identifier: z.string().trim().max(24).optional().default(""),
        opening_balance_paise: z.number().int(),
      })
    )
    .min(1, "Add at least one bank or digital wallet"),
  monthly_budget_paise: z.number().int().nonnegative().optional(),
  existing_debts: z
    .array(
      z.object({
        person_name: z.string().trim().min(1).max(80),
        direction: z.enum(["lent", "borrowed"]),
        amount_paise: z.number().int().positive(),
        note: z.string().trim().max(200).optional().default(""),
      })
    )
    .optional()
    .default([]),
});

export const ImportCandidateSchema = z.object({
  client_row_id: z.string().min(1),
  occurred_at: z.string().datetime({ offset: true }),
  amount_paise: z.number().int().positive(),
  direction: z.enum(["debit", "credit"]),
  type: TransactionTypeSchema,
  merchant: z.string().trim().max(120),
  status: z.enum(["completed", "failed", "pending"]),
  external_reference: z.string().trim().max(120).optional().default(""),
  wallet_id: z.string().optional().default(""),
  destination_wallet_id: z.string().optional().default(""),
  category_id: z.string().optional().default(""),
  payment_method: PaymentMethodSchema.default("gpay"),
  note: z.string().trim().max(240).optional().default(""),
  link_transaction_id: z.string().optional().default(""),
  skip: z.boolean().optional().default(false),
  learn_merchant_rule: z.boolean().optional().default(false),
});

export const ImportCommitSchema = z.object({
  operation_id: z.string().min(8).max(100),
  file_fingerprint: z.string().min(8).max(128),
  period_start: z.string(),
  period_end: z.string(),
  parser_version: z.string().min(1).max(32),
  rows: z.array(ImportCandidateSchema).max(5000),
});

export const SavingsDepositSchema = z.object({
  operation_id: z.string().min(8).max(100),
  amount_paise: z.number().int().positive("Amount must be greater than zero"),
  source_wallet_id: z.string().min(1, "Source wallet is required"),
  destination_wallet_id: z.string().min(1, "Destination savings wallet is required"),
  goal_id: z.string().optional().default(""),
  payment_method: PaymentMethodSchema.optional().default("bank_transfer"),
  note: z.string().trim().max(240).optional().default(""),
  occurred_at: z.string().datetime({ offset: true }),
});

export const SavingsWithdrawSchema = z.object({
  operation_id: z.string().min(8).max(100),
  amount_paise: z.number().int().positive("Amount must be greater than zero"),
  source_wallet_id: z.string().min(1, "Source savings wallet is required"),
  destination_wallet_id: z.string().min(1, "Destination wallet is required"),
  goal_id: z.string().optional().default(""),
  payment_method: PaymentMethodSchema.optional().default("bank_transfer"),
  note: z.string().trim().max(240).optional().default(""),
  occurred_at: z.string().datetime({ offset: true }),
});

export const UpsertSavingsTargetSchema = z.object({
  operation_id: z.string().min(8).max(100),
  month: z
    .string()
    .regex(/^(\d{4}-\d{2}|default)$/, "Month must be YYYY-MM or default")
    .optional(),
  target_paise: z.number().int().nonnegative().optional(),
  exclude_savings_from_safe_to_spend: z.boolean().optional(),
});

export const CreateSavingsGoalSchema = z.object({
  operation_id: z.string().min(8).max(100),
  name: z.string().trim().min(1, "Goal name is required").max(80),
  target_amount_paise: z
    .number()
    .int()
    .positive("Target amount must be greater than zero"),
  target_date: z
    .string()
    .regex(/^(\d{4}-\d{2}-\d{2})?$/, "Target date must be YYYY-MM-DD")
    .optional()
    .default(""),
  linked_wallet_id: z.string().min(1, "Linked savings wallet is required"),
  icon: z.string().trim().max(40).optional().default("Target"),
  description: z.string().trim().max(240).optional().default(""),
  initial_allocation_paise: z.number().int().nonnegative().optional().default(0),
});

export const UpdateSavingsGoalSchema = z.object({
  operation_id: z.string().min(8).max(100),
  name: z.string().trim().min(1).max(80).optional(),
  target_amount_paise: z.number().int().positive().optional(),
  target_date: z
    .string()
    .regex(/^(\d{4}-\d{2}-\d{2})?$/, "Target date must be YYYY-MM-DD")
    .optional(),
  icon: z.string().trim().max(40).optional(),
  description: z.string().trim().max(240).optional(),
  status: z.enum(["active", "completed", "archived"]).optional(),
  allocation_delta_paise: z.number().int().optional(),
});

export const WishlistPrioritySchema = z.enum(["high", "medium", "low"]);

const SafeHttpUrlSchema = z
  .string()
  .trim()
  .max(500)
  .transform((val, ctx) => {
    if (!val) return "";
    try {
      return sanitizeExternalHttpUrl(val);
    } catch {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "URLs must start with http:// or https://",
      });
      return z.NEVER;
    }
  });

export const CreateWishlistItemSchema = z.object({
  operation_id: z.string().min(8).max(100),
  item_name: z.string().trim().min(1, "Item name is required").max(120),
  category_id: z.string().trim().max(80).optional().default(""),
  estimated_price_paise: z
    .number()
    .int()
    .positive("Estimated price must be greater than zero"),
  product_url: SafeHttpUrlSchema.optional().default(""),
  product_image_url: SafeHttpUrlSchema.optional().default(""),
  priority: WishlistPrioritySchema.optional().default("medium"),
  target_purchase_date: z
    .string()
    .regex(/^(\d{4}-\d{2}-\d{2})?$/, "Target date must be YYYY-MM-DD")
    .optional()
    .default(""),
  linked_goal_id: z.string().trim().max(80).optional().default(""),
  create_goal_wallet_id: z.string().trim().max(80).optional().default(""),
  notes: z.string().trim().max(300).optional().default(""),
});

export const UpdateWishlistItemSchema = z.object({
  operation_id: z.string().min(8).max(100),
  item_name: z.string().trim().min(1, "Item name is required").max(120).optional(),
  category_id: z.string().trim().max(80).optional(),
  estimated_price_paise: z
    .number()
    .int()
    .positive("Estimated price must be greater than zero")
    .optional(),
  product_url: SafeHttpUrlSchema.optional(),
  product_image_url: SafeHttpUrlSchema.optional(),
  priority: WishlistPrioritySchema.optional(),
  target_purchase_date: z
    .string()
    .regex(/^(\d{4}-\d{2}-\d{2})?$/, "Target date must be YYYY-MM-DD")
    .optional(),
  linked_goal_id: z.string().trim().max(80).optional(),
  create_goal_wallet_id: z.string().trim().max(80).optional(),
  notes: z.string().trim().max(300).optional(),
  status: z.enum(["planned", "cancelled"]).optional(),
});

export const MarkWishlistPurchasedSchema = z.discriminatedUnion("mode", [
  z.object({
    operation_id: z.string().min(8).max(100),
    mode: z.literal("new_expense"),
    amount_paise: z
      .number()
      .int()
      .positive("Actual purchase price must be greater than zero"),
    source_wallet_id: z.string().min(1, "Source wallet is required"),
    category_id: z.string().min(1, "Category is required"),
    payment_method: PaymentMethodSchema,
    occurred_at: z.string().datetime({ offset: true }),
    merchant: z.string().trim().max(120).optional().default(""),
    note: z.string().trim().max(240).optional().default(""),
  }),
  z.object({
    operation_id: z.string().min(8).max(100),
    mode: z.literal("link_existing"),
    existing_transaction_id: z.string().min(1, "Select an expense transaction to link"),
  }),
]);

export const WishlistOperationSchema = z.object({
  operation_id: z.string().min(8).max(100),
});
