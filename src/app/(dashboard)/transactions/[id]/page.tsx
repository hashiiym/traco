"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Save, Trash2 } from "lucide-react";
import {
  Button,
  Card,
  EmptyState,
  FieldLabel,
  Input,
  Select,
  SkeletonCard,
  StatusPill,
} from "@/components/ui/primitives";
import { ConfirmDialog, useToast } from "@/components/ui/mobile-overlays";
import { TRANSACTION_TYPE_LABELS } from "@/components/transactions/tx-helpers";
import { apiFetch, newOperationId } from "@/lib/utils/api-client";
import {
  formatIstDateTime,
  istDatetimeLocalToUtcIso,
  toIstDatetimeLocalValue,
} from "@/lib/utils/dates";
import {
  formatPaiseForInput,
  formatPaiseToInr,
  parseInrToPaise,
} from "@/lib/utils/money";
import type {
  CategoryRecord,
  LedgerEntryRecord,
  PaymentMethod,
  TransactionRecord,
  WalletRecord,
} from "@/types/domain";

interface DetailResponse {
  transaction: TransactionRecord;
  ledger_entries: LedgerEntryRecord[];
  wallets: WalletRecord[];
  categories: CategoryRecord[];
}

function TransactionEditCard({
  tx,
  categories,
}: {
  tx: TransactionRecord;
  categories: CategoryRecord[];
}) {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [amount, setAmount] = useState(() => formatPaiseForInput(tx.amount_paise));
  const [merchant, setMerchant] = useState(tx.merchant);
  const [note, setNote] = useState(tx.note);
  const [categoryId, setCategoryId] = useState(tx.category_id);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(tx.payment_method);
  const [occurredAtLocal, setOccurredAtLocal] = useState(() =>
    toIstDatetimeLocalValue(tx.occurred_at)
  );
  const [saving, setSaving] = useState(false);
  const [voiding, setVoiding] = useState(false);
  const [confirmVoidOpen, setConfirmVoidOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const { showToast } = useToast();

  const isDebtTx =
    tx.type === "lend" ||
    tx.type === "borrow" ||
    tx.type === "repayment_received" ||
    tx.type === "debt_repayment";
  const isVoided = tx.status === "voided" || Boolean(tx.reversal_of);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setActionError(null);
    setSaving(true);
    try {
      const updated = await apiFetch<{ transaction: TransactionRecord }>(
        `/api/transactions/${tx.transaction_id}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            operation_id: newOperationId(),
            amount_paise: parseInrToPaise(amount),
            merchant: merchant.trim(),
            note: note.trim(),
            category_id: categoryId,
            payment_method: paymentMethod,
            occurred_at: istDatetimeLocalToUtcIso(occurredAtLocal),
          }),
        }
      );
      showToast("Transaction corrected", "success");
      await queryClient.invalidateQueries();
      router.push(`/transactions/${updated.transaction.transaction_id}`);
      router.refresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to update transaction");
      setSaving(false);
    }
  }

  async function handleVoid() {
    if (voiding || isVoided) return;
    setActionError(null);
    setVoiding(true);
    try {
      await apiFetch(
        `/api/transactions/${tx.transaction_id}?operation_id=${newOperationId()}`,
        {
          method: "DELETE",
        }
      );
      showToast("Transaction undone", "success");
      await queryClient.invalidateQueries();
      router.push("/transactions");
      router.refresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to undo transaction");
      setVoiding(false);
      setConfirmVoidOpen(false);
    }
  }

  return (
    <>
      {actionError && (
        <div
          role="alert"
          className="rounded-2xl border border-[#B84545]/30 bg-[#B84545]/10 px-4 py-3 text-sm text-[#962F2F]"
        >
          {actionError}
        </div>
      )}

      <Card className="space-y-4">
        <div className="flex items-center justify-between border-b border-[#EDEDED] pb-4">
          <span className="text-xs text-[#737373]">Recorded amount</span>
          <span className="text-2xl font-semibold tabular-nums">
            {formatPaiseToInr(tx.amount_paise)}
          </span>
        </div>

        {!isVoided && !isDebtTx ? (
          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <FieldLabel>Amount (₹)</FieldLabel>
                <Input
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required
                />
              </div>
              <div>
                <FieldLabel>Date &amp; time (IST)</FieldLabel>
                <Input
                  type="datetime-local"
                  value={occurredAtLocal}
                  onChange={(e) => setOccurredAtLocal(e.target.value)}
                  required
                />
              </div>
              {(tx.type === "expense" || tx.type === "income" || tx.type === "refund") && (
                <div>
                  <FieldLabel>Category</FieldLabel>
                  <Select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                  >
                    {categories
                      .filter((c) => c.type === (tx.type === "income" ? "income" : "expense"))
                      .map((c) => (
                        <option key={c.category_id} value={c.category_id}>
                          {c.name}
                        </option>
                      ))}
                  </Select>
                </div>
              )}
              <div>
                <FieldLabel>Payment method</FieldLabel>
                <Select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                >
                  <option value="gpay">Google Pay</option>
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
                  <option value="bank_transfer">Bank transfer</option>
                  <option value="card">Card</option>
                  <option value="other">Other</option>
                </Select>
              </div>
            </div>

            <div>
              <FieldLabel>Merchant</FieldLabel>
              <Input value={merchant} onChange={(e) => setMerchant(e.target.value)} />
            </div>

            <div>
              <FieldLabel>Note</FieldLabel>
              <Input value={note} onChange={(e) => setNote(e.target.value)} />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <Button
                type="button"
                variant="danger"
                onClick={() => setConfirmVoidOpen(true)}
                disabled={voiding || saving}
              >
                <Trash2 className="h-4 w-4" />
                <span>{voiding ? "Undoing..." : "Undo transaction"}</span>
              </Button>
              <Button type="submit" disabled={saving || voiding}>
                <Save className="h-4 w-4" />
                <span>{saving ? "Saving..." : "Save correction"}</span>
              </Button>
            </div>
          </form>
        ) : (
          <div className="space-y-3 text-sm text-[#737373]">
            <p>
              {isVoided
                ? "This transaction has been undone and reversed on the ledger while remaining preserved in your audit trail."
                : "Debt transactions are locked for direct editing to preserve repayment consistency. You may undo this entry if no active repayments exist."}
            </p>
            {!isVoided && (
              <Button
                type="button"
                variant="danger"
                onClick={() => setConfirmVoidOpen(true)}
                disabled={voiding}
              >
                <Trash2 className="h-4 w-4" />
                <span>{voiding ? "Undoing..." : "Undo debt transaction"}</span>
              </Button>
            )}
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={confirmVoidOpen}
        onClose={() => setConfirmVoidOpen(false)}
        onConfirm={handleVoid}
        title="Undo this transaction?"
        description="Undoing reverses this entry's financial effect on wallet balances, budgets, debts, and savings while keeping the original record for your audit trail."
        confirmLabel="Undo transaction"
        loading={voiding}
      />
    </>
  );
}

export default function TransactionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);

  const { data, isLoading, error } = useQuery({
    queryKey: ["transaction", id],
    queryFn: () => apiFetch<DetailResponse>(`/api/transactions/${id}`),
  });

  if (isLoading) return <SkeletonCard className="h-72" />;
  if (error || !data) {
    return (
      <EmptyState
        icon={<ArrowLeft className="h-5 w-5" />}
        title="Transaction not found"
        description={error instanceof Error ? error.message : "Could not load record."}
        action={
          <Link
            href="/transactions"
            className="inline-flex min-h-[44px] items-center rounded-full bg-[#202123] px-5 text-sm font-medium text-white"
          >
            Back to Activity
          </Link>
        }
      />
    );
  }

  const tx = data.transaction;
  const isVoided = tx.status === "voided" || Boolean(tx.reversal_of);

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/transactions"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-[#DDDDDD] bg-white"
            aria-label="Back to transactions"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight">
                {TRANSACTION_TYPE_LABELS[tx.type]}
              </h1>
              <StatusPill tone={isVoided ? "error" : "income"}>
                {tx.reversal_of ? "Reversal" : tx.status === "voided" ? "Undone" : "Posted"}
              </StatusPill>
            </div>
            <p className="text-xs text-[#737373]">
              Recorded {formatIstDateTime(tx.occurred_at)} • {tx.source}
            </p>
          </div>
        </div>
      </header>

      <TransactionEditCard
        key={tx.transaction_id}
        tx={tx}
        categories={data.categories}
      />

      {/* Audit Ledger Breakdown */}
      <Card>
        <h2 className="text-sm font-semibold">Ledger entries</h2>
        <div className="mt-3 divide-y divide-[#EDEDED] text-xs">
          {data.ledger_entries.map((entry) => (
            <div key={entry.entry_id} className="flex items-center justify-between py-2.5">
              <span className="text-[#737373]">
                {entry.account_type} • <code className="text-[#171717]">{entry.account_id}</code>
              </span>
              <span className="font-medium tabular-nums">
                {formatPaiseToInr(entry.signed_amount_paise, { showSign: true })}
              </span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
