"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Button, FieldLabel, Input, Select } from "@/components/ui/primitives";
import { BottomSheet, useToast } from "@/components/ui/mobile-overlays";
import { apiFetch, newOperationId } from "@/lib/utils/api-client";
import {
  formatIstDate,
  istDatetimeLocalToUtcIso,
  toIstDatetimeLocalValue,
} from "@/lib/utils/dates";
import {
  formatPaiseForInput,
  formatPaiseToInr,
  parseInrToPaise,
} from "@/lib/utils/money";
import type {
  WishlistItemView,
  WishlistOverview,
} from "@/domain/wishlist/engine";
import type {
  PaymentMethod,
  TransactionRecord,
  WishlistPriority,
} from "@/types/domain";

export function WishlistItemSheet({
  open,
  onClose,
  overview,
  editingItem,
}: {
  open: boolean;
  onClose: () => void;
  overview: WishlistOverview;
  editingItem: WishlistItemView | null;
}) {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [itemName, setItemName] = useState(editingItem?.item_name ?? "");
  const [estimatedPrice, setEstimatedPrice] = useState(
    editingItem ? formatPaiseForInput(editingItem.estimated_price_paise) : ""
  );
  const [categoryId, setCategoryId] = useState(
    editingItem?.category_id || overview.categories[0]?.category_id || ""
  );
  const [priority, setPriority] = useState<WishlistPriority>(
    editingItem?.priority ?? "medium"
  );
  const [targetDate, setTargetDate] = useState(
    editingItem?.target_purchase_date ?? ""
  );
  const [goalMode, setGoalMode] = useState<"none" | "existing" | "new">(
    editingItem?.linked_goal_id ? "existing" : "none"
  );
  const [linkedGoalId, setLinkedGoalId] = useState(
    editingItem?.linked_goal_id ?? ""
  );
  const [createGoalWalletId, setCreateGoalWalletId] = useState(
    overview.savings_wallets[0]?.wallet_id ?? ""
  );
  const [productUrl, setProductUrl] = useState(editingItem?.product_url ?? "");
  const [productImageUrl, setProductImageUrl] = useState(
    editingItem?.product_image_url ?? ""
  );
  const [notes, setNotes] = useState(editingItem?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const availableGoals = overview.goals.filter(
    (g) =>
      g.status !== "archived" &&
      (!g.linked_wishlist_item_id ||
        g.linked_wishlist_item_id === editingItem?.wishlist_id)
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setError(null);
    setSaving(true);
    try {
      const pricePaise = parseInrToPaise(estimatedPrice);
      if (pricePaise <= 0) {
        throw new Error("Estimated price must be greater than ₹0");
      }

      const payload = {
        operation_id: newOperationId(),
        item_name: itemName.trim(),
        category_id: categoryId,
        estimated_price_paise: pricePaise,
        product_url: productUrl.trim(),
        product_image_url: productImageUrl.trim(),
        priority,
        target_purchase_date: targetDate,
        linked_goal_id: goalMode === "existing" ? linkedGoalId : "",
        create_goal_wallet_id:
          goalMode === "new" ? createGoalWalletId : "",
        notes: notes.trim(),
      };

      if (editingItem) {
        await apiFetch(`/api/wishlist/${editingItem.wishlist_id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        showToast("Wishlist item updated", "success");
      } else {
        await apiFetch("/api/wishlist", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        showToast("Wishlist item added", "success");
      }

      await queryClient.invalidateQueries();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not save wishlist item"
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={editingItem ? "Edit wishlist item" : "Add wishlist item"}
      subtitle="Plan future purchases without touching wallet balances or expense budgets."
      footer={
        <Button
          type="submit"
          form="wishlist-item-form"
          disabled={saving}
          className="w-full"
        >
          {saving
            ? "Saving..."
            : editingItem
            ? "Save changes"
            : "Add to wishlist"}
        </Button>
      }
    >
      <form id="wishlist-item-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <p
            role="alert"
            className="rounded-xl bg-[#B84545]/10 px-3 py-2 text-xs text-[#962F2F]"
          >
            {error}
          </p>
        )}

        <div>
          <FieldLabel>Item name</FieldLabel>
          <Input
            autoFocus
            value={itemName}
            onChange={(e) => setItemName(e.target.value)}
            placeholder="e.g. Sony WH-1000XM5 Headphones"
            required
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <FieldLabel>Estimated price (₹)</FieldLabel>
            <Input
              inputMode="decimal"
              value={estimatedPrice}
              onChange={(e) => setEstimatedPrice(e.target.value)}
              placeholder="24999"
              required
            />
          </div>
          <div>
            <FieldLabel>Priority</FieldLabel>
            <Select
              aria-label="Priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as WishlistPriority)}
            >
              <option value="high">High priority</option>
              <option value="medium">Medium priority</option>
              <option value="low">Low priority</option>
            </Select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <FieldLabel>Category</FieldLabel>
            <Select
              aria-label="Category"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              <option value="">Uncategorized</option>
              {overview.categories.map((c) => (
                <option key={c.category_id} value={c.category_id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <FieldLabel>Target purchase date (optional)</FieldLabel>
            <Input
              type="date"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
            />
          </div>
        </div>

        <div className="space-y-2 rounded-2xl border border-[#DDDDDD] p-3">
          <FieldLabel>Savings goal link (optional)</FieldLabel>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ["none", "No goal"],
                ["existing", "Link existing"],
                ["new", "Create goal"],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setGoalMode(val)}
                className={`min-h-[38px] rounded-xl px-2 text-xs font-medium ${
                  goalMode === val
                    ? "bg-[#202123] text-white"
                    : "border border-[#DDDDDD] bg-white text-[#171717]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {goalMode === "existing" && (
            <Select
              aria-label="Linked savings goal"
              value={linkedGoalId}
              onChange={(e) => setLinkedGoalId(e.target.value)}
            >
              <option value="">Select a savings goal</option>
              {availableGoals.map((g) => (
                <option key={g.goal_id} value={g.goal_id}>
                  {g.name} ({formatPaiseToInr(g.allocated_paise)} saved)
                </option>
              ))}
            </Select>
          )}

          {goalMode === "new" &&
            (overview.savings_wallets.length === 0 ? (
              <p className="text-[11px] text-[#9C5B16]">
                Set up a savings wallet on the Savings page first to create a new goal.
              </p>
            ) : (
              <Select
                aria-label="Savings wallet for new goal"
                value={createGoalWalletId}
                onChange={(e) => setCreateGoalWalletId(e.target.value)}
              >
                {overview.savings_wallets.map((w) => (
                  <option key={w.wallet_id} value={w.wallet_id}>
                    {w.name} ({formatPaiseToInr(w.unallocated_paise)} free)
                  </option>
                ))}
              </Select>
            ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <FieldLabel>Product URL (optional)</FieldLabel>
            <Input
              type="url"
              value={productUrl}
              onChange={(e) => setProductUrl(e.target.value)}
              placeholder="https://example.com/item"
            />
          </div>
          <div>
            <FieldLabel>Image URL (optional)</FieldLabel>
            <Input
              type="url"
              value={productImageUrl}
              onChange={(e) => setProductImageUrl(e.target.value)}
              placeholder="https://example.com/photo.jpg"
            />
          </div>
        </div>

        <div>
          <FieldLabel>Notes (optional)</FieldLabel>
          <Input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Variant, store, or price drop notes"
          />
        </div>
      </form>
    </BottomSheet>
  );
}

export function MarkPurchasedSheet({
  item,
  overview,
  onClose,
}: {
  item: WishlistItemView | null;
  overview: WishlistOverview;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { showToast } = useToast();

  const [mode, setMode] = useState<"new_expense" | "link_existing">(
    "new_expense"
  );
  const [amount, setAmount] = useState(
    item ? formatPaiseForInput(item.estimated_price_paise) : ""
  );
  const [sourceWalletId, setSourceWalletId] = useState(
    overview.spending_wallets.find(
      (w) => w.current_balance_paise >= (item?.estimated_price_paise ?? 0)
    )?.wallet_id ??
      overview.spending_wallets[0]?.wallet_id ??
      ""
  );
  const [categoryId, setCategoryId] = useState(
    item?.category_id || overview.categories[0]?.category_id || ""
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("gpay");
  const [occurredAtLocal, setOccurredAtLocal] = useState(() =>
    toIstDatetimeLocalValue(new Date().toISOString())
  );
  const [merchant, setMerchant] = useState(item?.item_name ?? "");
  const [note, setNote] = useState("");
  const [existingTxId, setExistingTxId] = useState(
    overview.recent_expenses[0]?.transaction_id ?? ""
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!item) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!item || submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      let body: Record<string, unknown>;
      if (mode === "new_expense") {
        const amountPaise = parseInrToPaise(amount);
        if (amountPaise <= 0) {
          throw new Error("Actual purchase price must be greater than ₹0");
        }
        body = {
          operation_id: newOperationId(),
          mode: "new_expense",
          amount_paise: amountPaise,
          source_wallet_id: sourceWalletId,
          category_id: categoryId,
          payment_method: paymentMethod,
          occurred_at: istDatetimeLocalToUtcIso(occurredAtLocal),
          merchant: merchant.trim(),
          note: note.trim(),
        };
      } else {
        if (!existingTxId) {
          throw new Error("Select an existing expense transaction");
        }
        body = {
          operation_id: newOperationId(),
          mode: "link_existing",
          existing_transaction_id: existingTxId,
        };
      }

      const res = await apiFetch<{
        item: WishlistItemView;
        transaction: TransactionRecord;
      }>(`/api/wishlist/${item.wishlist_id}/purchase`, {
        method: "POST",
        body: JSON.stringify(body),
      });

      onClose();
      if (mode === "new_expense") {
        const txId = res.transaction.transaction_id;
        showToast("Purchased and expense recorded", {
          tone: "success",
          durationMs: 10_000,
          action: {
            label: "Undo",
            onClick: async () => {
              try {
                await apiFetch(
                  `/api/transactions/${txId}?operation_id=${newOperationId()}`,
                  { method: "DELETE" }
                );
                await queryClient.invalidateQueries();
                router.refresh();
                showToast("Purchase expense undone", "success");
              } catch (err) {
                showToast(
                  err instanceof Error ? err.message : "Could not undo expense",
                  "error"
                );
              }
            },
          },
        });
      } else {
        showToast("Wishlist item linked to expense", "success");
      }

      await queryClient.invalidateQueries();
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not mark item as purchased"
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <BottomSheet
      open={Boolean(item)}
      onClose={onClose}
      title="Mark as purchased"
      subtitle={item.item_name}
      footer={
        <Button
          type="submit"
          form="mark-purchased-form"
          disabled={
            submitting ||
            (mode === "link_existing" && overview.recent_expenses.length === 0)
          }
          className="w-full"
        >
          {submitting
            ? "Saving..."
            : mode === "new_expense"
            ? "Record expense & complete"
            : "Link expense & complete"}
        </Button>
      }
    >
      <form id="mark-purchased-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <p
            role="alert"
            className="rounded-xl bg-[#B84545]/10 px-3 py-2 text-xs text-[#962F2F]"
          >
            {error}
          </p>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setMode("new_expense")}
            className={`min-h-[42px] rounded-2xl border px-3 text-xs font-medium ${
              mode === "new_expense"
                ? "border-[#202123] bg-[#202123] text-white"
                : "border-[#DDDDDD] bg-white text-[#171717]"
            }`}
          >
            Record new expense
          </button>
          <button
            type="button"
            onClick={() => setMode("link_existing")}
            className={`min-h-[42px] rounded-2xl border px-3 text-xs font-medium ${
              mode === "link_existing"
                ? "border-[#202123] bg-[#202123] text-white"
                : "border-[#DDDDDD] bg-white text-[#171717]"
            }`}
          >
            Link existing expense
          </button>
        </div>

        {mode === "new_expense" ? (
          <>
            <div>
              <FieldLabel>Actual purchase price (₹)</FieldLabel>
              <Input
                autoFocus
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="text-2xl font-semibold tabular-nums"
                required
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <FieldLabel>Source wallet</FieldLabel>
                <Select
                  aria-label="Source wallet"
                  value={sourceWalletId}
                  onChange={(e) => setSourceWalletId(e.target.value)}
                  required
                >
                  {overview.spending_wallets.map((w) => (
                    <option key={w.wallet_id} value={w.wallet_id}>
                      {w.name} ({formatPaiseToInr(w.current_balance_paise)})
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <FieldLabel>Category</FieldLabel>
                <Select
                  aria-label="Purchase category"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  required
                >
                  {overview.categories.map((c) => (
                    <option key={c.category_id} value={c.category_id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <FieldLabel>Purchase date &amp; time (IST)</FieldLabel>
                <Input
                  type="datetime-local"
                  value={occurredAtLocal}
                  onChange={(e) => setOccurredAtLocal(e.target.value)}
                  required
                />
              </div>
              <div>
                <FieldLabel>Payment method</FieldLabel>
                <Select
                  aria-label="Payment method"
                  value={paymentMethod}
                  onChange={(e) =>
                    setPaymentMethod(e.target.value as PaymentMethod)
                  }
                >
                  <option value="gpay">Google Pay</option>
                  <option value="upi">UPI</option>
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                  <option value="bank_transfer">Bank transfer</option>
                  <option value="other">Other</option>
                </Select>
              </div>
            </div>

            <div>
              <FieldLabel>Merchant / Store (optional)</FieldLabel>
              <Input
                value={merchant}
                onChange={(e) => setMerchant(e.target.value)}
                placeholder={item.item_name}
              />
            </div>

            <div>
              <FieldLabel>Note (optional)</FieldLabel>
              <Input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Order ID or receipt note"
              />
            </div>
          </>
        ) : overview.recent_expenses.length === 0 ? (
          <p className="rounded-2xl bg-[#F7F7F7] px-4 py-4 text-xs text-[#737373]">
            No unlinked posted expenses are available. Record a new expense instead.
          </p>
        ) : (
          <div>
            <FieldLabel>Select recorded expense</FieldLabel>
            <Select
              aria-label="Existing expense transaction"
              value={existingTxId}
              onChange={(e) => setExistingTxId(e.target.value)}
              required
            >
              {overview.recent_expenses.map((tx) => (
                <option key={tx.transaction_id} value={tx.transaction_id}>
                  {(tx.merchant || "Expense")} • {formatPaiseToInr(tx.amount_paise)} •{" "}
                  {formatIstDate(tx.occurred_at)}
                </option>
              ))}
            </Select>
            <p className="mt-1.5 text-[11px] text-[#737373]">
              Linking reuses this existing expense without creating a duplicate ledger entry.
            </p>
          </div>
        )}
      </form>
    </BottomSheet>
  );
}
