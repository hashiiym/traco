import { randomUUID } from "crypto";
import {
  assertCashWalletNonNegative,
  buildLedgerEntriesForTransaction,
  buildNewTransactionRecord,
  buildReversalLedgerEntries,
  computeWalletBalancePaise,
  computeWalletsWithBalances,
  isDisplayableTransaction,
} from "@/domain/finance/engine";
import { buildDefaultCategoriesForUser } from "@/domain/finance/defaults";
import { computeContactSummaries, computeDebtWithBalance } from "@/domain/debts/engine";
import {
  computeSavingsOverview,
  isSavingsWallet,
  type SavingsOverview,
} from "@/domain/savings/engine";
import {
  computeWishlistOverview,
  type WishlistOverview,
} from "@/domain/wishlist/engine";
import { normalizeMerchantKey } from "@/lib/security/sanitize";
import { getIstMonthKey, nowUtcIso } from "@/lib/utils/dates";
import type {
  BudgetRecord,
  CategoryRecord,
  ContactRecord,
  DatabaseSnapshot,
  DebtRecord,
  GoalAllocationRecord,
  ImportBatchRecord,
  LedgerEntryRecord,
  MerchantRuleRecord,
  PaymentMethod,
  ReconciliationRecord,
  SavingsGoalRecord,
  SavingsGoalStatus,
  SavingsTargetRecord,
  SettingRecord,
  SettlementRecord,
  TransactionRecord,
  TransactionType,
  UserRecord,
  WalletRecord,
  WalletType,
  WishlistItemRecord,
  WishlistPriority,
} from "@/types/domain";
import type { RepositoryMutation, TracoRepository } from "./types";

export class DomainConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DomainConflictError";
  }
}

export class DomainNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DomainNotFoundError";
  }
}

export class DomainValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DomainValidationError";
  }
}

export class IdentityConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IdentityConflictError";
  }
}

export class TracoService {
  constructor(private readonly repo: TracoRepository) {}

  async getSnapshot(): Promise<DatabaseSnapshot> {
    return this.repo.getSnapshot();
  }

  /**
   * Resolves or safely migrates an authenticated Clerk identity to an existing
   * Traco internal user record without modifying financial records, wallet balances,
   * onboarding state, default categories, or existing Google OAuth subjects.
   */
  async ensureClerkUserIdentity(identity: {
    clerk_user_id: string;
    email: string;
    display_name: string;
    google_subject: string;
  }): Promise<UserRecord> {
    const normalizedEmail = identity.email.trim().toLowerCase();
    const clerkUserId = identity.clerk_user_id.trim();
    const snapshot = await this.repo.getSnapshot();

    const isRealClerkId = Boolean(clerkUserId && !clerkUserId.startsWith("dev_"));

    if (isRealClerkId) {
      const mappedSetting = snapshot.settings.find(
        (s) => s.setting_key === "clerk_user_id" && s.setting_value === clerkUserId
      );
      if (mappedSetting) {
        const mappedUser = snapshot.users.find(
          (u) => u.user_id === mappedSetting.user_id
        );
        if (!mappedUser) {
          throw new IdentityConflictError(
            "Clerk identity mapping references a missing user record."
          );
        }
        if (mappedUser.email.trim().toLowerCase() !== normalizedEmail) {
          throw new IdentityConflictError(
            "Clerk user ID is mapped to a different authorized email."
          );
        }
        return mappedUser;
      }
    }

    const emailMatches = snapshot.users.filter(
      (u) => u.email.trim().toLowerCase() === normalizedEmail
    );
    if (emailMatches.length > 1) {
      throw new IdentityConflictError(
        "Multiple user records match this email; ambiguous identity rejected."
      );
    }

    const existing =
      emailMatches[0] ??
      (identity.google_subject
        ? snapshot.users.find((u) => u.google_subject === identity.google_subject)
        : undefined);

    if (existing) {
      if (existing.email.trim().toLowerCase() !== normalizedEmail) {
        throw new IdentityConflictError(
          "Matched user email conflicts with authenticated identity."
        );
      }
      if (
        existing.google_subject &&
        identity.google_subject &&
        existing.google_subject !== identity.google_subject
      ) {
        throw new IdentityConflictError(
          "Existing Google subject identifier conflicts with authenticated account."
        );
      }

      if (isRealClerkId) {
        const existingClerkMapping = snapshot.settings.find(
          (s) =>
            s.user_id === existing.user_id && s.setting_key === "clerk_user_id"
        );
        if (existingClerkMapping && existingClerkMapping.setting_value !== clerkUserId) {
          throw new IdentityConflictError(
            "This Traco user is already linked to a different Clerk identity."
          );
        }
        if (!existingClerkMapping) {
          const now = nowUtcIso();
          await this.repo.commitMutation({
            operation_id: `clerk_map_${existing.user_id}_${clerkUserId}`,
            user_id: existing.user_id,
            action: "clerk_identity_link",
            resource_type: "User",
            resource_id: existing.user_id,
            appends: {
              settings: [
                {
                  user_id: existing.user_id,
                  setting_key: "clerk_user_id",
                  setting_value: clerkUserId,
                  updated_at: now,
                },
                {
                  user_id: existing.user_id,
                  setting_key: "clerk_identity_mapping_version",
                  setting_value: "1.0.0",
                  updated_at: now,
                },
              ],
            },
          });
        }
      }

      return existing;
    }

    const userId = randomUUID();
    const now = nowUtcIso();
    const user: UserRecord = {
      user_id: userId,
      google_subject: identity.google_subject || "",
      email: normalizedEmail,
      display_name:
        identity.display_name || normalizedEmail.split("@")[0] || "Traco User",
      currency: "INR",
      timezone: "Asia/Kolkata",
      created_at: now,
      status: "active",
    };
    const defaultCategories = buildDefaultCategoriesForUser(userId);
    const bootstrapSettings = isRealClerkId
      ? [
          {
            user_id: userId,
            setting_key: "clerk_user_id",
            setting_value: clerkUserId,
            updated_at: now,
          },
          {
            user_id: userId,
            setting_key: "clerk_identity_mapping_version",
            setting_value: "1.0.0",
            updated_at: now,
          },
        ]
      : [];

    await this.repo.commitMutation({
      operation_id: `bootstrap_${userId}`,
      user_id: userId,
      action: "user_bootstrap",
      resource_type: "User",
      resource_id: userId,
      appends: {
        users: [user],
        categories: defaultCategories,
        ...(bootstrapSettings.length > 0 ? { settings: bootstrapSettings } : {}),
      },
    });

    return user;
  }

  /**
   * Ensures an authenticated user record exists in TRACO_DATABASE.
   * Seeds default categories on first creation.
   */
  async ensureUser(identity: {
    google_subject: string;
    email: string;
    display_name: string;
  }): Promise<UserRecord> {
    return this.ensureClerkUserIdentity({
      clerk_user_id: "",
      email: identity.email,
      display_name: identity.display_name,
      google_subject: identity.google_subject,
    });
  }

  async completeOnboarding(
    userId: string,
    input: {
      operation_id: string;
      display_name: string;
      opening_balance_at: string;
      cash_wallet_name: string;
      cash_opening_balance_paise: number;
      bank_wallets: Array<{
        name: string;
        type: "bank" | "savings" | "upi_lite" | "custom";
        bank_name: string;
        masked_identifier: string;
        opening_balance_paise: number;
      }>;
      monthly_budget_paise?: number;
      existing_debts: Array<{
        person_name: string;
        direction: "lent" | "borrowed";
        amount_paise: number;
        note: string;
      }>;
    }
  ): Promise<{ user_id: string; wallets_created: number }> {
    const snapshot = await this.repo.getSnapshot();
    const user = snapshot.users.find((u) => u.user_id === userId);
    if (!user) throw new DomainNotFoundError("User record not found");

    const existingWallets = snapshot.wallets.filter((w) => w.user_id === userId);
    if (existingWallets.length > 0) {
      return { user_id: userId, wallets_created: existingWallets.length };
    }

    const now = nowUtcIso();
    const wallets: WalletRecord[] = [
      {
        wallet_id: randomUUID(),
        user_id: userId,
        name: input.cash_wallet_name,
        type: "cash",
        bank_name: "",
        masked_identifier: "",
        opening_balance_paise: input.cash_opening_balance_paise,
        opening_balance_at: input.opening_balance_at,
        status: "active",
        created_at: now,
      },
      ...input.bank_wallets.map((bw) => ({
        wallet_id: randomUUID(),
        user_id: userId,
        name: bw.name,
        type: bw.type,
        bank_name: bw.bank_name,
        masked_identifier: bw.masked_identifier,
        opening_balance_paise: bw.opening_balance_paise,
        opening_balance_at: input.opening_balance_at,
        status: "active" as const,
        created_at: now,
      })),
    ];

    const budgets: BudgetRecord[] = [];
    if (input.monthly_budget_paise && input.monthly_budget_paise > 0) {
      budgets.push({
        budget_id: randomUUID(),
        user_id: userId,
        category_id: "overall",
        month: getIstMonthKey(new Date()),
        limit_paise: input.monthly_budget_paise,
        created_at: now,
      });
    }

    // Existing debts recorded during onboarding must NOT alter wallet balances.
    const contacts: ContactRecord[] = [];
    const debts: DebtRecord[] = [];
    for (const ed of input.existing_debts) {
      let contact = contacts.find(
        (c) => c.name.toLowerCase() === ed.person_name.trim().toLowerCase()
      );
      if (!contact) {
        contact = {
          contact_id: randomUUID(),
          user_id: userId,
          name: ed.person_name.trim(),
          nickname: "",
          note: ed.note,
          status: "active",
          created_at: now,
        };
        contacts.push(contact);
      }
      debts.push({
        debt_id: randomUUID(),
        user_id: userId,
        contact_id: contact.contact_id,
        direction: ed.direction,
        original_amount_paise: ed.amount_paise,
        opening_transaction_id: "onboarding",
        due_at: "",
        created_at: now,
        status: "open",
      });
    }

    // Ensure default categories exist if somehow absent
    const hasCategories = snapshot.categories.some((c) => c.user_id === userId);
    const categories = hasCategories ? [] : buildDefaultCategoriesForUser(userId);

    await this.repo.commitMutation({
      operation_id: input.operation_id,
      user_id: userId,
      action: "complete_onboarding",
      resource_type: "User",
      resource_id: userId,
      updates: [
        {
          sheet: "Users",
          idColumn: "user_id",
          idValue: userId,
          updates: { display_name: input.display_name },
        },
      ],
      appends: {
        wallets,
        budgets,
        contacts,
        debts,
        categories,
        settings: [
          {
            user_id: userId,
            setting_key: "onboarding_completed",
            setting_value: "true",
            updated_at: now,
          },
        ],
      },
    });

    return { user_id: userId, wallets_created: wallets.length };
  }

  async createWallet(
    userId: string,
    input: {
      operation_id: string;
      name: string;
      type: WalletRecord["type"];
      bank_name: string;
      masked_identifier: string;
      opening_balance_paise: number;
      opening_balance_at: string;
    }
  ): Promise<WalletRecord> {
    if (input.type === "cash" && input.opening_balance_paise < 0) {
      throw new DomainValidationError("Cash wallet opening balance cannot be negative");
    }
    const wallet: WalletRecord = {
      wallet_id: randomUUID(),
      user_id: userId,
      name: input.name,
      type: input.type,
      bank_name: input.bank_name,
      masked_identifier: input.masked_identifier,
      opening_balance_paise: input.opening_balance_paise,
      opening_balance_at: input.opening_balance_at,
      status: "active",
      created_at: nowUtcIso(),
    };
    await this.repo.commitMutation({
      operation_id: input.operation_id,
      user_id: userId,
      action: "create_wallet",
      resource_type: "Wallet",
      resource_id: wallet.wallet_id,
      appends: { wallets: [wallet] },
    });
    return wallet;
  }

  async updateWallet(
    userId: string,
    walletId: string,
    input: {
      operation_id: string;
      name?: string;
      type?: WalletType;
      bank_name?: string;
      masked_identifier?: string;
      opening_balance_paise?: number;
      opening_balance_at?: string;
      status?: "active" | "archived";
    }
  ): Promise<void> {
    const snapshot = await this.repo.getSnapshot();
    const wallet = snapshot.wallets.find(
      (w) => w.wallet_id === walletId && w.user_id === userId
    );
    if (!wallet) throw new DomainNotFoundError("Wallet not found");

    const updates: Record<string, string | number> = {};
    if (input.name !== undefined) updates.name = input.name;
    if (input.type !== undefined && input.type !== wallet.type) {
      if (wallet.type === "cash" || input.type === "cash") {
        throw new DomainValidationError("Cash wallets cannot change wallet type");
      }
      updates.type = input.type;
    }
    if (input.bank_name !== undefined) updates.bank_name = input.bank_name;
    if (input.masked_identifier !== undefined) updates.masked_identifier = input.masked_identifier;
    if (input.opening_balance_paise !== undefined) {
      if (wallet.type === "cash" && input.opening_balance_paise < 0) {
        throw new DomainValidationError("Cash wallet opening balance cannot be negative");
      }
      updates.opening_balance_paise = input.opening_balance_paise;
    }
    if (input.opening_balance_at !== undefined) {
      updates.opening_balance_at = input.opening_balance_at;
    }
    if (input.status !== undefined) updates.status = input.status;

    await this.repo.commitMutation({
      operation_id: input.operation_id,
      user_id: userId,
      action: "update_wallet",
      resource_type: "Wallet",
      resource_id: walletId,
      updates: [
        {
          sheet: "Wallets",
          idColumn: "wallet_id",
          idValue: walletId,
          updates,
        },
      ],
    });
  }

  async reconcileWallet(
    userId: string,
    walletId: string,
    input: {
      operation_id: string;
      observed_balance_paise: number;
      note: string;
      reconciled_at?: string;
    }
  ): Promise<{ reconciliation: ReconciliationRecord; difference_paise: number }> {
    const snapshot = await this.repo.getSnapshot();
    const wallet = snapshot.wallets.find(
      (w) => w.wallet_id === walletId && w.user_id === userId
    );
    if (!wallet) throw new DomainNotFoundError("Wallet not found");

    if (wallet.type === "cash" && input.observed_balance_paise < 0) {
      throw new DomainValidationError("Cash wallet balance cannot be negative");
    }

    const userTxs = snapshot.transactions.filter((t) => t.user_id === userId);
    const userEntries = snapshot.ledgerEntries.filter((e) => e.user_id === userId);
    const recorded = computeWalletBalancePaise(wallet, userTxs, userEntries);
    const diff = input.observed_balance_paise - recorded;
    const now = input.reconciled_at ?? nowUtcIso();

    const appends: RepositoryMutation["appends"] = {};
    let adjustmentTxId = "";

    if (diff !== 0) {
      adjustmentTxId = randomUUID();
      const absDiff = Math.abs(diff);
      const tx = buildNewTransactionRecord({
        transactionId: adjustmentTxId,
        userId,
        operationId: input.operation_id,
        type: "balance_adjustment",
        amountPaise: absDiff,
        sourceWalletId: diff < 0 ? walletId : "",
        destinationWalletId: diff > 0 ? walletId : "",
        paymentMethod: wallet.type === "cash" ? "cash" : "bank_transfer",
        merchant: "Balance reconciliation",
        note: input.note,
        occurredAt: now,
        source: "reconciliation",
        createdAt: now,
      });
      const entries = buildLedgerEntriesForTransaction({
        transactionId: adjustmentTxId,
        userId,
        type: "balance_adjustment",
        amountPaise: absDiff,
        sourceWalletId: tx.source_wallet_id,
        destinationWalletId: tx.destination_wallet_id,
        categoryId: "",
        debtId: "",
        createdAt: now,
        makeId: randomUUID,
      });
      appends.transactions = [tx];
      appends.ledgerEntries = entries;
    }

    const reconciliation: ReconciliationRecord = {
      reconciliation_id: randomUUID(),
      user_id: userId,
      wallet_id: walletId,
      recorded_balance_paise: recorded,
      observed_balance_paise: input.observed_balance_paise,
      difference_paise: diff,
      adjustment_transaction_id: adjustmentTxId,
      reconciled_at: now,
    };
    appends.reconciliations = [reconciliation];

    await this.repo.commitMutation({
      operation_id: input.operation_id,
      user_id: userId,
      action: "reconcile_wallet",
      resource_type: "Reconciliation",
      resource_id: reconciliation.reconciliation_id,
      appends,
    });

    return { reconciliation, difference_paise: diff };
  }

  async createTransaction(
    userId: string,
    input: {
      operation_id: string;
      type: TransactionType;
      amount_paise: number;
      source_wallet_id: string;
      destination_wallet_id: string;
      category_id: string;
      contact_id: string;
      debt_id: string;
      payment_method: PaymentMethod;
      merchant: string;
      note: string;
      occurred_at: string;
      external_reference?: string;
      due_at?: string;
    }
  ): Promise<{ transaction: TransactionRecord; debt?: DebtRecord }> {
    const snapshot = await this.repo.getSnapshot();
    const userWallets = snapshot.wallets.filter(
      (w) => w.user_id === userId && w.status === "active"
    );
    const userTxs = snapshot.transactions.filter((t) => t.user_id === userId);
    const userEntries = snapshot.ledgerEntries.filter((e) => e.user_id === userId);

    // Ownership checks
    if (input.source_wallet_id && !userWallets.some((w) => w.wallet_id === input.source_wallet_id)) {
      throw new DomainNotFoundError("Source wallet not found");
    }
    if (
      input.destination_wallet_id &&
      !userWallets.some((w) => w.wallet_id === input.destination_wallet_id)
    ) {
      throw new DomainNotFoundError("Destination wallet not found");
    }

    // Check external_reference duplicate if supplied
    const extRef = input.external_reference?.trim() ?? "";
    if (
      extRef &&
      userTxs.some(
        (t) =>
          isDisplayableTransaction(t) &&
          t.external_reference.trim().toLowerCase() === extRef.toLowerCase() &&
          t.amount_paise === input.amount_paise
      )
    ) {
      throw new DomainConflictError(`Duplicate external reference "${extRef}"`);
    }

    const now = nowUtcIso();
    const txId = randomUUID();
    let debtId = input.debt_id;
    let newDebt: DebtRecord | undefined;
    let newSettlement: SettlementRecord | undefined;
    const updates: RepositoryMutation["updates"] = [];

    if (input.type === "lend" || input.type === "borrow") {
      const contact = snapshot.contacts.find(
        (c) => c.contact_id === input.contact_id && c.user_id === userId
      );
      if (!contact) throw new DomainNotFoundError("Person/contact not found");

      debtId = randomUUID();
      newDebt = {
        debt_id: debtId,
        user_id: userId,
        contact_id: contact.contact_id,
        direction: input.type === "lend" ? "lent" : "borrowed",
        original_amount_paise: input.amount_paise,
        opening_transaction_id: txId,
        due_at: input.due_at ?? "",
        created_at: now,
        status: "open",
      };
    } else if (input.type === "repayment_received" || input.type === "debt_repayment") {
      const debt = snapshot.debts.find(
        (d) => d.debt_id === input.debt_id && d.user_id === userId
      );
      if (!debt) throw new DomainNotFoundError("Debt record not found");
      if (input.type === "repayment_received" && debt.direction !== "lent") {
        throw new DomainValidationError("Selected debt is not a receivable (lent) debt");
      }
      if (input.type === "debt_repayment" && debt.direction !== "borrowed") {
        throw new DomainValidationError("Selected debt is not a payable (borrowed) debt");
      }

      const debtBal = computeDebtWithBalance(debt, snapshot);
      if (input.amount_paise > debtBal.outstanding_paise) {
        throw new DomainValidationError(
          `Repayment exceeds outstanding balance (₹${(debtBal.outstanding_paise / 100).toFixed(2)})`
        );
      }

      newSettlement = {
        settlement_id: randomUUID(),
        user_id: userId,
        debt_id: debt.debt_id,
        transaction_id: txId,
        amount_paise: input.amount_paise,
        settled_at: input.occurred_at,
      };
      const remainingAfter = debtBal.outstanding_paise - input.amount_paise;
      updates.push({
        sheet: "Debts",
        idColumn: "debt_id",
        idValue: debt.debt_id,
        updates: { status: remainingAfter === 0 ? "settled" : "partial" },
      });
    }

    const tx = buildNewTransactionRecord({
      transactionId: txId,
      userId,
      operationId: input.operation_id,
      type: input.type,
      amountPaise: input.amount_paise,
      sourceWalletId: input.source_wallet_id,
      destinationWalletId: input.destination_wallet_id,
      categoryId: input.category_id,
      contactId: input.contact_id,
      debtId,
      paymentMethod: input.payment_method,
      merchant: input.merchant,
      note: input.note,
      occurredAt: input.occurred_at,
      source: "manual",
      externalReference: extRef,
      createdAt: now,
    });

    const entries = buildLedgerEntriesForTransaction({
      transactionId: txId,
      userId,
      type: input.type,
      amountPaise: input.amount_paise,
      sourceWalletId: input.source_wallet_id,
      destinationWalletId: input.destination_wallet_id,
      categoryId: input.category_id,
      debtId,
      createdAt: now,
      makeId: randomUUID,
    });

    try {
      assertCashWalletNonNegative(userWallets, userTxs, userEntries, tx, entries);
    } catch (err) {
      throw new DomainValidationError(
        err instanceof Error ? err.message : "Cash wallet cannot become negative"
      );
    }

    await this.repo.commitMutation({
      operation_id: input.operation_id,
      user_id: userId,
      action: `create_${input.type}`,
      resource_type: "Transaction",
      resource_id: txId,
      updates,
      appends: {
        transactions: [tx],
        ledgerEntries: entries,
        debts: newDebt ? [newDebt] : undefined,
        settlements: newSettlement ? [newSettlement] : undefined,
      },
    });

    return { transaction: tx, debt: newDebt };
  }

  async voidTransaction(
    userId: string,
    transactionId: string,
    operationId: string
  ): Promise<{ reversal_transaction_id: string }> {
    const snapshot = await this.repo.getSnapshot();
    const tx = snapshot.transactions.find(
      (t) => t.transaction_id === transactionId && t.user_id === userId
    );
    if (!tx) throw new DomainNotFoundError("Transaction not found");
    if (tx.status === "voided" || tx.reversal_of) {
      throw new DomainConflictError("Transaction is already voided");
    }

    const userWallets = snapshot.wallets.filter((w) => w.user_id === userId);
    const userTxs = snapshot.transactions.filter((t) => t.user_id === userId);
    const userEntries = snapshot.ledgerEntries.filter((e) => e.user_id === userId);

    const updates: RepositoryMutation["updates"] = [
      {
        sheet: "Transactions",
        idColumn: "transaction_id",
        idValue: tx.transaction_id,
        updates: { status: "voided" },
      },
    ];

    // Protect debt integrity: block voiding an opening lend/borrow if active repayments exist
    if (tx.type === "lend" || tx.type === "borrow") {
      const debt = snapshot.debts.find(
        (d) => d.opening_transaction_id === tx.transaction_id && d.user_id === userId
      );
      if (debt) {
        const postedTxIds = new Set(
          userTxs.filter(isDisplayableTransaction).map((t) => t.transaction_id)
        );
        const hasActiveSettlements = snapshot.settlements.some(
          (s) =>
            s.user_id === userId &&
            s.debt_id === debt.debt_id &&
            postedTxIds.has(s.transaction_id)
        );
        if (hasActiveSettlements) {
          throw new DomainConflictError(
            "Cannot void a debt transaction that has dependent repayments. Void the repayments first."
          );
        }
        updates.push({
          sheet: "Debts",
          idColumn: "debt_id",
          idValue: debt.debt_id,
          updates: { status: "voided" },
        });
      }
    }

    // If voiding a repayment, update the parent debt's status
    if (tx.type === "repayment_received" || tx.type === "debt_repayment") {
      const debt = snapshot.debts.find(
        (d) => d.debt_id === tx.debt_id && d.user_id === userId
      );
      if (debt) {
        const simulatedSnapshot: DatabaseSnapshot = {
          ...snapshot,
          transactions: snapshot.transactions.map((t) =>
            t.transaction_id === tx.transaction_id ? { ...t, status: "voided" } : t
          ),
        };
        const nextDebtBal = computeDebtWithBalance(debt, simulatedSnapshot);
        updates.push({
          sheet: "Debts",
          idColumn: "debt_id",
          idValue: debt.debt_id,
          updates: { status: nextDebtBal.status },
        });
      }
    }

    const origEntries = userEntries.filter((e) => e.transaction_id === tx.transaction_id);
    const origGoalAllocations = snapshot.goalAllocations.filter(
      (a) => a.user_id === userId && a.transaction_id === tx.transaction_id
    );
    const now = nowUtcIso();
    const reversalId = randomUUID();
    const reversalTx = buildNewTransactionRecord({
      transactionId: reversalId,
      userId,
      operationId,
      type: tx.type,
      amountPaise: tx.amount_paise,
      sourceWalletId: tx.source_wallet_id,
      destinationWalletId: tx.destination_wallet_id,
      categoryId: tx.category_id,
      contactId: tx.contact_id,
      debtId: tx.debt_id,
      paymentMethod: tx.payment_method,
      merchant: tx.merchant,
      note: `Void reversal of ${tx.transaction_id}`,
      occurredAt: tx.occurred_at, // Preserve original timestamp so opening_balance_at cutoff aligns
      source: tx.source,
      externalReference: "",
      importBatchId: tx.import_batch_id,
      reversalOf: tx.transaction_id,
      createdAt: now,
    });
    const reversalEntries = buildReversalLedgerEntries(origEntries, reversalId, now, randomUUID);
    const reversalGoalAllocations: GoalAllocationRecord[] = origGoalAllocations.map(
      (alloc) => ({
        allocation_id: randomUUID(),
        user_id: userId,
        goal_id: alloc.goal_id,
        wallet_id: alloc.wallet_id,
        transaction_id: reversalId,
        signed_amount_paise: -alloc.signed_amount_paise,
        created_at: now,
      })
    );

    try {
      assertCashWalletNonNegative(userWallets, userTxs, userEntries, reversalTx, reversalEntries);
    } catch (err) {
      throw new DomainValidationError(
        err instanceof Error ? err.message : "Voiding would make cash wallet negative"
      );
    }

    // Revert any purchased wishlist item linked to this transaction back to planned
    for (const wish of snapshot.wishlist) {
      if (
        wish.user_id === userId &&
        wish.status === "purchased" &&
        wish.linked_transaction_id === tx.transaction_id
      ) {
        updates.push({
          sheet: "Wishlist",
          idColumn: "wishlist_id",
          idValue: wish.wishlist_id,
          updates: {
            status: "planned",
            actual_purchase_paise: 0,
            purchased_at: "",
            linked_transaction_id: "",
            updated_at: now,
          },
        });
      }
    }

    await this.repo.commitMutation({
      operation_id: operationId,
      user_id: userId,
      action: "void_transaction",
      resource_type: "Transaction",
      resource_id: tx.transaction_id,
      updates,
      appends: {
        transactions: [reversalTx],
        ledgerEntries: reversalEntries,
        ...(reversalGoalAllocations.length > 0
          ? { goalAllocations: reversalGoalAllocations }
          : {}),
      },
    });

    return { reversal_transaction_id: reversalId };
  }

  /**
   * Atomically corrects a transaction by reversing the original and posting the corrected replacement
   * inside a single serialized Apps Script / repository mutation.
   */
  async correctTransaction(
    userId: string,
    transactionId: string,
    input: {
      operation_id: string;
      type?: TransactionType;
      amount_paise?: number;
      source_wallet_id?: string;
      destination_wallet_id?: string;
      category_id?: string;
      payment_method?: PaymentMethod;
      merchant?: string;
      note?: string;
      occurred_at?: string;
    }
  ): Promise<{ transaction: TransactionRecord }> {
    const snapshot = await this.repo.getSnapshot();
    const orig = snapshot.transactions.find(
      (t) => t.transaction_id === transactionId && t.user_id === userId
    );
    if (!orig) throw new DomainNotFoundError("Transaction not found");
    if (orig.status === "voided" || orig.reversal_of) {
      throw new DomainConflictError("Cannot edit a voided transaction");
    }
    if (
      orig.type === "lend" ||
      orig.type === "borrow" ||
      orig.type === "repayment_received" ||
      orig.type === "debt_repayment"
    ) {
      throw new DomainValidationError(
        "Debt transactions should be voided and re-recorded from the People ledger to preserve settlement integrity"
      );
    }

    const userWallets = snapshot.wallets.filter(
      (w) => w.user_id === userId && w.status === "active"
    );
    const userTxs = snapshot.transactions.filter((t) => t.user_id === userId);
    const userEntries = snapshot.ledgerEntries.filter((e) => e.user_id === userId);

    const nextType = input.type ?? orig.type;
    const nextAmount = input.amount_paise ?? orig.amount_paise;
    const nextSourceWallet = input.source_wallet_id ?? orig.source_wallet_id;
    const nextDestWallet = input.destination_wallet_id ?? orig.destination_wallet_id;
    const nextCategory = input.category_id ?? orig.category_id;
    const nextMethod = input.payment_method ?? orig.payment_method;
    const nextMerchant = input.merchant ?? orig.merchant;
    const nextNote = input.note ?? orig.note;
    const nextOccurredAt = input.occurred_at ?? orig.occurred_at;

    if (nextSourceWallet && !userWallets.some((w) => w.wallet_id === nextSourceWallet)) {
      throw new DomainNotFoundError("Source wallet not found");
    }
    if (nextDestWallet && !userWallets.some((w) => w.wallet_id === nextDestWallet)) {
      throw new DomainNotFoundError("Destination wallet not found");
    }

    const now = nowUtcIso();
    const origEntries = userEntries.filter((e) => e.transaction_id === orig.transaction_id);
    const reversalId = randomUUID();
    const reversalTx = buildNewTransactionRecord({
      transactionId: reversalId,
      userId,
      operationId: `${input.operation_id}_rev`,
      type: orig.type,
      amountPaise: orig.amount_paise,
      sourceWalletId: orig.source_wallet_id,
      destinationWalletId: orig.destination_wallet_id,
      categoryId: orig.category_id,
      paymentMethod: orig.payment_method,
      merchant: orig.merchant,
      note: `Correction reversal of ${orig.transaction_id}`,
      occurredAt: orig.occurred_at,
      source: orig.source,
      reversalOf: orig.transaction_id,
      createdAt: now,
    });
    const reversalEntries = buildReversalLedgerEntries(origEntries, reversalId, now, randomUUID);

    const replacementId = randomUUID();
    const replacementTx = buildNewTransactionRecord({
      transactionId: replacementId,
      userId,
      operationId: input.operation_id,
      type: nextType,
      amountPaise: nextAmount,
      sourceWalletId: nextSourceWallet,
      destinationWalletId: nextDestWallet,
      categoryId: nextCategory,
      paymentMethod: nextMethod,
      merchant: nextMerchant,
      note: nextNote,
      occurredAt: nextOccurredAt,
      source: orig.source,
      externalReference: orig.external_reference,
      importBatchId: orig.import_batch_id,
      createdAt: now,
    });
    const replacementEntries = buildLedgerEntriesForTransaction({
      transactionId: replacementId,
      userId,
      type: nextType,
      amountPaise: nextAmount,
      sourceWalletId: nextSourceWallet,
      destinationWalletId: nextDestWallet,
      categoryId: nextCategory,
      debtId: "",
      createdAt: now,
      makeId: randomUUID,
    });

    // Check combined effect on cash wallets
    const txsWithReversal = [...userTxs, reversalTx];
    const entriesWithReversal = [...userEntries, ...reversalEntries];
    try {
      assertCashWalletNonNegative(
        userWallets,
        txsWithReversal,
        entriesWithReversal,
        replacementTx,
        replacementEntries
      );
    } catch (err) {
      throw new DomainValidationError(
        err instanceof Error ? err.message : "Cash wallet cannot become negative"
      );
    }

    const mutationUpdates: RepositoryMutation["updates"] = [
      {
        sheet: "Transactions",
        idColumn: "transaction_id",
        idValue: orig.transaction_id,
        updates: { status: "voided" },
      },
    ];

    // Sync or revert any purchased wishlist item linked to the corrected transaction
    for (const wish of snapshot.wishlist) {
      if (
        wish.user_id === userId &&
        wish.status === "purchased" &&
        wish.linked_transaction_id === orig.transaction_id
      ) {
        if (nextType === "expense") {
          mutationUpdates.push({
            sheet: "Wishlist",
            idColumn: "wishlist_id",
            idValue: wish.wishlist_id,
            updates: {
              actual_purchase_paise: nextAmount,
              purchased_at: nextOccurredAt,
              linked_transaction_id: replacementId,
              updated_at: now,
            },
          });
        } else {
          mutationUpdates.push({
            sheet: "Wishlist",
            idColumn: "wishlist_id",
            idValue: wish.wishlist_id,
            updates: {
              status: "planned",
              actual_purchase_paise: 0,
              purchased_at: "",
              linked_transaction_id: "",
              updated_at: now,
            },
          });
        }
      }
    }

    await this.repo.commitMutation({
      operation_id: input.operation_id,
      user_id: userId,
      action: "correct_transaction",
      resource_type: "Transaction",
      resource_id: replacementId,
      updates: mutationUpdates,
      appends: {
        transactions: [reversalTx, replacementTx],
        ledgerEntries: [...reversalEntries, ...replacementEntries],
      },
    });

    return { transaction: replacementTx };
  }

  async createContact(
    userId: string,
    input: { operation_id: string; name: string; nickname: string; note: string }
  ): Promise<ContactRecord> {
    const contact: ContactRecord = {
      contact_id: randomUUID(),
      user_id: userId,
      name: input.name,
      nickname: input.nickname,
      note: input.note,
      status: "active",
      created_at: nowUtcIso(),
    };
    await this.repo.commitMutation({
      operation_id: input.operation_id,
      user_id: userId,
      action: "create_contact",
      resource_type: "Contact",
      resource_id: contact.contact_id,
      appends: { contacts: [contact] },
    });
    return contact;
  }

  async createDebt(
    userId: string,
    input: {
      operation_id: string;
      contact_id: string;
      direction: "lent" | "borrowed";
      amount_paise: number;
      wallet_id: string;
      payment_method: PaymentMethod;
      occurred_at: string;
      due_at: string;
      note: string;
      is_opening_balance: boolean;
    }
  ): Promise<{ debt: DebtRecord; transaction?: TransactionRecord }> {
    if (input.is_opening_balance) {
      const snapshot = await this.repo.getSnapshot();
      const contact = snapshot.contacts.find(
        (c) => c.contact_id === input.contact_id && c.user_id === userId
      );
      if (!contact) throw new DomainNotFoundError("Person not found");

      const debt: DebtRecord = {
        debt_id: randomUUID(),
        user_id: userId,
        contact_id: contact.contact_id,
        direction: input.direction,
        original_amount_paise: input.amount_paise,
        opening_transaction_id: "onboarding",
        due_at: input.due_at,
        created_at: nowUtcIso(),
        status: "open",
      };
      await this.repo.commitMutation({
        operation_id: input.operation_id,
        user_id: userId,
        action: "create_opening_debt",
        resource_type: "Debt",
        resource_id: debt.debt_id,
        appends: { debts: [debt] },
      });
      return { debt };
    }

    if (!input.wallet_id) {
      throw new DomainValidationError("Wallet is required for lending or borrowing");
    }

    const res = await this.createTransaction(userId, {
      operation_id: input.operation_id,
      type: input.direction === "lent" ? "lend" : "borrow",
      amount_paise: input.amount_paise,
      source_wallet_id: input.direction === "lent" ? input.wallet_id : "",
      destination_wallet_id: input.direction === "borrowed" ? input.wallet_id : "",
      category_id: "",
      contact_id: input.contact_id,
      debt_id: "",
      payment_method: input.payment_method,
      merchant: "",
      note: input.note,
      occurred_at: input.occurred_at,
      due_at: input.due_at,
    });
    return { debt: res.debt!, transaction: res.transaction };
  }

  async settleDebt(
    userId: string,
    debtId: string,
    input: {
      operation_id: string;
      amount_paise: number;
      wallet_id: string;
      payment_method: PaymentMethod;
      occurred_at: string;
      note: string;
    }
  ): Promise<{ transaction: TransactionRecord }> {
    const snapshot = await this.repo.getSnapshot();
    const debt = snapshot.debts.find((d) => d.debt_id === debtId && d.user_id === userId);
    if (!debt) throw new DomainNotFoundError("Debt not found");

    const type: TransactionType =
      debt.direction === "lent" ? "repayment_received" : "debt_repayment";

    const res = await this.createTransaction(userId, {
      operation_id: input.operation_id,
      type,
      amount_paise: input.amount_paise,
      source_wallet_id: type === "debt_repayment" ? input.wallet_id : "",
      destination_wallet_id: type === "repayment_received" ? input.wallet_id : "",
      category_id: "",
      contact_id: debt.contact_id,
      debt_id: debt.debt_id,
      payment_method: input.payment_method,
      merchant: "",
      note: input.note,
      occurred_at: input.occurred_at,
    });

    return { transaction: res.transaction };
  }

  async commitImportBatch(
    userId: string,
    input: {
      operation_id: string;
      file_fingerprint: string;
      period_start: string;
      period_end: string;
      parser_version: string;
      rows: Array<{
        client_row_id: string;
        occurred_at: string;
        amount_paise: number;
        direction: "debit" | "credit";
        type: TransactionType;
        merchant: string;
        status: "completed" | "failed" | "pending";
        external_reference: string;
        wallet_id: string;
        destination_wallet_id: string;
        category_id: string;
        payment_method: PaymentMethod;
        note: string;
        link_transaction_id: string;
        skip: boolean;
        learn_merchant_rule: boolean;
      }>;
    }
  ): Promise<{
    batch: ImportBatchRecord;
    imported_count: number;
    skipped_count: number;
    linked_count: number;
    net_impact_paise: number;
  }> {
    const snapshot = await this.repo.getSnapshot();
    const userWallets = snapshot.wallets.filter(
      (w) => w.user_id === userId && w.status === "active"
    );
    const userTxs = snapshot.transactions.filter((t) => t.user_id === userId);
    const userEntries = snapshot.ledgerEntries.filter((e) => e.user_id === userId);
    const existingRefs = new Set(
      userTxs
        .filter((t) => isDisplayableTransaction(t) && t.external_reference.trim() !== "")
        .map((t) => t.external_reference.trim().toLowerCase())
    );

    const now = nowUtcIso();
    const batchId = randomUUID();
    const newTxs: TransactionRecord[] = [];
    const newEntries: LedgerEntryRecord[] = [];
    const newRules: MerchantRuleRecord[] = [];
    const updates: RepositoryMutation["updates"] = [];

    let importedCount = 0;
    let skippedCount = 0;
    let linkedCount = 0;
    let netImpactPaise = 0;

    let runningTxs = [...userTxs];
    let runningEntries = [...userEntries];

    for (const row of input.rows) {
      if (row.skip || row.status !== "completed") {
        skippedCount++;
        continue;
      }

      // Link to an existing manual transaction without double-counting balance
      if (row.link_transaction_id) {
        const manualTx = userTxs.find(
          (t) =>
            t.transaction_id === row.link_transaction_id &&
            t.user_id === userId &&
            isDisplayableTransaction(t)
        );
        if (!manualTx) {
          throw new DomainNotFoundError(
            `Linked manual transaction ${row.link_transaction_id} not found`
          );
        }
        updates.push({
          sheet: "Transactions",
          idColumn: "transaction_id",
          idValue: manualTx.transaction_id,
          updates: {
            external_reference: row.external_reference || manualTx.external_reference,
            import_batch_id: batchId,
          },
        });
        linkedCount++;
        continue;
      }

      const refLower = row.external_reference.trim().toLowerCase();
      if (refLower && existingRefs.has(refLower)) {
        skippedCount++;
        continue;
      }
      if (refLower) existingRefs.add(refLower);

      if (!row.wallet_id || !userWallets.some((w) => w.wallet_id === row.wallet_id)) {
        throw new DomainValidationError(
          `Select a valid wallet for "${row.merchant || row.client_row_id}"`
        );
      }

      if (
        row.type === "lend" ||
        row.type === "borrow" ||
        row.type === "repayment_received" ||
        row.type === "debt_repayment"
      ) {
        throw new DomainValidationError(
          `Debt actions for "${row.merchant}" must be recorded via People after reviewing`
        );
      }

      const isDebit = row.type === "expense" || row.type === "transfer";
      const sourceWalletId = isDebit ? row.wallet_id : "";
      const destWalletId =
        row.type === "transfer"
          ? row.destination_wallet_id
          : isDebit
          ? ""
          : row.wallet_id;

      const txId = randomUUID();
      const tx = buildNewTransactionRecord({
        transactionId: txId,
        userId,
        operationId: `${input.operation_id}_${row.client_row_id}`,
        type: row.type,
        amountPaise: row.amount_paise,
        sourceWalletId,
        destinationWalletId: destWalletId,
        categoryId: row.category_id || "uncategorized",
        paymentMethod: row.payment_method,
        merchant: row.merchant,
        note: row.note,
        occurredAt: row.occurred_at,
        source: "pdf_import",
        externalReference: row.external_reference,
        importBatchId: batchId,
        createdAt: now,
      });

      const entries = buildLedgerEntriesForTransaction({
        transactionId: txId,
        userId,
        type: row.type,
        amountPaise: row.amount_paise,
        sourceWalletId,
        destinationWalletId: destWalletId,
        categoryId: tx.category_id,
        debtId: "",
        createdAt: now,
        makeId: randomUUID,
      });

      try {
        assertCashWalletNonNegative(userWallets, runningTxs, runningEntries, tx, entries);
      } catch (err) {
        throw new DomainValidationError(
          err instanceof Error ? err.message : "Cash wallet cannot become negative"
        );
      }

      runningTxs = [...runningTxs, tx];
      runningEntries = [...runningEntries, ...entries];
      newTxs.push(tx);
      newEntries.push(...entries);
      importedCount++;

      // Net wallet movement only if transaction falls at/after wallet opening_balance_at
      for (const e of entries) {
        if (e.account_type !== "wallet") continue;
        const w = userWallets.find((uw) => uw.wallet_id === e.account_id);
        if (w && Date.parse(tx.occurred_at) >= Date.parse(w.opening_balance_at)) {
          netImpactPaise += e.signed_amount_paise;
        }
      }

      // Learn merchant rule if requested
      if (row.learn_merchant_rule && row.category_id && row.merchant) {
        const norm = normalizeMerchantKey(row.merchant);
        if (norm) {
          const existingRule = snapshot.merchantRules.find(
            (r) => r.user_id === userId && r.normalized_merchant === norm
          );
          if (existingRule) {
            updates.push({
              sheet: "MerchantRules",
              idColumn: "rule_id",
              idValue: existingRule.rule_id,
              updates: { category_id: row.category_id, updated_at: now },
            });
          } else if (!newRules.some((r) => r.normalized_merchant === norm)) {
            newRules.push({
              rule_id: randomUUID(),
              user_id: userId,
              normalized_merchant: norm,
              category_id: row.category_id,
              updated_at: now,
            });
          }
        }
      }
    }

    const batch: ImportBatchRecord = {
      batch_id: batchId,
      user_id: userId,
      file_fingerprint: input.file_fingerprint,
      period_start: input.period_start,
      period_end: input.period_end,
      imported_count: importedCount,
      skipped_count: skippedCount,
      parser_version: input.parser_version,
      created_at: now,
      status: "committed",
    };

    await this.repo.commitMutation({
      operation_id: input.operation_id,
      user_id: userId,
      action: "commit_import_batch",
      resource_type: "ImportBatch",
      resource_id: batchId,
      updates,
      appends: {
        importBatches: [batch],
        transactions: newTxs,
        ledgerEntries: newEntries,
        merchantRules: newRules,
      },
    });

    return {
      batch,
      imported_count: importedCount,
      skipped_count: skippedCount,
      linked_count: linkedCount,
      net_impact_paise: netImpactPaise,
    };
  }

  async reverseImportBatch(
    userId: string,
    batchId: string,
    operationId: string
  ): Promise<{ reversed_count: number }> {
    const snapshot = await this.repo.getSnapshot();
    const batch = snapshot.importBatches.find(
      (b) => b.batch_id === batchId && b.user_id === userId
    );
    if (!batch) throw new DomainNotFoundError("Import batch not found");
    if (batch.status === "reversed") {
      throw new DomainConflictError("Import batch has already been reversed");
    }

    const batchTxs = snapshot.transactions.filter(
      (t) =>
        t.user_id === userId &&
        t.import_batch_id === batchId &&
        isDisplayableTransaction(t)
    );

    // Protect linked manual records & debt records
    const toReverse = batchTxs.filter((t) => t.source === "pdf_import");
    const hasDependentDebts = toReverse.some((t) => {
      if (t.type !== "lend" && t.type !== "borrow") return false;
      const debt = snapshot.debts.find((d) => d.opening_transaction_id === t.transaction_id);
      if (!debt) return false;
      return snapshot.settlements.some((s) => s.debt_id === debt.debt_id);
    });
    if (hasDependentDebts) {
      throw new DomainConflictError(
        "Batch contains debt records with dependent settlements and cannot be reversed automatically"
      );
    }

    const now = nowUtcIso();
    const updates: RepositoryMutation["updates"] = [
      {
        sheet: "ImportBatches",
        idColumn: "batch_id",
        idValue: batchId,
        updates: { status: "reversed" },
      },
    ];
    const reversalTxs: TransactionRecord[] = [];
    const reversalEntries: LedgerEntryRecord[] = [];

    for (const tx of toReverse) {
      updates.push({
        sheet: "Transactions",
        idColumn: "transaction_id",
        idValue: tx.transaction_id,
        updates: { status: "voided" },
      });
      const origEntries = snapshot.ledgerEntries.filter(
        (e) => e.transaction_id === tx.transaction_id
      );
      const revId = randomUUID();
      reversalTxs.push(
        buildNewTransactionRecord({
          transactionId: revId,
          userId,
          operationId: `${operationId}_${tx.transaction_id}`,
          type: tx.type,
          amountPaise: tx.amount_paise,
          sourceWalletId: tx.source_wallet_id,
          destinationWalletId: tx.destination_wallet_id,
          categoryId: tx.category_id,
          paymentMethod: tx.payment_method,
          merchant: tx.merchant,
          note: `Batch reversal ${batchId}`,
          occurredAt: tx.occurred_at,
          source: "pdf_import",
          importBatchId: batchId,
          reversalOf: tx.transaction_id,
          createdAt: now,
        })
      );
      reversalEntries.push(
        ...buildReversalLedgerEntries(origEntries, revId, now, randomUUID)
      );
    }

    // Unlink any manually created records that were merely tagged with this batch
    for (const linked of batchTxs.filter((t) => t.source !== "pdf_import")) {
      updates.push({
        sheet: "Transactions",
        idColumn: "transaction_id",
        idValue: linked.transaction_id,
        updates: { import_batch_id: "" },
      });
    }

    // Revert any purchased wishlist item linked to a transaction in the reversed batch
    const reversedTxIds = new Set(toReverse.map((t) => t.transaction_id));
    for (const wish of snapshot.wishlist) {
      if (
        wish.user_id === userId &&
        wish.status === "purchased" &&
        reversedTxIds.has(wish.linked_transaction_id)
      ) {
        updates.push({
          sheet: "Wishlist",
          idColumn: "wishlist_id",
          idValue: wish.wishlist_id,
          updates: {
            status: "planned",
            actual_purchase_paise: 0,
            purchased_at: "",
            linked_transaction_id: "",
            updated_at: now,
          },
        });
      }
    }

    await this.repo.commitMutation({
      operation_id: operationId,
      user_id: userId,
      action: "reverse_import_batch",
      resource_type: "ImportBatch",
      resource_id: batchId,
      updates,
      appends: {
        transactions: reversalTxs,
        ledgerEntries: reversalEntries,
      },
    });

    return { reversed_count: toReverse.length };
  }

  async upsertBudget(
    userId: string,
    input: { operation_id: string; category_id: string; month: string; limit_paise: number }
  ): Promise<BudgetRecord> {
    const snapshot = await this.repo.getSnapshot();
    const existing = snapshot.budgets.find(
      (b) =>
        b.user_id === userId &&
        b.category_id === input.category_id &&
        b.month === input.month
    );
    if (existing) {
      await this.repo.commitMutation({
        operation_id: input.operation_id,
        user_id: userId,
        action: "update_budget",
        resource_type: "Budget",
        resource_id: existing.budget_id,
        updates: [
          {
            sheet: "Budgets",
            idColumn: "budget_id",
            idValue: existing.budget_id,
            updates: { limit_paise: input.limit_paise },
          },
        ],
      });
      return { ...existing, limit_paise: input.limit_paise };
    }

    const budget: BudgetRecord = {
      budget_id: randomUUID(),
      user_id: userId,
      category_id: input.category_id,
      month: input.month,
      limit_paise: input.limit_paise,
      created_at: nowUtcIso(),
    };
    await this.repo.commitMutation({
      operation_id: input.operation_id,
      user_id: userId,
      action: "create_budget",
      resource_type: "Budget",
      resource_id: budget.budget_id,
      appends: { budgets: [budget] },
    });
    return budget;
  }

  async createCategory(
    userId: string,
    input: {
      operation_id: string;
      name: string;
      type: "expense" | "income";
      icon: string;
      colour: string;
    }
  ): Promise<CategoryRecord> {
    const category: CategoryRecord = {
      category_id: randomUUID(),
      user_id: userId,
      name: input.name,
      type: input.type,
      icon: input.icon,
      colour: input.colour,
      status: "active",
    };
    await this.repo.commitMutation({
      operation_id: input.operation_id,
      user_id: userId,
      action: "create_category",
      resource_type: "Category",
      resource_id: category.category_id,
      appends: { categories: [category] },
    });
    return category;
  }

  async getWalletsWithBalances(userId: string) {
    const snapshot = await this.repo.getSnapshot();
    return computeWalletsWithBalances(snapshot, userId);
  }

  async getContactSummaries(userId: string) {
    const snapshot = await this.repo.getSnapshot();
    return computeContactSummaries(snapshot, userId);
  }

  async getSavingsOverview(userId: string, monthKey: string): Promise<SavingsOverview> {
    const snapshot = await this.repo.getSnapshot();
    return computeSavingsOverview(snapshot, userId, monthKey);
  }

  async depositToSavings(
    userId: string,
    input: {
      operation_id: string;
      amount_paise: number;
      source_wallet_id: string;
      destination_wallet_id: string;
      goal_id?: string;
      payment_method: PaymentMethod;
      note: string;
      occurred_at: string;
    }
  ): Promise<{ transaction: TransactionRecord; allocation?: GoalAllocationRecord }> {
    const snapshot = await this.repo.getSnapshot();
    const activeWallets = snapshot.wallets.filter(
      (w) => w.user_id === userId && w.status === "active"
    );
    const source = activeWallets.find((w) => w.wallet_id === input.source_wallet_id);
    if (!source) throw new DomainNotFoundError("Source wallet not found");

    const dest = activeWallets.find((w) => w.wallet_id === input.destination_wallet_id);
    if (!dest) throw new DomainNotFoundError("Destination savings wallet not found");

    if (source.wallet_id === dest.wallet_id) {
      throw new DomainValidationError("Source and destination wallets must be different");
    }
    if (!isSavingsWallet(dest)) {
      throw new DomainValidationError("Destination wallet must be a savings wallet");
    }
    if (isSavingsWallet(source)) {
      throw new DomainValidationError(
        "Use a regular wallet as the source for a new savings deposit"
      );
    }

    const userTxs = snapshot.transactions.filter((t) => t.user_id === userId);
    const userEntries = snapshot.ledgerEntries.filter((e) => e.user_id === userId);
    const sourceBalance = computeWalletBalancePaise(source, userTxs, userEntries);
    if (source.type === "cash" && sourceBalance < input.amount_paise) {
      throw new DomainValidationError(
        `Insufficient balance in "${source.name}" (available ₹${(sourceBalance / 100).toFixed(2)})`
      );
    }

    let goal: SavingsGoalRecord | undefined;
    if (input.goal_id) {
      goal = snapshot.savingsGoals.find(
        (g) =>
          g.goal_id === input.goal_id &&
          g.user_id === userId &&
          g.status !== "archived"
      );
      if (!goal) throw new DomainNotFoundError("Savings goal not found");
      if (goal.linked_wallet_id !== dest.wallet_id) {
        throw new DomainValidationError(
          "Selected goal is linked to a different savings wallet"
        );
      }
    }

    const now = nowUtcIso();
    const txId = randomUUID();
    const tx = buildNewTransactionRecord({
      transactionId: txId,
      userId,
      operationId: input.operation_id,
      type: "transfer",
      amountPaise: input.amount_paise,
      sourceWalletId: source.wallet_id,
      destinationWalletId: dest.wallet_id,
      paymentMethod: input.payment_method,
      merchant: goal ? `Savings: ${goal.name}` : `Savings: ${dest.name}`,
      note: input.note,
      occurredAt: input.occurred_at,
      source: "manual",
      createdAt: now,
    });

    const entries = buildLedgerEntriesForTransaction({
      transactionId: txId,
      userId,
      type: "transfer",
      amountPaise: input.amount_paise,
      sourceWalletId: source.wallet_id,
      destinationWalletId: dest.wallet_id,
      categoryId: "",
      debtId: "",
      createdAt: now,
      makeId: randomUUID,
    });

    try {
      assertCashWalletNonNegative(activeWallets, userTxs, userEntries, tx, entries);
    } catch (err) {
      throw new DomainValidationError(
        err instanceof Error ? err.message : "Cash wallet cannot become negative"
      );
    }

    const allocation: GoalAllocationRecord | undefined = goal
      ? {
          allocation_id: randomUUID(),
          user_id: userId,
          goal_id: goal.goal_id,
          wallet_id: dest.wallet_id,
          transaction_id: txId,
          signed_amount_paise: input.amount_paise,
          created_at: now,
        }
      : undefined;

    await this.repo.commitMutation({
      operation_id: input.operation_id,
      user_id: userId,
      action: "savings_deposit",
      resource_type: "Transaction",
      resource_id: txId,
      appends: {
        transactions: [tx],
        ledgerEntries: entries,
        ...(allocation ? { goalAllocations: [allocation] } : {}),
      },
    });

    return { transaction: tx, ...(allocation ? { allocation } : {}) };
  }

  async withdrawFromSavings(
    userId: string,
    input: {
      operation_id: string;
      amount_paise: number;
      source_wallet_id: string;
      destination_wallet_id: string;
      goal_id?: string;
      payment_method: PaymentMethod;
      note: string;
      occurred_at: string;
    }
  ): Promise<{ transaction: TransactionRecord; allocation?: GoalAllocationRecord }> {
    const snapshot = await this.repo.getSnapshot();
    const activeWallets = snapshot.wallets.filter(
      (w) => w.user_id === userId && w.status === "active"
    );
    const source = activeWallets.find((w) => w.wallet_id === input.source_wallet_id);
    if (!source) throw new DomainNotFoundError("Source savings wallet not found");

    const dest = activeWallets.find((w) => w.wallet_id === input.destination_wallet_id);
    if (!dest) throw new DomainNotFoundError("Destination wallet not found");

    if (source.wallet_id === dest.wallet_id) {
      throw new DomainValidationError("Source and destination wallets must be different");
    }
    if (!isSavingsWallet(source)) {
      throw new DomainValidationError("Source wallet must be a savings wallet");
    }
    if (isSavingsWallet(dest)) {
      throw new DomainValidationError(
        "Withdrawals must target a regular spending wallet (use Transfer for savings-to-savings)"
      );
    }

    const userTxs = snapshot.transactions.filter((t) => t.user_id === userId);
    const userEntries = snapshot.ledgerEntries.filter((e) => e.user_id === userId);
    const savingsBalance = computeWalletBalancePaise(source, userTxs, userEntries);
    if (savingsBalance < input.amount_paise) {
      throw new DomainValidationError(
        `Insufficient savings balance in "${source.name}" (available ₹${(savingsBalance / 100).toFixed(2)})`
      );
    }

    let goal: SavingsGoalRecord | undefined;
    if (input.goal_id) {
      goal = snapshot.savingsGoals.find(
        (g) =>
          g.goal_id === input.goal_id &&
          g.user_id === userId &&
          g.status !== "archived"
      );
      if (!goal) throw new DomainNotFoundError("Savings goal not found");
      if (goal.linked_wallet_id !== source.wallet_id) {
        throw new DomainValidationError(
          "Selected goal belongs to a different savings wallet"
        );
      }
      const goalAllocated = snapshot.goalAllocations
        .filter((a) => a.user_id === userId && a.goal_id === goal!.goal_id)
        .reduce((s, a) => s + a.signed_amount_paise, 0);
      if (goalAllocated < input.amount_paise) {
        throw new DomainValidationError(
          `Withdrawal exceeds funds allocated to "${goal.name}" (allocated ₹${(goalAllocated / 100).toFixed(2)})`
        );
      }
    }

    const now = nowUtcIso();
    const txId = randomUUID();
    const tx = buildNewTransactionRecord({
      transactionId: txId,
      userId,
      operationId: input.operation_id,
      type: "transfer",
      amountPaise: input.amount_paise,
      sourceWalletId: source.wallet_id,
      destinationWalletId: dest.wallet_id,
      paymentMethod: input.payment_method,
      merchant: goal
        ? `Savings withdrawal: ${goal.name}`
        : `Savings withdrawal: ${source.name}`,
      note: input.note,
      occurredAt: input.occurred_at,
      source: "manual",
      createdAt: now,
    });

    const entries = buildLedgerEntriesForTransaction({
      transactionId: txId,
      userId,
      type: "transfer",
      amountPaise: input.amount_paise,
      sourceWalletId: source.wallet_id,
      destinationWalletId: dest.wallet_id,
      categoryId: "",
      debtId: "",
      createdAt: now,
      makeId: randomUUID,
    });

    const allocation: GoalAllocationRecord | undefined = goal
      ? {
          allocation_id: randomUUID(),
          user_id: userId,
          goal_id: goal.goal_id,
          wallet_id: source.wallet_id,
          transaction_id: txId,
          signed_amount_paise: -input.amount_paise,
          created_at: now,
        }
      : undefined;

    await this.repo.commitMutation({
      operation_id: input.operation_id,
      user_id: userId,
      action: "savings_withdraw",
      resource_type: "Transaction",
      resource_id: txId,
      appends: {
        transactions: [tx],
        ledgerEntries: entries,
        ...(allocation ? { goalAllocations: [allocation] } : {}),
      },
    });

    return { transaction: tx, ...(allocation ? { allocation } : {}) };
  }

  async upsertSavingsTarget(
    userId: string,
    input: {
      operation_id: string;
      month?: string;
      target_paise?: number;
      exclude_savings_from_safe_to_spend?: boolean;
    }
  ): Promise<{ target?: SavingsTargetRecord; exclude_savings_from_safe_to_spend?: boolean }> {
    const snapshot = await this.repo.getSnapshot();
    const now = nowUtcIso();
    const updates: RepositoryMutation["updates"] = [];
    const appends: RepositoryMutation["appends"] = {};
    let resultTarget: SavingsTargetRecord | undefined;

    if (input.month !== undefined && input.target_paise !== undefined) {
      const existing = snapshot.savingsTargets.find(
        (t) => t.user_id === userId && t.month === input.month
      );
      if (existing) {
        updates.push({
          sheet: "SavingsTargets",
          idColumn: "target_id",
          idValue: existing.target_id,
          updates: {
            target_paise: input.target_paise,
            updated_at: now,
          },
        });
        resultTarget = {
          ...existing,
          target_paise: input.target_paise,
          updated_at: now,
        };
      } else {
        const target: SavingsTargetRecord = {
          target_id: randomUUID(),
          user_id: userId,
          month: input.month,
          target_paise: input.target_paise,
          created_at: now,
          updated_at: now,
        };
        appends.savingsTargets = [target];
        resultTarget = target;
      }
    }

    if (input.exclude_savings_from_safe_to_spend !== undefined) {
      const setting: SettingRecord = {
        user_id: userId,
        setting_key: "exclude_savings_from_safe_to_spend",
        setting_value: input.exclude_savings_from_safe_to_spend ? "true" : "false",
        updated_at: now,
      };
      appends.settings = [setting];
    }

    if (updates.length === 0 && !appends.savingsTargets && !appends.settings) {
      throw new DomainValidationError("Provide a monthly target or preference update");
    }

    await this.repo.commitMutation({
      operation_id: input.operation_id,
      user_id: userId,
      action: "upsert_savings_target",
      resource_type: "SavingsTarget",
      resource_id: resultTarget?.target_id ?? userId,
      ...(updates.length > 0 ? { updates } : {}),
      ...(Object.keys(appends).length > 0 ? { appends } : {}),
    });

    return {
      ...(resultTarget ? { target: resultTarget } : {}),
      ...(input.exclude_savings_from_safe_to_spend !== undefined
        ? { exclude_savings_from_safe_to_spend: input.exclude_savings_from_safe_to_spend }
        : {}),
    };
  }

  async createSavingsGoal(
    userId: string,
    input: {
      operation_id: string;
      name: string;
      target_amount_paise: number;
      target_date: string;
      linked_wallet_id: string;
      icon: string;
      description: string;
      initial_allocation_paise: number;
    }
  ): Promise<{ goal: SavingsGoalRecord; allocation?: GoalAllocationRecord }> {
    const snapshot = await this.repo.getSnapshot();
    const wallet = snapshot.wallets.find(
      (w) =>
        w.wallet_id === input.linked_wallet_id &&
        w.user_id === userId &&
        w.status === "active"
    );
    if (!wallet) throw new DomainNotFoundError("Linked savings wallet not found");
    if (!isSavingsWallet(wallet)) {
      throw new DomainValidationError("Goals must be linked to a savings wallet");
    }

    const overview = computeSavingsOverview(snapshot, userId, getIstMonthKey(new Date()));
    const walletSummary = overview.savings_wallets.find(
      (w) => w.wallet_id === wallet.wallet_id
    );
    const unallocated = walletSummary?.unallocated_paise ?? 0;

    if (input.initial_allocation_paise > unallocated) {
      throw new DomainValidationError(
        `Cannot allocate ₹${(input.initial_allocation_paise / 100).toFixed(2)}: only ₹${(unallocated / 100).toFixed(2)} is unallocated in "${wallet.name}"`
      );
    }

    const now = nowUtcIso();
    const goal: SavingsGoalRecord = {
      goal_id: randomUUID(),
      user_id: userId,
      linked_wallet_id: wallet.wallet_id,
      name: input.name,
      target_amount_paise: input.target_amount_paise,
      target_date: input.target_date,
      icon: input.icon || "Target",
      description: input.description,
      status:
        input.initial_allocation_paise >= input.target_amount_paise
          ? "completed"
          : "active",
      created_at: now,
      updated_at: now,
    };

    const allocation: GoalAllocationRecord | undefined =
      input.initial_allocation_paise > 0
        ? {
            allocation_id: randomUUID(),
            user_id: userId,
            goal_id: goal.goal_id,
            wallet_id: wallet.wallet_id,
            transaction_id: "",
            signed_amount_paise: input.initial_allocation_paise,
            created_at: now,
          }
        : undefined;

    await this.repo.commitMutation({
      operation_id: input.operation_id,
      user_id: userId,
      action: "create_savings_goal",
      resource_type: "SavingsGoal",
      resource_id: goal.goal_id,
      appends: {
        savingsGoals: [goal],
        ...(allocation ? { goalAllocations: [allocation] } : {}),
      },
    });

    return { goal, ...(allocation ? { allocation } : {}) };
  }

  async updateSavingsGoal(
    userId: string,
    goalId: string,
    input: {
      operation_id: string;
      name?: string;
      target_amount_paise?: number;
      target_date?: string;
      icon?: string;
      description?: string;
      status?: SavingsGoalStatus;
      allocation_delta_paise?: number;
    }
  ): Promise<void> {
    const snapshot = await this.repo.getSnapshot();
    const goal = snapshot.savingsGoals.find(
      (g) => g.goal_id === goalId && g.user_id === userId
    );
    if (!goal) throw new DomainNotFoundError("Savings goal not found");

    const now = nowUtcIso();
    const updates: Record<string, string | number> = { updated_at: now };
    if (input.name !== undefined) updates.name = input.name;
    if (input.target_amount_paise !== undefined) {
      updates.target_amount_paise = input.target_amount_paise;
    }
    if (input.target_date !== undefined) updates.target_date = input.target_date;
    if (input.icon !== undefined) updates.icon = input.icon;
    if (input.description !== undefined) updates.description = input.description;
    if (input.status !== undefined) updates.status = input.status;

    const appends: RepositoryMutation["appends"] = {};
    if (input.allocation_delta_paise && input.allocation_delta_paise !== 0) {
      const overview = computeSavingsOverview(snapshot, userId, getIstMonthKey(new Date()));
      const walletSummary = overview.savings_wallets.find(
        (w) => w.wallet_id === goal.linked_wallet_id
      );
      const goalSummary = overview.goals.find((g) => g.goal_id === goal.goal_id);
      const currentAllocated = goalSummary?.allocated_paise ?? 0;
      const unallocated = walletSummary?.unallocated_paise ?? 0;

      if (
        input.allocation_delta_paise > 0 &&
        input.allocation_delta_paise > unallocated
      ) {
        throw new DomainValidationError(
          `Cannot allocate ₹${(input.allocation_delta_paise / 100).toFixed(2)}: only ₹${(unallocated / 100).toFixed(2)} is unallocated in "${walletSummary?.name ?? "wallet"}"`
        );
      }
      if (
        input.allocation_delta_paise < 0 &&
        Math.abs(input.allocation_delta_paise) > currentAllocated
      ) {
        throw new DomainValidationError(
          `Cannot release more than currently allocated (₹${(currentAllocated / 100).toFixed(2)})`
        );
      }

      appends.goalAllocations = [
        {
          allocation_id: randomUUID(),
          user_id: userId,
          goal_id: goal.goal_id,
          wallet_id: goal.linked_wallet_id,
          transaction_id: "",
          signed_amount_paise: input.allocation_delta_paise,
          created_at: now,
        },
      ];
    }

    await this.repo.commitMutation({
      operation_id: input.operation_id,
      user_id: userId,
      action: "update_savings_goal",
      resource_type: "SavingsGoal",
      resource_id: goal.goal_id,
      updates: [
        {
          sheet: "SavingsGoals",
          idColumn: "goal_id",
          idValue: goal.goal_id,
          updates,
        },
      ],
      ...(appends.goalAllocations ? { appends } : {}),
    });
  }

  async getWishlistOverview(userId: string): Promise<WishlistOverview> {
    const snapshot = await this.repo.getSnapshot();
    return computeWishlistOverview(snapshot, userId);
  }

  private resolveWishlistGoalLink(params: {
    snapshot: DatabaseSnapshot;
    userId: string;
    linkedGoalId?: string;
    createGoalWalletId?: string;
    excludeWishlistId?: string;
    itemName: string;
    estimatedPricePaise: number;
    targetDate: string;
    notes: string;
    now: string;
  }): { resolvedGoalId: string; newGoal?: SavingsGoalRecord } {
    const {
      snapshot,
      userId,
      linkedGoalId,
      createGoalWalletId,
      excludeWishlistId,
      itemName,
      estimatedPricePaise,
      targetDate,
      notes,
      now,
    } = params;

    if (createGoalWalletId) {
      const wallet = snapshot.wallets.find(
        (w) =>
          w.wallet_id === createGoalWalletId &&
          w.user_id === userId &&
          w.status === "active"
      );
      if (!wallet) throw new DomainNotFoundError("Selected savings wallet not found");
      if (!isSavingsWallet(wallet)) {
        throw new DomainValidationError(
          "Wishlist savings goals must be linked to a savings wallet"
        );
      }
      const newGoal: SavingsGoalRecord = {
        goal_id: randomUUID(),
        user_id: userId,
        linked_wallet_id: wallet.wallet_id,
        name: itemName.slice(0, 80),
        target_amount_paise: estimatedPricePaise,
        target_date: targetDate,
        icon: "Target",
        description: notes.slice(0, 240),
        status: "active",
        created_at: now,
        updated_at: now,
      };
      return { resolvedGoalId: newGoal.goal_id, newGoal };
    }

    if (linkedGoalId) {
      const goal = snapshot.savingsGoals.find(
        (g) =>
          g.goal_id === linkedGoalId &&
          g.user_id === userId &&
          g.status !== "archived"
      );
      if (!goal) throw new DomainNotFoundError("Selected savings goal not found");

      const duplicate = snapshot.wishlist.find(
        (w) =>
          w.user_id === userId &&
          w.wishlist_id !== excludeWishlistId &&
          w.status === "planned" &&
          w.linked_goal_id === linkedGoalId
      );
      if (duplicate) {
        throw new DomainConflictError(
          `That savings goal is already linked to planned item "${duplicate.item_name}". Each planned item needs a distinct goal allocation to prevent double-counting.`
        );
      }
      return { resolvedGoalId: goal.goal_id };
    }

    return { resolvedGoalId: "" };
  }

  async createWishlistItem(
    userId: string,
    input: {
      operation_id: string;
      item_name: string;
      category_id: string;
      estimated_price_paise: number;
      product_url: string;
      product_image_url: string;
      priority: WishlistPriority;
      target_purchase_date: string;
      linked_goal_id: string;
      create_goal_wallet_id: string;
      notes: string;
    }
  ): Promise<{ item: WishlistItemRecord; goal?: SavingsGoalRecord }> {
    const snapshot = await this.repo.getSnapshot();
    const now = nowUtcIso();

    if (
      input.category_id &&
      !snapshot.categories.some(
        (c) => c.user_id === userId && c.category_id === input.category_id
      )
    ) {
      throw new DomainNotFoundError("Category not found");
    }

    const { resolvedGoalId, newGoal } = this.resolveWishlistGoalLink({
      snapshot,
      userId,
      linkedGoalId: input.linked_goal_id,
      createGoalWalletId: input.create_goal_wallet_id,
      itemName: input.item_name,
      estimatedPricePaise: input.estimated_price_paise,
      targetDate: input.target_purchase_date,
      notes: input.notes,
      now,
    });

    const item: WishlistItemRecord = {
      wishlist_id: randomUUID(),
      user_id: userId,
      item_name: input.item_name,
      category_id: input.category_id,
      estimated_price_paise: input.estimated_price_paise,
      product_url: input.product_url,
      product_image_url: input.product_image_url,
      priority: input.priority,
      target_purchase_date: input.target_purchase_date,
      linked_goal_id: resolvedGoalId,
      notes: input.notes,
      status: "planned",
      actual_purchase_paise: 0,
      purchased_at: "",
      linked_transaction_id: "",
      created_at: now,
      updated_at: now,
    };

    await this.repo.commitMutation({
      operation_id: input.operation_id,
      user_id: userId,
      action: "create_wishlist_item",
      resource_type: "Wishlist",
      resource_id: item.wishlist_id,
      appends: {
        wishlist: [item],
        ...(newGoal ? { savingsGoals: [newGoal] } : {}),
      },
    });

    return { item, ...(newGoal ? { goal: newGoal } : {}) };
  }

  async updateWishlistItem(
    userId: string,
    wishlistId: string,
    input: {
      operation_id: string;
      item_name?: string;
      category_id?: string;
      estimated_price_paise?: number;
      product_url?: string;
      product_image_url?: string;
      priority?: WishlistPriority;
      target_purchase_date?: string;
      linked_goal_id?: string;
      create_goal_wallet_id?: string;
      notes?: string;
      status?: "planned" | "cancelled";
    }
  ): Promise<void> {
    const snapshot = await this.repo.getSnapshot();
    const existing = snapshot.wishlist.find(
      (w) =>
        w.wishlist_id === wishlistId &&
        w.user_id === userId &&
        w.status !== "removed"
    );
    if (!existing) throw new DomainNotFoundError("Wishlist item not found");

    if (existing.status === "purchased" && input.status === "planned") {
      throw new DomainConflictError(
        "Undo or unlink the purchase transaction to move this item back to planned"
      );
    }

    if (
      input.category_id &&
      !snapshot.categories.some(
        (c) => c.user_id === userId && c.category_id === input.category_id
      )
    ) {
      throw new DomainNotFoundError("Category not found");
    }

    const now = nowUtcIso();
    const updates: Record<string, string | number> = { updated_at: now };

    if (input.item_name !== undefined) updates.item_name = input.item_name;
    if (input.category_id !== undefined) updates.category_id = input.category_id;
    if (input.estimated_price_paise !== undefined) {
      updates.estimated_price_paise = input.estimated_price_paise;
    }
    if (input.product_url !== undefined) updates.product_url = input.product_url;
    if (input.product_image_url !== undefined) {
      updates.product_image_url = input.product_image_url;
    }
    if (input.priority !== undefined) updates.priority = input.priority;
    if (input.target_purchase_date !== undefined) {
      updates.target_purchase_date = input.target_purchase_date;
    }
    if (input.notes !== undefined) updates.notes = input.notes;
    if (input.status !== undefined) updates.status = input.status;

    let newGoal: SavingsGoalRecord | undefined;
    if (input.create_goal_wallet_id || input.linked_goal_id !== undefined) {
      const nextStatus = input.status ?? existing.status;
      if (nextStatus === "planned") {
        const res = this.resolveWishlistGoalLink({
          snapshot,
          userId,
          linkedGoalId: input.linked_goal_id,
          createGoalWalletId: input.create_goal_wallet_id,
          excludeWishlistId: existing.wishlist_id,
          itemName: input.item_name ?? existing.item_name,
          estimatedPricePaise:
            input.estimated_price_paise ?? existing.estimated_price_paise,
          targetDate: input.target_purchase_date ?? existing.target_purchase_date,
          notes: input.notes ?? existing.notes,
          now,
        });
        updates.linked_goal_id = res.resolvedGoalId;
        newGoal = res.newGoal;
      } else {
        updates.linked_goal_id = input.linked_goal_id ?? "";
      }
    }

    await this.repo.commitMutation({
      operation_id: input.operation_id,
      user_id: userId,
      action: "update_wishlist_item",
      resource_type: "Wishlist",
      resource_id: existing.wishlist_id,
      updates: [
        {
          sheet: "Wishlist",
          idColumn: "wishlist_id",
          idValue: existing.wishlist_id,
          updates,
        },
      ],
      ...(newGoal ? { appends: { savingsGoals: [newGoal] } } : {}),
    });
  }

  async markWishlistPurchased(
    userId: string,
    wishlistId: string,
    input:
      | {
          operation_id: string;
          mode: "new_expense";
          amount_paise: number;
          source_wallet_id: string;
          category_id: string;
          payment_method: PaymentMethod;
          occurred_at: string;
          merchant?: string;
          note?: string;
        }
      | {
          operation_id: string;
          mode: "link_existing";
          existing_transaction_id: string;
        }
  ): Promise<{ item: WishlistItemRecord; transaction: TransactionRecord }> {
    const snapshot = await this.repo.getSnapshot();
    const existing = snapshot.wishlist.find(
      (w) =>
        w.wishlist_id === wishlistId &&
        w.user_id === userId &&
        w.status !== "removed"
    );
    if (!existing) throw new DomainNotFoundError("Wishlist item not found");
    if (existing.status === "purchased") {
      throw new DomainConflictError(
        "This wishlist item is already marked as purchased"
      );
    }
    if (existing.status === "cancelled") {
      throw new DomainConflictError(
        "Restore the cancelled item to planned before marking it as purchased"
      );
    }

    const now = nowUtcIso();

    if (input.mode === "link_existing") {
      const tx = snapshot.transactions.find(
        (t) =>
          t.transaction_id === input.existing_transaction_id &&
          t.user_id === userId
      );
      if (!tx) throw new DomainNotFoundError("Selected expense transaction not found");
      if (tx.type !== "expense") {
        throw new DomainValidationError("Only expense transactions can be linked to wishlist purchases");
      }
      if (!isDisplayableTransaction(tx)) {
        throw new DomainConflictError("Cannot link a voided or reversed transaction");
      }
      const alreadyLinked = snapshot.wishlist.find(
        (w) =>
          w.user_id === userId &&
          w.status === "purchased" &&
          w.linked_transaction_id === tx.transaction_id
      );
      if (alreadyLinked) {
        throw new DomainConflictError(
          `That expense is already linked to "${alreadyLinked.item_name}"`
        );
      }

      const wishlistUpdates: Record<string, string | number> = {
        status: "purchased",
        actual_purchase_paise: tx.amount_paise,
        purchased_at: tx.occurred_at,
        linked_transaction_id: tx.transaction_id,
        updated_at: now,
      };

      const commitRes = await this.repo.commitMutation({
        operation_id: input.operation_id,
        user_id: userId,
        action: "mark_wishlist_purchased_link",
        resource_type: "Wishlist",
        resource_id: existing.wishlist_id,
        updates: [
          {
            sheet: "Wishlist",
            idColumn: "wishlist_id",
            idValue: existing.wishlist_id,
            updates: wishlistUpdates,
          },
        ],
      });

      return {
        item: {
          ...existing,
          status: "purchased",
          actual_purchase_paise: tx.amount_paise,
          purchased_at: tx.occurred_at,
          linked_transaction_id: tx.transaction_id,
          updated_at: commitRes.status === "duplicate_operation" ? existing.updated_at : now,
        },
        transaction: tx,
      };
    }

    // mode === "new_expense": record expense and mark item purchased atomically
    const userWallets = snapshot.wallets.filter(
      (w) => w.user_id === userId && w.status === "active"
    );
    const sourceWallet = userWallets.find(
      (w) => w.wallet_id === input.source_wallet_id
    );
    if (!sourceWallet) throw new DomainNotFoundError("Source wallet not found");

    const cat = snapshot.categories.find(
      (c) => c.category_id === input.category_id && c.user_id === userId
    );
    if (!cat) throw new DomainNotFoundError("Category not found");

    const txId = randomUUID();
    const tx = buildNewTransactionRecord({
      transactionId: txId,
      userId,
      operationId: input.operation_id,
      type: "expense",
      amountPaise: input.amount_paise,
      sourceWalletId: sourceWallet.wallet_id,
      categoryId: cat.category_id,
      paymentMethod: input.payment_method,
      merchant: input.merchant?.trim() || existing.item_name,
      note: input.note?.trim() || `Wishlist purchase: ${existing.item_name}`,
      occurredAt: input.occurred_at,
      source: "manual",
      createdAt: now,
    });

    const entries = buildLedgerEntriesForTransaction({
      transactionId: txId,
      userId,
      type: "expense",
      amountPaise: input.amount_paise,
      sourceWalletId: sourceWallet.wallet_id,
      destinationWalletId: "",
      categoryId: cat.category_id,
      debtId: "",
      createdAt: now,
      makeId: randomUUID,
    });

    const userTxs = snapshot.transactions.filter((t) => t.user_id === userId);
    const userEntries = snapshot.ledgerEntries.filter((e) => e.user_id === userId);
    try {
      assertCashWalletNonNegative(userWallets, userTxs, userEntries, tx, entries);
    } catch (err) {
      throw new DomainValidationError(
        err instanceof Error ? err.message : "Cash wallet cannot become negative"
      );
    }

    const mutationUpdates: RepositoryMutation["updates"] = [
      {
        sheet: "Wishlist",
        idColumn: "wishlist_id",
        idValue: existing.wishlist_id,
        updates: {
          status: "purchased",
          actual_purchase_paise: input.amount_paise,
          purchased_at: input.occurred_at,
          linked_transaction_id: txId,
          updated_at: now,
        },
      },
    ];

    const commitRes = await this.repo.commitMutation({
      operation_id: input.operation_id,
      user_id: userId,
      action: "mark_wishlist_purchased_expense",
      resource_type: "Wishlist",
      resource_id: existing.wishlist_id,
      updates: mutationUpdates,
      appends: {
        transactions: [tx],
        ledgerEntries: entries,
      },
    });

    if (commitRes.status === "duplicate_operation") {
      const fresh = await this.repo.getSnapshot();
      const dupTx =
        fresh.transactions.find((t) => t.operation_id === input.operation_id) ?? tx;
      const dupWish =
        fresh.wishlist.find((w) => w.wishlist_id === existing.wishlist_id) ?? existing;
      return { item: dupWish, transaction: dupTx };
    }

    return {
      item: {
        ...existing,
        status: "purchased",
        actual_purchase_paise: input.amount_paise,
        purchased_at: input.occurred_at,
        linked_transaction_id: txId,
        updated_at: now,
      },
      transaction: tx,
    };
  }

  async removeWishlistItem(
    userId: string,
    wishlistId: string,
    operationId: string
  ): Promise<void> {
    const snapshot = await this.repo.getSnapshot();
    const existing = snapshot.wishlist.find(
      (w) =>
        w.wishlist_id === wishlistId &&
        w.user_id === userId &&
        w.status !== "removed"
    );
    if (!existing) throw new DomainNotFoundError("Wishlist item not found");

    if (existing.status === "purchased") {
      throw new DomainConflictError(
        "Purchased wishlist items cannot be removed to preserve expense audit history"
      );
    }

    await this.repo.commitMutation({
      operation_id: operationId,
      user_id: userId,
      action: "remove_wishlist_item",
      resource_type: "Wishlist",
      resource_id: existing.wishlist_id,
      updates: [
        {
          sheet: "Wishlist",
          idColumn: "wishlist_id",
          idValue: existing.wishlist_id,
          updates: {
            status: "removed",
            linked_goal_id: "",
            updated_at: nowUtcIso(),
          },
        },
      ],
    });
  }
}
