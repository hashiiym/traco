import { computeSavingsOverview, type SavingsGoalSummary, type SavingsWalletSummary } from "@/domain/savings/engine";
import { isDisplayableTransaction } from "@/domain/finance/engine";
import { getIstMonthKey } from "@/lib/utils/dates";
import type {
  CategoryRecord,
  DatabaseSnapshot,
  TransactionRecord,
  WalletWithBalance,
  WishlistItemRecord,
  WishlistPriority,
} from "@/types/domain";

const PRIORITY_RANK: Record<WishlistPriority, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

export interface WishlistItemView extends WishlistItemRecord {
  category_name: string;
  linked_goal_name: string;
  linked_wallet_id: string;
  linked_wallet_name: string;
  allocated_savings_paise: number;
  remaining_to_save_paise: number;
  readiness_percent: number;
  ready_to_buy: boolean;
  price_variance_paise: number | null;
  linked_transaction: {
    transaction_id: string;
    merchant: string;
    occurred_at: string;
    amount_paise: number;
  } | null;
}

export interface WishlistSummary {
  planned_count: number;
  purchased_count: number;
  cancelled_count: number;
  ready_count: number;
  total_estimated_planned_paise: number;
  total_allocated_savings_paise: number;
  total_remaining_to_save_paise: number;
  total_estimated_for_purchased_paise: number;
  total_actual_purchased_paise: number;
}

export interface WishlistOverview {
  summary: WishlistSummary;
  items: WishlistItemView[];
  categories: CategoryRecord[];
  goals: Array<SavingsGoalSummary & { linked_wishlist_item_id: string }>;
  savings_wallets: SavingsWalletSummary[];
  spending_wallets: WalletWithBalance[];
  recent_expenses: TransactionRecord[];
}

export function computeWishlistOverview(
  snapshot: DatabaseSnapshot,
  userId: string
): WishlistOverview {
  const monthKey = getIstMonthKey(new Date());
  const savings = computeSavingsOverview(snapshot, userId, monthKey);

  const userCategories = snapshot.categories.filter(
    (c) => c.user_id === userId && c.type === "expense" && c.status === "active"
  );
  const categoryMap = new Map(
    snapshot.categories
      .filter((c) => c.user_id === userId)
      .map((c) => [c.category_id, c.name])
  );
  const goalMap = new Map(savings.goals.map((g) => [g.goal_id, g]));
  const txMap = new Map(
    snapshot.transactions
      .filter((t) => t.user_id === userId)
      .map((t) => [t.transaction_id, t])
  );

  // Exclude permanently soft-removed entries
  const visibleRaw = snapshot.wishlist.filter(
    (item) => item.user_id === userId && item.status !== "removed"
  );

  // Order planned items deterministically (high priority -> created_at) before assigning unique goal shares
  const plannedSorted = visibleRaw
    .filter((i) => i.status === "planned")
    .sort((a, b) => {
      const pDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      if (pDiff !== 0) return pDiff;
      return Date.parse(a.created_at) - Date.parse(b.created_at);
    });

  // Track which goal IDs have already been attributed so the same allocated rupee
  // is never counted toward two planned wishlist items.
  const attributedGoalIds = new Set<string>();
  const linkedWishlistByGoal = new Map<string, string>();
  const allocatedByWishlistId = new Map<string, number>();

  for (const item of plannedSorted) {
    if (!item.linked_goal_id) {
      allocatedByWishlistId.set(item.wishlist_id, 0);
      continue;
    }
    const goal = goalMap.get(item.linked_goal_id);
    if (!goal || attributedGoalIds.has(item.linked_goal_id)) {
      allocatedByWishlistId.set(item.wishlist_id, 0);
      continue;
    }
    attributedGoalIds.add(item.linked_goal_id);
    linkedWishlistByGoal.set(item.linked_goal_id, item.wishlist_id);
    allocatedByWishlistId.set(item.wishlist_id, goal.allocated_paise);
  }

  let plannedCount = 0;
  let purchasedCount = 0;
  let cancelledCount = 0;
  let readyCount = 0;
  let totalEstimatedPlannedPaise = 0;
  let totalAllocatedSavingsPaise = 0;
  let totalRemainingToSavePaise = 0;
  let totalEstimatedForPurchasedPaise = 0;
  let totalActualPurchasedPaise = 0;

  const items: WishlistItemView[] = visibleRaw
    .map((item) => {
      const goal = item.linked_goal_id ? goalMap.get(item.linked_goal_id) : undefined;
      const linkedTx = item.linked_transaction_id
        ? txMap.get(item.linked_transaction_id)
        : undefined;

      const allocated =
        item.status === "planned"
          ? allocatedByWishlistId.get(item.wishlist_id) ?? 0
          : goal?.allocated_paise ?? 0;

      const remainingToSave =
        item.status === "planned"
          ? Math.max(0, item.estimated_price_paise - allocated)
          : 0;

      const readinessPercent =
        item.status === "purchased"
          ? 100
          : item.estimated_price_paise > 0
          ? Math.min(100, Math.round((allocated * 100) / item.estimated_price_paise))
          : 0;

      const readyToBuy =
        item.status === "planned" &&
        item.estimated_price_paise > 0 &&
        allocated >= item.estimated_price_paise;

      if (item.status === "planned") {
        plannedCount += 1;
        if (readyToBuy) readyCount += 1;
        totalEstimatedPlannedPaise += item.estimated_price_paise;
        totalAllocatedSavingsPaise += allocated;
        totalRemainingToSavePaise += remainingToSave;
      } else if (item.status === "purchased") {
        purchasedCount += 1;
        totalEstimatedForPurchasedPaise += item.estimated_price_paise;
        totalActualPurchasedPaise += item.actual_purchase_paise;
      } else if (item.status === "cancelled") {
        cancelledCount += 1;
      }

      return {
        ...item,
        category_name: categoryMap.get(item.category_id) ?? "Uncategorized",
        linked_goal_name: goal?.name ?? "",
        linked_wallet_id: goal?.linked_wallet_id ?? "",
        linked_wallet_name: goal?.wallet_name ?? "",
        allocated_savings_paise: allocated,
        remaining_to_save_paise: remainingToSave,
        readiness_percent: readinessPercent,
        ready_to_buy: readyToBuy,
        price_variance_paise:
          item.status === "purchased"
            ? item.actual_purchase_paise - item.estimated_price_paise
            : null,
        linked_transaction:
          linkedTx && linkedTx.status === "posted"
            ? {
                transaction_id: linkedTx.transaction_id,
                merchant: linkedTx.merchant,
                occurred_at: linkedTx.occurred_at,
                amount_paise: linkedTx.amount_paise,
              }
            : null,
      };
    })
    .sort((a, b) => {
      if (a.status !== b.status) {
        const statusOrder = { planned: 0, purchased: 1, cancelled: 2, removed: 3 };
        return statusOrder[a.status] - statusOrder[b.status];
      }
      if (a.status === "planned") {
        const pDiff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
        if (pDiff !== 0) return pDiff;
      }
      return Date.parse(b.updated_at) - Date.parse(a.updated_at);
    });

  // Recent posted expense transactions available for linking a purchased item
  const alreadyLinkedTxIds = new Set(
    visibleRaw
      .filter((i) => i.status === "purchased" && i.linked_transaction_id)
      .map((i) => i.linked_transaction_id)
  );
  const recentExpenses = snapshot.transactions
    .filter(
      (t) =>
        t.user_id === userId &&
        t.type === "expense" &&
        isDisplayableTransaction(t) &&
        !alreadyLinkedTxIds.has(t.transaction_id)
    )
    .sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at))
    .slice(0, 40);

  return {
    summary: {
      planned_count: plannedCount,
      purchased_count: purchasedCount,
      cancelled_count: cancelledCount,
      ready_count: readyCount,
      total_estimated_planned_paise: totalEstimatedPlannedPaise,
      total_allocated_savings_paise: totalAllocatedSavingsPaise,
      total_remaining_to_save_paise: totalRemainingToSavePaise,
      total_estimated_for_purchased_paise: totalEstimatedForPurchasedPaise,
      total_actual_purchased_paise: totalActualPurchasedPaise,
    },
    items,
    categories: userCategories,
    goals: savings.goals.map((g) => ({
      ...g,
      linked_wishlist_item_id: linkedWishlistByGoal.get(g.goal_id) ?? "",
    })),
    savings_wallets: savings.savings_wallets,
    spending_wallets: [...savings.funding_wallets, ...savings.savings_wallets],
    recent_expenses: recentExpenses,
  };
}
