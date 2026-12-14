"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bookmark,
  CheckCircle2,
  ExternalLink,
  Pencil,
  PiggyBank,
  Plus,
  RotateCcw,
  Search,
  ShoppingBag,
  Trash2,
  XCircle,
} from "lucide-react";
import {
  Button,
  Card,
  EmptyState,
  Input,
  Select,
  SkeletonCard,
  StatusPill,
} from "@/components/ui/primitives";
import { ConfirmDialog, useToast } from "@/components/ui/mobile-overlays";
import {
  MarkPurchasedSheet,
  WishlistItemSheet,
} from "@/components/wishlist/wishlist-sheets";
import { apiFetch, newOperationId } from "@/lib/utils/api-client";
import { formatIstDate } from "@/lib/utils/dates";
import { formatPaiseToInr } from "@/lib/utils/money";
import type {
  WishlistItemView,
  WishlistOverview,
} from "@/domain/wishlist/engine";

const PRIORITY_BADGE_TONE = {
  high: "error",
  medium: "warning",
  low: "neutral",
} as const;

export default function WishlistPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [statusFilter, setStatusFilter] = useState<
    "planned" | "purchased" | "cancelled" | "all"
  >("planned");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<
    "priority" | "price_desc" | "price_asc" | "readiness" | "newest"
  >("priority");

  const [itemSheetOpen, setItemSheetOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<WishlistItemView | null>(null);
  const [purchasingItem, setPurchasingItem] = useState<WishlistItemView | null>(null);
  const [removingItem, setRemovingItem] = useState<WishlistItemView | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ["wishlist"],
    queryFn: () => apiFetch<WishlistOverview>("/api/wishlist"),
  });

  const filteredItems = useMemo(() => {
    const list = data?.items ?? [];
    const qNorm = searchQuery.trim().toLowerCase();

    return list
      .filter((item) => {
        if (statusFilter !== "all" && item.status !== statusFilter) return false;
        if (priorityFilter && item.priority !== priorityFilter) return false;
        if (categoryFilter && item.category_id !== categoryFilter) return false;
        if (qNorm) {
          const hay = `${item.item_name} ${item.notes} ${item.category_name} ${item.linked_goal_name}`.toLowerCase();
          if (!hay.includes(qNorm)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "price_desc") {
          return b.estimated_price_paise - a.estimated_price_paise;
        }
        if (sortBy === "price_asc") {
          return a.estimated_price_paise - b.estimated_price_paise;
        }
        if (sortBy === "readiness") {
          return b.readiness_percent - a.readiness_percent;
        }
        if (sortBy === "newest") {
          return Date.parse(b.created_at) - Date.parse(a.created_at);
        }
        return 0;
      });
  }, [data?.items, statusFilter, priorityFilter, categoryFilter, searchQuery, sortBy]);

  async function handleStatusChange(
    item: WishlistItemView,
    nextStatus: "planned" | "cancelled"
  ) {
    if (actionBusy) return;
    setActionBusy(true);
    try {
      await apiFetch(`/api/wishlist/${item.wishlist_id}`, {
        method: "PATCH",
        body: JSON.stringify({
          operation_id: newOperationId(),
          status: nextStatus,
        }),
      });
      showToast(
        nextStatus === "cancelled" ? "Wishlist item cancelled" : "Restored to planned",
        "success"
      );
      await queryClient.invalidateQueries();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not update wishlist item",
        "error"
      );
    } finally {
      setActionBusy(false);
    }
  }

  async function handleConfirmRemove() {
    if (!removingItem || actionBusy) return;
    setActionBusy(true);
    try {
      await apiFetch(
        `/api/wishlist/${removingItem.wishlist_id}?operation_id=${newOperationId()}`,
        { method: "DELETE" }
      );
      setRemovingItem(null);
      showToast("Wishlist item removed", "success");
      await queryClient.invalidateQueries();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Could not remove wishlist item",
        "error"
      );
    } finally {
      setActionBusy(false);
    }
  }

  if (isLoading) {
    return (
      <div className="space-y-4">
        <SkeletonCard className="h-14" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <SkeletonCard className="h-24" />
          <SkeletonCard className="h-24" />
          <SkeletonCard className="h-24" />
          <SkeletonCard className="h-24" />
        </div>
        <SkeletonCard className="h-44" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <EmptyState
        icon={<Bookmark className="h-5 w-5" />}
        title="Unable to load wishlist"
        description={error instanceof Error ? error.message : "Please try again."}
      />
    );
  }

  const s = data.summary;

  return (
    <div className="space-y-5">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-[#171717]">
            Wishlist
          </h1>
          <p className="text-xs text-[#737373]">
            Plan upcoming purchases, track allocated savings, and record expenses on purchase.
          </p>
        </div>
        <Button
          type="button"
          onClick={() => {
            setEditingItem(null);
            setItemSheetOpen(true);
          }}
        >
          <Plus className="h-4 w-4" />
          <span>Add item</span>
        </Button>
      </header>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        <Card className="bg-[#202123] p-4 text-white">
          <span className="text-[11px] text-white/65">Planned total</span>
          <p className="mt-1 text-xl font-semibold tabular-nums">
            {formatPaiseToInr(s.total_estimated_planned_paise)}
          </p>
          <span className="mt-1 block text-[11px] text-[#67F542]">
            {s.planned_count} planned • {s.ready_count} ready
          </span>
        </Card>

        <Card className="p-4">
          <span className="text-[11px] text-[#737373]">Allocated savings</span>
          <p className="mt-1 text-xl font-semibold text-[#3E7E26] tabular-nums">
            {formatPaiseToInr(s.total_allocated_savings_paise)}
          </p>
          <span className="mt-1 block text-[11px] text-[#737373] tabular-nums">
            Need {formatPaiseToInr(s.total_remaining_to_save_paise)} more
          </span>
        </Card>

        <Card className="p-4">
          <span className="text-[11px] text-[#737373]">Completed purchases</span>
          <p className="mt-1 text-xl font-semibold tabular-nums">
            {s.purchased_count}
          </p>
          <span className="mt-1 block truncate text-[11px] text-[#737373] tabular-nums">
            Actual: {formatPaiseToInr(s.total_actual_purchased_paise)}
          </span>
        </Card>

        <Card className="p-4">
          <span className="text-[11px] text-[#737373]">Est. vs actual</span>
          <p className="mt-1 text-xl font-semibold tabular-nums">
            {formatPaiseToInr(
              s.total_actual_purchased_paise - s.total_estimated_for_purchased_paise,
              { showSign: true }
            )}
          </p>
          <Link
            href="/savings"
            className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[#171717] underline underline-offset-2"
          >
            <PiggyBank className="h-3 w-3" />
            <span>Manage savings goals</span>
          </Link>
        </Card>
      </div>

      {/* Filters & Search */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              ["planned", `Planned (${s.planned_count})`],
              ["purchased", `Purchased (${s.purchased_count})`],
              ["cancelled", `Cancelled (${s.cancelled_count})`],
              ["all", "All"],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setStatusFilter(val)}
              className={`min-h-[38px] rounded-full px-3.5 text-xs font-medium transition-colors ${
                statusFilter === val
                  ? "bg-[#202123] text-white"
                  : "border border-[#DDDDDD] bg-white text-[#171717]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative sm:col-span-2 lg:col-span-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#737373]" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search items..."
              className="rounded-full pl-10"
            />
          </div>
          <Select
            aria-label="Filter by priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
          >
            <option value="">All priorities</option>
            <option value="high">High priority</option>
            <option value="medium">Medium priority</option>
            <option value="low">Low priority</option>
          </Select>
          <Select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="">All categories</option>
            {data.categories.map((c) => (
              <option key={c.category_id} value={c.category_id}>
                {c.name}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Sort items"
            value={sortBy}
            onChange={(e) =>
              setSortBy(
                e.target.value as
                  | "priority"
                  | "price_desc"
                  | "price_asc"
                  | "readiness"
                  | "newest"
              )
            }
          >
            <option value="priority">Sort: Priority</option>
            <option value="readiness">Sort: Most saved</option>
            <option value="price_desc">Sort: Highest cost</option>
            <option value="price_asc">Sort: Lowest cost</option>
            <option value="newest">Sort: Newest</option>
          </Select>
        </div>
      </div>

      {/* Wishlist Items List */}
      {filteredItems.length === 0 ? (
        <EmptyState
          icon={<Bookmark className="h-5 w-5" />}
          title={
            data.items.length === 0
              ? "Your wishlist is empty"
              : "No matching wishlist items"
          }
          description={
            data.items.length === 0
              ? "Save items you plan to buy, link a savings goal, and convert them to real expenses when purchased."
              : "Try switching status tabs or clearing your filters."
          }
          action={
            data.items.length === 0 ? (
              <Button
                type="button"
                onClick={() => {
                  setEditingItem(null);
                  setItemSheetOpen(true);
                }}
              >
                <Plus className="h-4 w-4" />
                <span>Add your first item</span>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {filteredItems.map((item) => {
            const variance = item.price_variance_paise;
            return (
              <Card key={item.wishlist_id} className="flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                      {item.product_image_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.product_image_url}
                          alt={item.item_name}
                          className="h-12 w-12 shrink-0 rounded-2xl border border-[#DDDDDD] object-cover"
                        />
                      ) : (
                        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#EDEDED] text-[#171717]">
                          <ShoppingBag className="h-5 w-5" />
                        </span>
                      )}

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h2 className="truncate text-base font-semibold text-[#171717]">
                            {item.item_name}
                          </h2>
                          <StatusPill tone={PRIORITY_BADGE_TONE[item.priority]}>
                            {item.priority}
                          </StatusPill>
                          {item.ready_to_buy && (
                            <StatusPill tone="income">
                              <CheckCircle2 className="mr-1 h-3 w-3" />
                              Ready
                            </StatusPill>
                          )}
                          {item.status === "purchased" && (
                            <StatusPill tone="income">Purchased</StatusPill>
                          )}
                          {item.status === "cancelled" && (
                            <StatusPill tone="neutral">Cancelled</StatusPill>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-[#737373]">
                          {item.category_name}
                          {item.target_purchase_date
                            ? ` • Target ${item.target_purchase_date}`
                            : ""}
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <span className="block text-[11px] text-[#737373]">Est.</span>
                      <span className="text-base font-semibold text-[#171717] tabular-nums">
                        {formatPaiseToInr(item.estimated_price_paise)}
                      </span>
                    </div>
                  </div>

                  {/* Savings Readiness Bar for Planned Items */}
                  {item.status === "planned" && (
                    <div className="rounded-2xl bg-[#F7F7F7] p-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-[#171717]">
                          {item.linked_goal_name
                            ? `Goal: ${item.linked_goal_name}`
                            : "No savings goal linked"}
                        </span>
                        <span className="tabular-nums text-[#737373]">
                          {item.readiness_percent}%
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#E5E5E5]">
                        <div
                          className={`h-full rounded-full transition-all ${
                            item.ready_to_buy ? "bg-[#67B54B]" : "bg-[#202123]"
                          }`}
                          style={{
                            width: `${Math.min(100, Math.max(0, item.readiness_percent))}%`,
                          }}
                        />
                      </div>
                      <p className="mt-1.5 text-[11px] text-[#737373] tabular-nums">
                        Allocated: {formatPaiseToInr(item.allocated_savings_paise)} • Remaining:{" "}
                        {formatPaiseToInr(item.remaining_to_save_paise)}
                      </p>
                    </div>
                  )}

                  {/* Purchase Summary for Purchased Items */}
                  {item.status === "purchased" && (
                    <div className="rounded-2xl bg-[#F7F7F7] p-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[#171717] tabular-nums">
                          Paid: {formatPaiseToInr(item.actual_purchase_paise)}
                        </span>
                        {variance !== null && (
                          <span
                            className={`font-medium tabular-nums ${
                              variance <= 0 ? "text-[#3E7E26]" : "text-[#962F2F]"
                            }`}
                          >
                            {variance <= 0
                              ? `Saved ${formatPaiseToInr(Math.abs(variance))} vs estimate`
                              : `${formatPaiseToInr(variance)} over estimate`}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-[11px] text-[#737373]">
                        {item.purchased_at
                          ? `Purchased ${formatIstDate(item.purchased_at)}`
                          : ""}
                        {item.linked_transaction_id && (
                          <>
                            {" • "}
                            <Link
                              href={`/transactions/${item.linked_transaction_id}`}
                              className="font-medium text-[#171717] underline"
                            >
                              View linked expense
                            </Link>
                          </>
                        )}
                      </p>
                    </div>
                  )}

                  {item.notes && (
                    <p className="text-xs text-[#737373]">{item.notes}</p>
                  )}
                </div>

                {/* Card Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EDEDED] pt-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {item.status === "planned" && (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => setPurchasingItem(item)}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Mark purchased</span>
                      </Button>
                    )}

                    {item.product_url && (
                      <a
                        href={item.product_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-full border border-[#DDDDDD] bg-white px-3 text-xs font-medium text-[#171717] hover:bg-[#F7F7F7]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Product</span>
                      </a>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {item.status !== "purchased" && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setEditingItem(item);
                          setItemSheetOpen(true);
                        }}
                        aria-label={`Edit ${item.item_name}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                    )}

                    {item.status === "planned" && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={actionBusy}
                        onClick={() => handleStatusChange(item, "cancelled")}
                        aria-label={`Cancel ${item.item_name}`}
                      >
                        <XCircle className="h-3.5 w-3.5" />
                      </Button>
                    )}

                    {item.status === "cancelled" && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={actionBusy}
                        onClick={() => handleStatusChange(item, "planned")}
                        aria-label={`Restore ${item.item_name}`}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </Button>
                    )}

                    {item.status !== "purchased" && (
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        onClick={() => setRemovingItem(item)}
                        aria-label={`Remove ${item.item_name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Sheets & Dialogs */}
      {itemSheetOpen && (
        <WishlistItemSheet
          key={editingItem?.wishlist_id ?? "new"}
          open={itemSheetOpen}
          onClose={() => {
            setItemSheetOpen(false);
            setEditingItem(null);
          }}
          overview={data}
          editingItem={editingItem}
        />
      )}

      <MarkPurchasedSheet
        key={purchasingItem?.wishlist_id ?? "none"}
        item={purchasingItem}
        overview={data}
        onClose={() => setPurchasingItem(null)}
      />

      <ConfirmDialog
        open={Boolean(removingItem)}
        onClose={() => setRemovingItem(null)}
        onConfirm={handleConfirmRemove}
        title="Remove wishlist item?"
        description="Removes this unpurchased wishlist item without altering any wallet balances or financial history."
        confirmLabel="Remove item"
        loading={actionBusy}
      />
    </div>
  );
}
