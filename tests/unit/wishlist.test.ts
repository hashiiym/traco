import fs from "fs/promises";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LocalJsonRepository } from "@/lib/repositories/local-repository";
import {
  DomainConflictError,
  TracoService,
} from "@/lib/repositories/service";
import { CreateWishlistItemSchema } from "@/domain/validation/schemas";
import { computeWishlistOverview } from "@/domain/wishlist/engine";
import { emptySnapshot } from "@/lib/google-sheets/schema";
import { computeBudgetUtilizations } from "@/domain/budgets/engine";

describe("Traco Wishlist & Planned Purchase Management", () => {
  let tmpDir: string;
  let service: TracoService;
  let userId: string;
  let bankId: string;
  let savingsId: string;
  let categoryId: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "traco-wishlist-"));
    const repo = new LocalJsonRepository(path.join(tmpDir, "db.json"));
    service = new TracoService(repo);

    const user = await service.ensureUser({
      google_subject: "sub_wish_test",
      email: "wish@traco.local",
      display_name: "Wish Tester",
    });
    userId = user.user_id;

    await service.completeOnboarding(userId, {
      operation_id: "op_wish_onboard",
      display_name: "Wish Tester",
      opening_balance_at: "2026-12-01T00:00:00.000Z",
      cash_wallet_name: "Cash",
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
          bank_name: "SBI",
          masked_identifier: "9001",
          opening_balance_paise: 300_000, // ₹3,000
        },
      ],
      monthly_budget_paise: 400_000,
      existing_debts: [],
    });

    const wallets = await service.getWalletsWithBalances(userId);
    bankId = wallets.find((w) => w.name === "Primary Bank")!.wallet_id;
    savingsId = wallets.find((w) => w.name === "Savings Vault")!.wallet_id;
    const snap = await service.getSnapshot();
    categoryId = snap.categories.find(
      (c) => c.user_id === userId && c.type === "expense"
    )!.category_id;
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("rejects unsafe non-HTTP URLs for product links and images", () => {
    const res = CreateWishlistItemSchema.safeParse({
      operation_id: "op_unsafe_url",
      item_name: "Keyboard",
      estimated_price_paise: 250_000,
      product_url: "javascript:alert(1)",
    });
    expect(res.success).toBe(false);

    const imgRes = CreateWishlistItemSchema.safeParse({
      operation_id: "op_unsafe_img",
      item_name: "Keyboard",
      estimated_price_paise: 250_000,
      product_image_url: "data:text/html,<script>",
    });
    expect(imgRes.success).toBe(false);
  });

  it("creates, edits, links goals without double-counting, and never mutates wallet balances while planned", async () => {
    const { goal } = await service.createSavingsGoal(userId, {
      operation_id: "op_w_goal_1",
      name: "Headphones Fund",
      target_amount_paise: 250_000, // ₹2,500
      target_date: "2027-01-15",
      linked_wallet_id: savingsId,
      icon: "Target",
      description: "",
      initial_allocation_paise: 200_000, // ₹2,000
    });

    const { item } = await service.createWishlistItem(userId, {
      operation_id: "op_w_create_1",
      item_name: "ANC Headphones",
      category_id: categoryId,
      estimated_price_paise: 250_000, // ₹2,500
      product_url: "https://example.com/anc",
      product_image_url: "",
      priority: "high",
      target_purchase_date: "2027-01-15",
      linked_goal_id: goal.goal_id,
      create_goal_wallet_id: "",
      notes: "Wait for republic day sale",
    });

    // Reject linking the exact same goal to a second planned wishlist item
    await expect(
      service.createWishlistItem(userId, {
        operation_id: "op_w_create_dup_goal",
        item_name: "Tablet Stand",
        category_id: categoryId,
        estimated_price_paise: 150_000,
        product_url: "",
        product_image_url: "",
        priority: "medium",
        target_purchase_date: "",
        linked_goal_id: goal.goal_id,
        create_goal_wallet_id: "",
        notes: "",
      })
    ).rejects.toThrow(DomainConflictError);

    // Inline goal creation creates a distinct dedicated goal
    const item2 = await service.createWishlistItem(userId, {
      operation_id: "op_w_create_2",
      item_name: "Mechanical Keyboard",
      category_id: categoryId,
      estimated_price_paise: 400_000, // ₹4,000
      product_url: "",
      product_image_url: "",
      priority: "low",
      target_purchase_date: "",
      linked_goal_id: "",
      create_goal_wallet_id: savingsId,
      notes: "",
    });
    expect(item2.goal?.goal_id).toBeTruthy();
    expect(item2.item.linked_goal_id).toBe(item2.goal?.goal_id);

    // Edit item 1 price downwards to ₹1,800 -> readiness becomes 100% (ready_to_buy)
    await service.updateWishlistItem(userId, item.wishlist_id, {
      operation_id: "op_w_edit_1",
      estimated_price_paise: 180_000,
    });

    const overview = await service.getWishlistOverview(userId);
    expect(overview.summary.planned_count).toBe(2);
    expect(overview.summary.ready_count).toBe(1);
    expect(overview.summary.total_allocated_savings_paise).toBe(200_000);
    expect(overview.summary.total_estimated_planned_paise).toBe(580_000);

    // Planned wishlist items NEVER change wallet balances or budgets
    const wallets = await service.getWalletsWithBalances(userId);
    expect(wallets.reduce((s, w) => s + w.current_balance_paise, 0)).toBe(900_000);
    const snap = await service.getSnapshot();
    const budgets = computeBudgetUtilizations(
      snap.budgets.filter((b) => b.user_id === userId),
      snap.categories.filter((c) => c.user_id === userId),
      snap.transactions.filter((t) => t.user_id === userId),
      "2026-12"
    );
    expect(budgets.total_net_expense_paise).toBe(0);
  });

  it("prevents double-counting even if snapshot rows share a goal ID", () => {
    const base = emptySnapshot();
    const snap = {
      ...base,
      wallets: [
        {
          wallet_id: "w_sav",
          user_id: "u1",
          name: "Savings",
          type: "savings" as const,
          bank_name: "SBI",
          masked_identifier: "",
          opening_balance_paise: 500_000,
          opening_balance_at: "2026-12-01T00:00:00.000Z",
          status: "active" as const,
          created_at: "2026-12-01T00:00:00.000Z",
        },
      ],
      savingsGoals: [
        {
          goal_id: "g_shared",
          user_id: "u1",
          linked_wallet_id: "w_sav",
          name: "Shared Goal",
          target_amount_paise: 500_000,
          target_date: "",
          icon: "Target",
          description: "",
          status: "active" as const,
          created_at: "2026-12-01T00:00:00.000Z",
          updated_at: "2026-12-01T00:00:00.000Z",
        },
      ],
      goalAllocations: [
        {
          allocation_id: "a1",
          user_id: "u1",
          goal_id: "g_shared",
          wallet_id: "w_sav",
          transaction_id: "",
          signed_amount_paise: 200_000,
          created_at: "2026-12-01T00:00:00.000Z",
        },
      ],
      wishlist: [
        {
          wishlist_id: "w_high",
          user_id: "u1",
          item_name: "High Priority",
          category_id: "",
          estimated_price_paise: 300_000,
          product_url: "",
          product_image_url: "",
          priority: "high" as const,
          target_purchase_date: "",
          linked_goal_id: "g_shared",
          notes: "",
          status: "planned" as const,
          actual_purchase_paise: 0,
          purchased_at: "",
          linked_transaction_id: "",
          created_at: "2026-12-01T00:00:00.000Z",
          updated_at: "2026-12-01T00:00:00.000Z",
        },
        {
          wishlist_id: "w_low",
          user_id: "u1",
          item_name: "Low Priority",
          category_id: "",
          estimated_price_paise: 250_000,
          product_url: "",
          product_image_url: "",
          priority: "low" as const,
          target_purchase_date: "",
          linked_goal_id: "g_shared",
          notes: "",
          status: "planned" as const,
          actual_purchase_paise: 0,
          purchased_at: "",
          linked_transaction_id: "",
          created_at: "2026-12-02T00:00:00.000Z",
          updated_at: "2026-12-02T00:00:00.000Z",
        },
      ],
    };

    const overview = computeWishlistOverview(snap, "u1");
    expect(overview.summary.total_allocated_savings_paise).toBe(200_000);
    const highView = overview.items.find((i) => i.wishlist_id === "w_high")!;
    const lowView = overview.items.find((i) => i.wishlist_id === "w_low")!;
    expect(highView.allocated_savings_paise).toBe(200_000);
    expect(lowView.allocated_savings_paise).toBe(0);
  });

  it("records new expense on purchase, syncs on edit/undo, and never reverses expense on remove", async () => {
    const { item } = await service.createWishlistItem(userId, {
      operation_id: "op_w_buy_1",
      item_name: "Desk Lamp",
      category_id: categoryId,
      estimated_price_paise: 150_000, // ₹1,500 est
      product_url: "",
      product_image_url: "",
      priority: "medium",
      target_purchase_date: "",
      linked_goal_id: "",
      create_goal_wallet_id: "",
      notes: "",
    });

    const purchased = await service.markWishlistPurchased(userId, item.wishlist_id, {
      operation_id: "op_w_mark_1",
      mode: "new_expense",
      amount_paise: 120_000, // Paid ₹1,200 actual
      source_wallet_id: bankId,
      category_id: categoryId,
      payment_method: "gpay",
      occurred_at: "2026-12-10T10:00:00.000Z",
      merchant: "Lamp Studio",
      note: "Discounted price",
    });
    expect(purchased.item.status).toBe("purchased");
    expect(purchased.item.actual_purchase_paise).toBe(120_000);

    // Duplicate mark purchased fails cleanly without duplicate expense creation
    await expect(
      service.markWishlistPurchased(userId, item.wishlist_id, {
        operation_id: "op_w_mark_dup",
        mode: "new_expense",
        amount_paise: 120_000,
        source_wallet_id: bankId,
        category_id: categoryId,
        payment_method: "gpay",
        occurred_at: "2026-12-10T10:00:00.000Z",
      })
    ).rejects.toThrow(DomainConflictError);

    // Purchased wishlist items cannot be removed
    await expect(
      service.removeWishlistItem(userId, item.wishlist_id, "op_w_rm_purchased")
    ).rejects.toThrow(DomainConflictError);

    // Correcting the linked expense updates wishlist actual price & linked transaction ID
    const corrected = await service.correctTransaction(
      userId,
      purchased.transaction.transaction_id,
      {
        operation_id: "op_w_correct_tx",
        amount_paise: 135_000,
      }
    );
    let overview = await service.getWishlistOverview(userId);
    let itemView = overview.items.find((i) => i.wishlist_id === item.wishlist_id)!;
    expect(itemView.actual_purchase_paise).toBe(135_000);
    expect(itemView.linked_transaction_id).toBe(corrected.transaction.transaction_id);

    // Undoing the linked expense reverts the wishlist item back to planned
    await service.voidTransaction(
      userId,
      corrected.transaction.transaction_id,
      "op_w_undo_tx"
    );
    overview = await service.getWishlistOverview(userId);
    itemView = overview.items.find((i) => i.wishlist_id === item.wishlist_id)!;
    expect(itemView.status).toBe("planned");
    expect(itemView.actual_purchase_paise).toBe(0);
    expect(itemView.linked_transaction_id).toBe("");

    // Removing an unpurchased (cancelled/planned) item never touches existing ledger expenses
    const { transaction: standaloneExp } = await service.createTransaction(userId, {
      operation_id: "op_exp_linkable",
      type: "expense",
      amount_paise: 90_000,
      source_wallet_id: bankId,
      destination_wallet_id: "",
      category_id: categoryId,
      contact_id: "",
      debt_id: "",
      payment_method: "upi",
      merchant: "USB Hub",
      note: "",
      occurred_at: "2026-12-12T10:00:00.000Z",
      due_at: "",
    });
    await service.markWishlistPurchased(userId, item.wishlist_id, {
      operation_id: "op_w_link_existing",
      mode: "link_existing",
      existing_transaction_id: standaloneExp.transaction_id,
    });
    // Cancelling a purchased item leaves the linked expense posted & untouched
    await service.updateWishlistItem(userId, item.wishlist_id, {
      operation_id: "op_w_cancel_purchased",
      status: "cancelled",
    });
    const finalSnap = await service.getSnapshot();
    expect(
      finalSnap.transactions.find(
        (t) => t.transaction_id === standaloneExp.transaction_id
      )?.status
    ).toBe("posted");
  });
});
