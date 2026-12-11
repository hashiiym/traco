"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  Button,
  FieldLabel,
  Input,
  Select,
} from "@/components/ui/primitives";
import { BottomSheet, useToast } from "@/components/ui/mobile-overlays";
import { apiFetch, newOperationId } from "@/lib/utils/api-client";
import {
  formatIstMonthLabel,
  istDatetimeLocalToUtcIso,
  toIstDatetimeLocalValue,
} from "@/lib/utils/dates";
import { formatPaiseToInr, parseInrToPaise } from "@/lib/utils/money";
import type {
  SavingsGoalSummary,
  SavingsOverview,
  SavingsWalletSummary,
} from "@/domain/savings/engine";
import type {
  PaymentMethod,
  TransactionRecord,
  WalletWithBalance,
} from "@/types/domain";

const GOAL_PRESETS = [
  "Emergency fund",
  "New laptop",
  "Electronics components",
  "Travel fund",
];

function useUndoToast() {
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const router = useRouter();

  return (message: string, transactionId?: string) => {
    if (!transactionId) {
      showToast(message, "success");
      return;
    }
    showToast(message, {
      tone: "success",
      durationMs: 10_000,
      action: {
        label: "Undo",
        onClick: async () => {
          try {
            await apiFetch(
              `/api/transactions/${transactionId}?operation_id=${newOperationId()}`,
              { method: "DELETE" }
            );
            await queryClient.invalidateQueries();
            router.refresh();
            showToast("Transaction undone", "success");
          } catch (err) {
            showToast(
              err instanceof Error ? err.message : "Could not undo transaction",
              "error"
            );
          }
        },
      },
    });
  };
}

export function SavingsDepositSheet({
  open,
  onClose,
  fundingWallets,
  savingsWallets,
  goals,
  defaultSavingsWalletId,
  defaultGoalId,
}: {
  open: boolean;
  onClose: () => void;
  fundingWallets: WalletWithBalance[];
  savingsWallets: SavingsWalletSummary[];
  goals: SavingsGoalSummary[];
  defaultSavingsWalletId?: string;
  defaultGoalId?: string;
}) {
  const queryClient = useQueryClient();
  const notifyUndo = useUndoToast();

  const [amount, setAmount] = useState("");
  const [sourceWalletId, setSourceWalletId] = useState(
    () => fundingWallets[0]?.wallet_id ?? ""
  );
  const [destWalletId, setDestWalletId] = useState(
    () => defaultSavingsWalletId || savingsWallets[0]?.wallet_id || ""
  );
  const [goalId, setGoalId] = useState(() => defaultGoalId ?? "");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("bank_transfer");
  const [occurredAtLocal, setOccurredAtLocal] = useState(() =>
    toIstDatetimeLocalValue(new Date().toISOString())
  );
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const effectiveSourceId =
    fundingWallets.find((w) => w.wallet_id === sourceWalletId)?.wallet_id ??
    fundingWallets[0]?.wallet_id ??
    "";
  const effectiveDestId =
    savingsWallets.find((w) => w.wallet_id === destWalletId)?.wallet_id ??
    savingsWallets[0]?.wallet_id ??
    "";

  const eligibleGoals = goals.filter(
    (g) => g.linked_wallet_id === effectiveDestId && g.status === "active"
  );
  const effectiveGoalId =
    eligibleGoals.find((g) => g.goal_id === goalId)?.goal_id ?? "";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const amountPaise = parseInrToPaise(amount);
      if (amountPaise <= 0) {
        throw new Error("Enter an amount greater than ₹0");
      }
      if (!effectiveSourceId || !effectiveDestId) {
        throw new Error("Both a source wallet and a savings wallet are required");
      }

      const res = await apiFetch<{ transaction: TransactionRecord }>(
        "/api/savings/deposit",
        {
          method: "POST",
          body: JSON.stringify({
            operation_id: newOperationId(),
            amount_paise: amountPaise,
            source_wallet_id: effectiveSourceId,
            destination_wallet_id: effectiveDestId,
            goal_id: effectiveGoalId,
            payment_method: paymentMethod,
            note: note.trim(),
            occurred_at: istDatetimeLocalToUtcIso(occurredAtLocal),
          }),
        }
      );

      setAmount("");
      setNote("");
      onClose();
      notifyUndo("Savings deposit recorded", res.transaction.transaction_id);
      await queryClient.invalidateQueries();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not record savings deposit");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Add savings"
      subtitle="Transfers money from a regular wallet into savings without counting as an expense."
      footer={
        <Button
          type="submit"
          form="savings-deposit-form"
          disabled={
            submitting || fundingWallets.length === 0 || savingsWallets.length === 0
          }
          className="w-full"
        >
          {submitting ? "Recording..." : "Save deposit"}
        </Button>
      }
    >
      <form id="savings-deposit-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <p
            role="alert"
            className="rounded-xl bg-[#B84545]/10 px-3 py-2 text-xs text-[#962F2F]"
          >
            {error}
          </p>
        )}

        {(fundingWallets.length === 0 || savingsWallets.length === 0) && (
          <p className="rounded-xl bg-[#DF9B52]/10 px-3 py-2 text-xs text-[#9C5B16]">
            {savingsWallets.length === 0
              ? "Create or link a savings wallet first before recording deposits."
              : "Add a regular cash or bank wallet first to fund savings deposits."}
          </p>
        )}

        <div>
          <FieldLabel>Amount (₹)</FieldLabel>
          <Input
            autoFocus
            inputMode="decimal"
            placeholder="0.00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="text-2xl font-semibold tabular-nums"
            required
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <FieldLabel>From wallet</FieldLabel>
            <Select
              value={effectiveSourceId}
              onChange={(e) => setSourceWalletId(e.target.value)}
              required
            >
              {fundingWallets.map((w) => (
                <option key={w.wallet_id} value={w.wallet_id}>
                  {w.name} ({formatPaiseToInr(w.current_balance_paise)})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <FieldLabel>To savings wallet</FieldLabel>
            <Select
              value={effectiveDestId}
              onChange={(e) => {
                setDestWalletId(e.target.value);
                setGoalId("");
              }}
              required
            >
              {savingsWallets.map((w) => (
                <option key={w.wallet_id} value={w.wallet_id}>
                  {w.name} ({formatPaiseToInr(w.current_balance_paise)})
                </option>
              ))}
            </Select>
          </div>
        </div>

        {eligibleGoals.length > 0 && (
          <div>
            <FieldLabel>Allocate to goal (optional)</FieldLabel>
            <Select
              aria-label="Allocate to goal (optional)"
              value={effectiveGoalId}
              onChange={(e) => setGoalId(e.target.value)}
            >
              <option value="">Keep unallocated in wallet</option>
              {eligibleGoals.map((g) => (
                <option key={g.goal_id} value={g.goal_id}>
                  {g.name} ({formatPaiseToInr(g.allocated_paise)} /{" "}
                  {formatPaiseToInr(g.target_amount_paise)})
                </option>
              ))}
            </Select>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <FieldLabel>Date &amp; time (IST)</FieldLabel>
            <Input
              type="datetime-local"
              value={occurredAtLocal}
              onChange={(e) => setOccurredAtLocal(e.target.value)}
              required
            />
          </div>
          <div>
            <FieldLabel>Method</FieldLabel>
            <Select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
            >
              <option value="bank_transfer">Bank transfer</option>
              <option value="gpay">Google Pay</option>
              <option value="upi">UPI</option>
              <option value="cash">Cash</option>
            </Select>
          </div>
        </div>

        <div>
          <FieldLabel>Note (optional)</FieldLabel>
          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. Monthly savings set aside"
          />
        </div>
      </form>
    </BottomSheet>
  );
}

export function SavingsWithdrawSheet({
  open,
  onClose,
  fundingWallets,
  savingsWallets,
  goals,
}: {
  open: boolean;
  onClose: () => void;
  fundingWallets: WalletWithBalance[];
  savingsWallets: SavingsWalletSummary[];
  goals: SavingsGoalSummary[];
}) {
  const queryClient = useQueryClient();
  const notifyUndo = useUndoToast();

  const [amount, setAmount] = useState("");
  const [sourceWalletId, setSourceWalletId] = useState(
    () => savingsWallets[0]?.wallet_id ?? ""
  );
  const [destWalletId, setDestWalletId] = useState(
    () => fundingWallets[0]?.wallet_id ?? ""
  );
  const [goalId, setGoalId] = useState("");
  const [occurredAtLocal, setOccurredAtLocal] = useState(() =>
    toIstDatetimeLocalValue(new Date().toISOString())
  );
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const effectiveSourceId =
    savingsWallets.find((w) => w.wallet_id === sourceWalletId)?.wallet_id ??
    savingsWallets[0]?.wallet_id ??
    "";
  const effectiveDestId =
    fundingWallets.find((w) => w.wallet_id === destWalletId)?.wallet_id ??
    fundingWallets[0]?.wallet_id ??
    "";

  const linkedGoals = goals.filter(
    (g) => g.linked_wallet_id === effectiveSourceId && g.allocated_paise > 0
  );
  const effectiveGoalId =
    linkedGoals.find((g) => g.goal_id === goalId)?.goal_id ?? "";

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const amountPaise = parseInrToPaise(amount);
      if (amountPaise <= 0) {
        throw new Error("Enter an amount greater than ₹0");
      }
      if (!effectiveSourceId || !effectiveDestId) {
        throw new Error("Select both a savings wallet and destination wallet");
      }

      const res = await apiFetch<{ transaction: TransactionRecord }>(
        "/api/savings/withdraw",
        {
          method: "POST",
          body: JSON.stringify({
            operation_id: newOperationId(),
            amount_paise: amountPaise,
            source_wallet_id: effectiveSourceId,
            destination_wallet_id: effectiveDestId,
            goal_id: effectiveGoalId,
            payment_method: "bank_transfer",
            note: note.trim(),
            occurred_at: istDatetimeLocalToUtcIso(occurredAtLocal),
          }),
        }
      );

      setAmount("");
      setNote("");
      setGoalId("");
      onClose();
      notifyUndo("Savings withdrawal recorded", res.transaction.transaction_id);
      await queryClient.invalidateQueries();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not record savings withdrawal"
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Withdraw from savings"
      subtitle="Moves money back to a regular wallet without counting as income."
      footer={
        <Button
          type="submit"
          form="savings-withdraw-form"
          disabled={
            submitting || fundingWallets.length === 0 || savingsWallets.length === 0
          }
          className="w-full"
        >
          {submitting ? "Recording..." : "Withdraw savings"}
        </Button>
      }
    >
      <form id="savings-withdraw-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <p
            role="alert"
            className="rounded-xl bg-[#B84545]/10 px-3 py-2 text-xs text-[#962F2F]"
          >
            {error}
          </p>
        )}

        <div>
          <FieldLabel>Amount (₹)</FieldLabel>
          <Input
            autoFocus
            inputMode="decimal"
            placeholder="0.00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="text-2xl font-semibold tabular-nums"
            required
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <FieldLabel>From savings wallet</FieldLabel>
            <Select
              value={effectiveSourceId}
              onChange={(e) => {
                setSourceWalletId(e.target.value);
                setGoalId("");
              }}
              required
            >
              {savingsWallets.map((w) => (
                <option key={w.wallet_id} value={w.wallet_id}>
                  {w.name} ({formatPaiseToInr(w.current_balance_paise)})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <FieldLabel>To regular wallet</FieldLabel>
            <Select
              value={effectiveDestId}
              onChange={(e) => setDestWalletId(e.target.value)}
              required
            >
              {fundingWallets.map((w) => (
                <option key={w.wallet_id} value={w.wallet_id}>
                  {w.name} ({formatPaiseToInr(w.current_balance_paise)})
                </option>
              ))}
            </Select>
          </div>
        </div>

        {linkedGoals.length > 0 && (
          <div>
            <FieldLabel>Draw from goal (optional)</FieldLabel>
            <Select
              aria-label="Draw from goal (optional)"
              value={effectiveGoalId}
              onChange={(e) => setGoalId(e.target.value)}
            >
              <option value="">Draw from unallocated wallet balance first</option>
              {linkedGoals.map((g) => (
                <option key={g.goal_id} value={g.goal_id}>
                  {g.name} ({formatPaiseToInr(g.allocated_paise)} allocated)
                </option>
              ))}
            </Select>
          </div>
        )}

        <div>
          <FieldLabel>Date &amp; time (IST)</FieldLabel>
          <Input
            type="datetime-local"
            value={occurredAtLocal}
            onChange={(e) => setOccurredAtLocal(e.target.value)}
            required
          />
        </div>

        <div>
          <FieldLabel>Note (optional)</FieldLabel>
          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Reason for withdrawal"
          />
        </div>
      </form>
    </BottomSheet>
  );
}

export function SavingsTargetSheet({
  open,
  onClose,
  month,
  overview,
}: {
  open: boolean;
  onClose: () => void;
  month: string;
  overview: SavingsOverview;
}) {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [scope, setScope] = useState<"month" | "default">("month");
  const [targetAmount, setTargetAmount] = useState(() =>
    overview.target.target_paise > 0
      ? String(overview.target.target_paise / 100)
      : ""
  );
  const [excludeFromSafeToSpend, setExcludeFromSafeToSpend] = useState(
    overview.exclude_savings_from_safe_to_spend
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setError(null);
    setSaving(true);
    try {
      const targetPaise = targetAmount.trim() ? parseInrToPaise(targetAmount) : 0;
      await apiFetch("/api/savings/target", {
        method: "POST",
        body: JSON.stringify({
          operation_id: newOperationId(),
          month: scope === "default" ? "default" : month,
          target_paise: targetPaise,
          exclude_savings_from_safe_to_spend: excludeFromSafeToSpend,
        }),
      });
      showToast("Savings preferences saved", "success");
      await queryClient.invalidateQueries();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save target");
    } finally {
      setSaving(false);
    }
  }

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Monthly savings target"
      subtitle="Targets track progress without creating automatic deposits."
      footer={
        <Button
          type="submit"
          form="savings-target-form"
          disabled={saving}
          className="w-full"
        >
          {saving ? "Saving..." : "Save target"}
        </Button>
      }
    >
      <form id="savings-target-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <p
            role="alert"
            className="rounded-xl bg-[#B84545]/10 px-3 py-2 text-xs text-[#962F2F]"
          >
            {error}
          </p>
        )}

        <div>
          <FieldLabel>Apply target to</FieldLabel>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setScope("month")}
              className={`min-h-[44px] rounded-2xl border px-3 text-xs font-medium ${
                scope === "month"
                  ? "border-[#202123] bg-[#202123] text-white"
                  : "border-[#DDDDDD] bg-white text-[#171717]"
              }`}
            >
              {formatIstMonthLabel(month)}
            </button>
            <button
              type="button"
              onClick={() => setScope("default")}
              className={`min-h-[44px] rounded-2xl border px-3 text-xs font-medium ${
                scope === "default"
                  ? "border-[#202123] bg-[#202123] text-white"
                  : "border-[#DDDDDD] bg-white text-[#171717]"
              }`}
            >
              Default for future months
            </button>
          </div>
        </div>

        <div>
          <FieldLabel>Target amount (₹)</FieldLabel>
          <Input
            inputMode="decimal"
            placeholder="e.g. 2000"
            value={targetAmount}
            onChange={(e) => setTargetAmount(e.target.value)}
            className="text-lg font-semibold tabular-nums"
          />
          {overview.target.default_target_paise > 0 && scope === "month" && (
            <p className="mt-1 text-[11px] text-[#737373]">
              Current default target:{" "}
              {formatPaiseToInr(overview.target.default_target_paise)}
            </p>
          )}
        </div>

        <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 rounded-2xl border border-[#DDDDDD] px-3.5 py-2.5 text-xs">
          <div>
            <p className="font-medium text-[#171717]">
              Exclude savings from daily safe-to-spend
            </p>
            <p className="text-[11px] text-[#737373]">
              Keeps reserved savings separate from everyday spending estimates.
            </p>
          </div>
          <input
            type="checkbox"
            checked={excludeFromSafeToSpend}
            onChange={(e) => setExcludeFromSafeToSpend(e.target.checked)}
            className="h-5 w-5 accent-[#202123]"
          />
        </label>
      </form>
    </BottomSheet>
  );
}

export function SavingsGoalSheet({
  open,
  onClose,
  savingsWallets,
}: {
  open: boolean;
  onClose: () => void;
  savingsWallets: SavingsWalletSummary[];
}) {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [name, setName] = useState("");
  const [targetAmount, setTargetAmount] = useState("");
  const [targetDate, setTargetDate] = useState("");
  const [linkedWalletId, setLinkedWalletId] = useState(
    () => savingsWallets[0]?.wallet_id ?? ""
  );
  const [icon, setIcon] = useState("Target");
  const [initialAllocation, setInitialAllocation] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedWallet =
    savingsWallets.find((w) => w.wallet_id === linkedWalletId) ?? savingsWallets[0];

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting || !selectedWallet) return;
    setError(null);
    setSubmitting(true);
    try {
      const targetPaise = parseInrToPaise(targetAmount);
      if (targetPaise <= 0) {
        throw new Error("Target amount must be greater than ₹0");
      }
      const initialPaise = initialAllocation.trim()
        ? parseInrToPaise(initialAllocation)
        : 0;

      await apiFetch("/api/savings/goals", {
        method: "POST",
        body: JSON.stringify({
          operation_id: newOperationId(),
          name: name.trim(),
          target_amount_paise: targetPaise,
          target_date: targetDate,
          linked_wallet_id: selectedWallet.wallet_id,
          icon,
          description: description.trim(),
          initial_allocation_paise: initialPaise,
        }),
      });

      setName("");
      setTargetAmount("");
      setTargetDate("");
      setInitialAllocation("");
      setDescription("");
      showToast("Savings goal created", "success");
      await queryClient.invalidateQueries();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create savings goal");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="New savings goal"
      subtitle="Explicit allocations ensure the same rupee is never counted toward two goals."
      footer={
        <Button
          type="submit"
          form="savings-goal-form"
          disabled={submitting || !selectedWallet}
          className="w-full"
        >
          {submitting ? "Creating..." : "Create goal"}
        </Button>
      }
    >
      <form id="savings-goal-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <p
            role="alert"
            className="rounded-xl bg-[#B84545]/10 px-3 py-2 text-xs text-[#962F2F]"
          >
            {error}
          </p>
        )}

        <div>
          <FieldLabel>Goal name</FieldLabel>
          <div className="mb-2 flex flex-wrap gap-1.5">
            {GOAL_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setName(preset)}
                className={`rounded-full px-3 py-1 text-[11px] font-medium ${
                  name === preset
                    ? "bg-[#202123] text-white"
                    : "border border-[#DDDDDD] bg-white text-[#171717]"
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Emergency fund"
            required
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <FieldLabel>Target amount (₹)</FieldLabel>
            <Input
              inputMode="decimal"
              value={targetAmount}
              onChange={(e) => setTargetAmount(e.target.value)}
              placeholder="15000"
              required
            />
          </div>
          <div>
            <FieldLabel>Target date (optional)</FieldLabel>
            <Input
              type="date"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <FieldLabel>Linked savings wallet</FieldLabel>
            <Select
              value={selectedWallet?.wallet_id ?? ""}
              onChange={(e) => setLinkedWalletId(e.target.value)}
              required
            >
              {savingsWallets.map((w) => (
                <option key={w.wallet_id} value={w.wallet_id}>
                  {w.name} ({formatPaiseToInr(w.unallocated_paise)} free)
                </option>
              ))}
            </Select>
          </div>
          <div>
            <FieldLabel>Icon</FieldLabel>
            <Select value={icon} onChange={(e) => setIcon(e.target.value)}>
              <option value="Target">Target</option>
              <option value="ShieldCheck">Emergency shield</option>
              <option value="Laptop">Laptop</option>
              <option value="Cpu">Electronics</option>
              <option value="Plane">Travel</option>
              <option value="PiggyBank">Savings jar</option>
            </Select>
          </div>
        </div>

        <div>
          <FieldLabel>Initial allocation from unallocated funds (₹, optional)</FieldLabel>
          <Input
            inputMode="decimal"
            value={initialAllocation}
            onChange={(e) => setInitialAllocation(e.target.value)}
            placeholder="0"
          />
          {selectedWallet && (
            <p className="mt-1 text-[11px] text-[#737373] tabular-nums">
              Available unallocated in {selectedWallet.name}:{" "}
              {formatPaiseToInr(selectedWallet.unallocated_paise)}
            </p>
          )}
        </div>

        <div>
          <FieldLabel>Description (optional)</FieldLabel>
          <Input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional details"
          />
        </div>
      </form>
    </BottomSheet>
  );
}

export function ManageGoalSheet({
  goal,
  wallet,
  onClose,
}: {
  goal: SavingsGoalSummary | null;
  wallet?: SavingsWalletSummary;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [mode, setMode] = useState<"allocate" | "release">("allocate");
  const [amount, setAmount] = useState("");
  const [status, setStatus] = useState<"active" | "completed" | "archived">(
    goal?.status ?? "active"
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!goal) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!goal || saving) return;
    setError(null);
    setSaving(true);
    try {
      const amountPaise = amount.trim() ? parseInrToPaise(amount) : 0;
      const delta = mode === "release" ? -amountPaise : amountPaise;
      await apiFetch(`/api/savings/goals/${goal.goal_id}`, {
        method: "PATCH",
        body: JSON.stringify({
          operation_id: newOperationId(),
          allocation_delta_paise: delta !== 0 ? delta : undefined,
          status: status !== goal.status ? status : undefined,
        }),
      });
      setAmount("");
      showToast("Goal updated", "success");
      await queryClient.invalidateQueries();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update goal");
    } finally {
      setSaving(false);
    }
  }

  return (
    <BottomSheet
      open={Boolean(goal)}
      onClose={onClose}
      title={goal.name}
      subtitle={`Allocated ${formatPaiseToInr(goal.allocated_paise)} of ${formatPaiseToInr(
        goal.target_amount_paise
      )}`}
      footer={
        <Button
          type="submit"
          form="manage-goal-form"
          disabled={saving}
          className="w-full"
        >
          {saving ? "Updating..." : "Update goal"}
        </Button>
      }
    >
      <form id="manage-goal-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <p
            role="alert"
            className="rounded-xl bg-[#B84545]/10 px-3 py-2 text-xs text-[#962F2F]"
          >
            {error}
          </p>
        )}

        <div>
          <FieldLabel>Adjust allocation</FieldLabel>
          <div className="mb-2 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMode("allocate")}
              className={`min-h-[42px] rounded-2xl border px-3 text-xs font-medium ${
                mode === "allocate"
                  ? "border-[#202123] bg-[#202123] text-white"
                  : "border-[#DDDDDD] bg-white text-[#171717]"
              }`}
            >
              Allocate funds
            </button>
            <button
              type="button"
              onClick={() => setMode("release")}
              className={`min-h-[42px] rounded-2xl border px-3 text-xs font-medium ${
                mode === "release"
                  ? "border-[#202123] bg-[#202123] text-white"
                  : "border-[#DDDDDD] bg-white text-[#171717]"
              }`}
            >
              Release funds
            </button>
          </div>
          <Input
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="Amount (₹, leave blank if changing status only)"
          />
          {wallet && (
            <p className="mt-1 text-[11px] text-[#737373] tabular-nums">
              {mode === "allocate"
                ? `Unallocated in ${wallet.name}: ${formatPaiseToInr(wallet.unallocated_paise)}`
                : `Currently allocated to this goal: ${formatPaiseToInr(goal.allocated_paise)}`}
            </p>
          )}
        </div>

        <div>
          <FieldLabel>Goal status</FieldLabel>
          <Select
            value={status}
            onChange={(e) =>
              setStatus(e.target.value as "active" | "completed" | "archived")
            }
          >
            <option value="active">Active</option>
            <option value="completed">Completed</option>
            <option value="archived">Archived</option>
          </Select>
        </div>
      </form>
    </BottomSheet>
  );
}

export function CreateOrLinkSavingsWalletSheet({
  open,
  onClose,
  nonSavingsWallets,
}: {
  open: boolean;
  onClose: () => void;
  nonSavingsWallets: WalletWithBalance[];
}) {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const linkableWallets = nonSavingsWallets.filter((w) => w.type !== "cash");
  const [mode, setMode] = useState<"create" | "link">(
    linkableWallets.length > 0 ? "create" : "create"
  );
  const [name, setName] = useState("Emergency & Savings");
  const [bankName, setBankName] = useState("");
  const [openingBalance, setOpeningBalance] = useState("0");
  const [linkWalletId, setLinkWalletId] = useState(
    () => linkableWallets[0]?.wallet_id ?? ""
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      if (mode === "link" && linkWalletId) {
        await apiFetch(`/api/wallets/${linkWalletId}`, {
          method: "PATCH",
          body: JSON.stringify({
            operation_id: newOperationId(),
            type: "savings",
          }),
        });
        showToast("Wallet linked as savings wallet", "success");
      } else {
        await apiFetch("/api/wallets", {
          method: "POST",
          body: JSON.stringify({
            operation_id: newOperationId(),
            name: name.trim(),
            type: "savings",
            bank_name: bankName.trim(),
            masked_identifier: "",
            opening_balance_paise: parseInrToPaise(openingBalance || "0"),
            opening_balance_at: istDatetimeLocalToUtcIso(
              toIstDatetimeLocalValue(new Date().toISOString())
            ),
          }),
        });
        showToast("Savings wallet created", "success");
      }
      await queryClient.invalidateQueries();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not configure savings wallet"
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Setup savings wallet"
      subtitle="Create a dedicated savings wallet or designate an existing bank account."
      footer={
        <Button
          type="submit"
          form="savings-wallet-form"
          disabled={submitting}
          className="w-full"
        >
          {submitting
            ? "Saving..."
            : mode === "link"
            ? "Link existing wallet"
            : "Create savings wallet"}
        </Button>
      }
    >
      <form id="savings-wallet-form" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <p
            role="alert"
            className="rounded-xl bg-[#B84545]/10 px-3 py-2 text-xs text-[#962F2F]"
          >
            {error}
          </p>
        )}

        {linkableWallets.length > 0 && (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMode("create")}
              className={`min-h-[42px] rounded-2xl border px-3 text-xs font-medium ${
                mode === "create"
                  ? "border-[#202123] bg-[#202123] text-white"
                  : "border-[#DDDDDD] bg-white text-[#171717]"
              }`}
            >
              Create new wallet
            </button>
            <button
              type="button"
              onClick={() => setMode("link")}
              className={`min-h-[42px] rounded-2xl border px-3 text-xs font-medium ${
                mode === "link"
                  ? "border-[#202123] bg-[#202123] text-white"
                  : "border-[#DDDDDD] bg-white text-[#171717]"
              }`}
            >
              Link existing wallet
            </button>
          </div>
        )}

        {mode === "link" && linkableWallets.length > 0 ? (
          <div>
            <FieldLabel>Select existing wallet to track as savings</FieldLabel>
            <Select
              value={linkWalletId || linkableWallets[0].wallet_id}
              onChange={(e) => setLinkWalletId(e.target.value)}
            >
              {linkableWallets.map((w) => (
                <option key={w.wallet_id} value={w.wallet_id}>
                  {w.name} ({formatPaiseToInr(w.current_balance_paise)})
                </option>
              ))}
            </Select>
          </div>
        ) : (
          <>
            <div>
              <FieldLabel>Savings wallet name</FieldLabel>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
            <div>
              <FieldLabel>Bank / institution (optional)</FieldLabel>
              <Input
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                placeholder="e.g. SBI Savings"
              />
            </div>
            <div>
              <FieldLabel>Opening balance (₹)</FieldLabel>
              <Input
                inputMode="decimal"
                value={openingBalance}
                onChange={(e) => setOpeningBalance(e.target.value)}
              />
              <p className="mt-1 text-[11px] text-[#737373]">
                Opening balances establish starting funds without inflating monthly net savings.
              </p>
            </div>
          </>
        )}
      </form>
    </BottomSheet>
  );
}
