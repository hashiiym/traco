"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, Plus } from "lucide-react";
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
  ContactSummary,
  DebtWithBalance,
  PaymentMethod,
  SettlementRecord,
  TransactionRecord,
  WalletRecord,
} from "@/types/domain";

interface PersonDetailResponse {
  contact: ContactSummary;
  transactions: TransactionRecord[];
  settlements: SettlementRecord[];
  wallets: WalletRecord[];
}

export default function PersonLedgerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const { data, isLoading, error } = useQuery({
    queryKey: ["contact", id],
    queryFn: () => apiFetch<PersonDetailResponse>(`/api/contacts/${id}`),
  });

  const [settlingDebt, setSettlingDebt] = useState<DebtWithBalance | null>(null);
  const [repayAmount, setRepayAmount] = useState("");
  const [repayWalletId, setRepayWalletId] = useState("");
  const [repayMethod, setRepayMethod] = useState<PaymentMethod>("gpay");
  const [repayDateLocal, setRepayDateLocal] = useState(() =>
    toIstDatetimeLocalValue(new Date().toISOString())
  );
  const [repayNote, setRepayNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  if (isLoading) return <SkeletonCard className="h-72" />;
  if (error || !data) {
    return (
      <EmptyState
        icon={<ArrowLeft className="h-5 w-5" />}
        title="Person not found"
        description={error instanceof Error ? error.message : "Could not load ledger."}
        action={
          <Link
            href="/people"
            className="inline-flex min-h-[44px] items-center rounded-full bg-[#202123] px-5 text-sm font-medium text-white"
          >
            Back to People
          </Link>
        }
      />
    );
  }

  const { contact, wallets, settlements } = data;

  function openSettle(debt: DebtWithBalance) {
    setSettlingDebt(debt);
    setRepayAmount(formatPaiseForInput(debt.outstanding_paise));
    setRepayWalletId(wallets[0]?.wallet_id ?? "");
    setActionError(null);
  }

  async function handleSettleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!settlingDebt || submitting) return;
    setActionError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{ transaction?: { transaction_id: string } }>(
        `/api/debts/${settlingDebt.debt_id}/settle`,
        {
          method: "POST",
          body: JSON.stringify({
            operation_id: newOperationId(),
            amount_paise: parseInrToPaise(repayAmount),
            wallet_id: repayWalletId,
            payment_method: repayMethod,
            occurred_at: istDatetimeLocalToUtcIso(repayDateLocal),
            note: repayNote.trim(),
          }),
        }
      );
      setSettlingDebt(null);
      setRepayNote("");
      const txId = res.transaction?.transaction_id;
      if (txId) {
        showToast("Settlement recorded", {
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
                showToast("Settlement undone", "success");
              } catch (err) {
                showToast(
                  err instanceof Error ? err.message : "Could not undo settlement",
                  "error"
                );
              }
            },
          },
        });
      } else {
        showToast("Settlement recorded", "success");
      }
      await queryClient.invalidateQueries();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Settlement failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/people"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#DDDDDD] bg-white"
            aria-label="Back to People"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{contact.name}</h1>
            <p className="text-xs text-[#737373]">
              {contact.nickname ? `${contact.nickname} • ` : ""}Individual ledger
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <Link
            href={`/transactions/new?type=lend&contactId=${contact.contact_id}`}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[#202123] px-4 text-xs font-medium text-white"
          >
            <Plus className="h-4 w-4" />
            <span>Lend</span>
          </Link>
          <Link
            href={`/transactions/new?type=borrow&contactId=${contact.contact_id}`}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[#DDDDDD] bg-white px-4 text-xs font-medium text-[#171717]"
          >
            <Plus className="h-4 w-4" />
            <span>Borrow</span>
          </Link>
        </div>
      </header>

      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-5">
        <Card className="p-3.5 sm:p-4">
          <span className="text-[11px] text-[#737373]">Total lent</span>
          <p className="mt-1 text-base sm:text-lg font-semibold tabular-nums">
            {formatPaiseToInr(contact.total_lent_paise)}
          </p>
        </Card>
        <Card className="p-3.5 sm:p-4">
          <span className="text-[11px] text-[#737373]">Total borrowed</span>
          <p className="mt-1 text-base sm:text-lg font-semibold tabular-nums">
            {formatPaiseToInr(contact.total_borrowed_paise)}
          </p>
        </Card>
        <Card className="p-3.5 sm:p-4">
          <span className="text-[11px] text-[#737373]">Receivable</span>
          <p className="mt-1 text-base sm:text-lg font-semibold text-[#3E7E26] tabular-nums">
            {formatPaiseToInr(contact.outstanding_receivable_paise)}
          </p>
        </Card>
        <Card className="p-3.5 sm:p-4">
          <span className="text-[11px] text-[#737373]">Payable</span>
          <p className="mt-1 text-base sm:text-lg font-semibold text-[#962F2F] tabular-nums">
            {formatPaiseToInr(contact.outstanding_payable_paise)}
          </p>
        </Card>
        <Card className="col-span-2 p-3.5 sm:p-4 lg:col-span-1">
          <span className="text-[11px] text-[#737373]">Net position</span>
          <p className="mt-1 text-base sm:text-lg font-semibold tabular-nums">
            {formatPaiseToInr(contact.net_paise, { showSign: true })}
          </p>
        </Card>
      </div>

      <Card>
        <h2 className="text-base font-semibold">Debts &amp; partial repayments</h2>
        {contact.debts.length === 0 ? (
          <p className="mt-3 text-sm text-[#737373]">
            No borrowing or lending records with {contact.name} yet.
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {contact.debts.map((debt) => {
              const debtSettlements = settlements.filter(
                (s) => s.debt_id === debt.debt_id
              );
              const pctSettled =
                debt.original_amount_paise > 0
                  ? Math.round((debt.repaid_paise * 100) / debt.original_amount_paise)
                  : 0;

              return (
                <div
                  key={debt.debt_id}
                  className="rounded-2xl border border-[#DDDDDD] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold">
                          {debt.direction === "lent" ? "Money lent" : "Money borrowed"}
                        </span>
                        <StatusPill
                          tone={
                            debt.status === "settled"
                              ? "income"
                              : debt.status === "partial"
                              ? "warning"
                              : "neutral"
                          }
                        >
                          {debt.status}
                        </StatusPill>
                      </div>
                      <p className="mt-1 text-xs text-[#737373] tabular-nums">
                        Original: {formatPaiseToInr(debt.original_amount_paise)} • Repaid:{" "}
                        {formatPaiseToInr(debt.repaid_paise)} • Outstanding:{" "}
                        <strong className="text-[#171717]">
                          {formatPaiseToInr(debt.outstanding_paise)}
                        </strong>
                        {debt.due_at ? ` • Due ${debt.due_at}` : ""}
                      </p>
                    </div>

                    {debt.outstanding_paise > 0 && (
                      <Button
                        size="sm"
                        onClick={() => openSettle(debt)}
                        className="w-full sm:w-auto"
                      >
                        {debt.direction === "lent"
                          ? "Receive repayment"
                          : "Repay debt"}
                      </Button>
                    )}
                  </div>

                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EDEDED]">
                    <div
                      className="h-full rounded-full bg-[#202123]"
                      style={{ width: `${Math.min(100, pctSettled)}%` }}
                    />
                  </div>

                  {debtSettlements.length > 0 && (
                    <div className="border-t border-[#EDEDED] pt-2.5 space-y-1 text-xs text-[#737373]">
                      {debtSettlements.map((s) => (
                        <div key={s.settlement_id} className="flex justify-between">
                          <span>Repayment on {formatIstDate(s.settled_at)}</span>
                          <span className="font-medium text-[#171717] tabular-nums">
                            {formatPaiseToInr(s.amount_paise)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <BottomSheet
        open={Boolean(settlingDebt)}
        onClose={() => setSettlingDebt(null)}
        title={
          settlingDebt?.direction === "lent"
            ? "Receive repayment"
            : "Repay borrowed money"
        }
        subtitle={
          settlingDebt
            ? `Outstanding: ${formatPaiseToInr(settlingDebt.outstanding_paise)}`
            : undefined
        }
      >
        {settlingDebt && (
          <form onSubmit={handleSettleSubmit} className="space-y-3.5">
            {actionError && (
              <div className="rounded-2xl bg-[#B84545]/10 px-4 py-2.5 text-xs text-[#962F2F]">
                {actionError}
              </div>
            )}

            <div>
              <FieldLabel>Amount (₹)</FieldLabel>
              <Input
                inputMode="decimal"
                autoFocus
                value={repayAmount}
                onChange={(e) => setRepayAmount(e.target.value)}
                required
              />
            </div>

            <div>
              <FieldLabel>
                {settlingDebt.direction === "lent"
                  ? "Receiving wallet"
                  : "Source wallet"}
              </FieldLabel>
              <Select
                value={repayWalletId}
                onChange={(e) => setRepayWalletId(e.target.value)}
                required
              >
                {wallets.map((w) => (
                  <option key={w.wallet_id} value={w.wallet_id}>
                    {w.name}
                  </option>
                ))}
              </Select>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <FieldLabel>Payment method</FieldLabel>
                <Select
                  value={repayMethod}
                  onChange={(e) => setRepayMethod(e.target.value as PaymentMethod)}
                >
                  <option value="gpay">Google Pay</option>
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
                  <option value="bank_transfer">Bank transfer</option>
                </Select>
              </div>
              <div>
                <FieldLabel>Date &amp; time (IST)</FieldLabel>
                <Input
                  type="datetime-local"
                  value={repayDateLocal}
                  onChange={(e) => setRepayDateLocal(e.target.value)}
                  required
                />
              </div>
            </div>

            <div>
              <FieldLabel>Note (optional)</FieldLabel>
              <Input value={repayNote} onChange={(e) => setRepayNote(e.target.value)} />
            </div>

            <div className="flex gap-2 pt-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setSettlingDebt(null)}
                className="flex-1"
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting} className="flex-1">
                <CheckCircle2 className="h-4 w-4" />
                <span>{submitting ? "Saving..." : "Confirm settlement"}</span>
              </Button>
            </div>
          </form>
        )}
      </BottomSheet>
    </div>
  );
}
