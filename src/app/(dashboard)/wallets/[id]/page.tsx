"use client";

import { use, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CheckCircle2, RefreshCw } from "lucide-react";
import {
  Button,
  Card,
  EmptyState,
  FieldLabel,
  Input,
  SkeletonCard,
  StatusPill,
} from "@/components/ui/primitives";
import { apiFetch, newOperationId } from "@/lib/utils/api-client";
import { formatIstDateTime } from "@/lib/utils/dates";
import { formatPaiseForInput, formatPaiseToInr, parseInrToPaise } from "@/lib/utils/money";
import type { TransactionRecord, WalletWithBalance } from "@/types/domain";

export default function WalletDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const queryClient = useQueryClient();

  const { data: walletsData, isLoading } = useQuery({
    queryKey: ["wallets"],
    queryFn: () => apiFetch<{ wallets: WalletWithBalance[] }>("/api/wallets"),
  });

  const { data: txData } = useQuery({
    queryKey: ["transactions", "wallet", id],
    queryFn: () =>
      apiFetch<{ transactions: TransactionRecord[] }>(`/api/transactions?walletId=${id}`),
  });

  const wallet = walletsData?.wallets.find((w) => w.wallet_id === id);

  const [observedBalance, setObservedBalance] = useState("");
  const [reconNote, setReconNote] = useState("Matched against bank app balance");
  const [reconciling, setReconciling] = useState(false);
  const [reconSuccess, setReconSuccess] = useState<string | null>(null);
  const [reconError, setReconError] = useState<string | null>(null);

  if (isLoading) return <SkeletonCard className="h-72" />;
  if (!wallet) {
    return (
      <EmptyState
        icon={<ArrowLeft className="h-5 w-5" />}
        title="Wallet not found"
        description="This wallet may have been archived or does not exist."
        action={
          <Link
            href="/wallets"
            className="inline-flex min-h-[44px] items-center rounded-full bg-[#202123] px-5 text-sm font-medium text-white"
          >
            Back to Wallets
          </Link>
        }
      />
    );
  }

  let previewDiff: number | null = null;
  if (observedBalance.trim()) {
    try {
      previewDiff = parseInrToPaise(observedBalance) - wallet.current_balance_paise;
    } catch {
      previewDiff = null;
    }
  }

  async function handleReconcile(e: React.FormEvent) {
    e.preventDefault();
    if (!wallet) return;
    setReconError(null);
    setReconSuccess(null);
    setReconciling(true);
    try {
      const obsPaise = parseInrToPaise(observedBalance);
      const res = await apiFetch<{ difference_paise: number }>(
        `/api/wallets/${wallet.wallet_id}/reconcile`,
        {
          method: "POST",
          body: JSON.stringify({
            operation_id: newOperationId(),
            observed_balance_paise: obsPaise,
            note: reconNote.trim() || "Balance reconciliation",
          }),
        }
      );
      setReconSuccess(
        res.difference_paise === 0
          ? "Balance confirmed with zero difference."
          : `Reconciliation saved with adjustment of ${formatPaiseToInr(res.difference_paise, {
              showSign: true,
            })}.`
      );
      setObservedBalance("");
      await queryClient.invalidateQueries();
    } catch (err) {
      setReconError(err instanceof Error ? err.message : "Reconciliation failed");
    } finally {
      setReconciling(false);
    }
  }

  return (
    <div className="space-y-5">
      <header className="flex items-center gap-3">
        <Link
          href="/wallets"
          className="flex h-10 w-10 items-center justify-center rounded-full border border-[#DDDDDD] bg-white"
          aria-label="Back to wallets"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{wallet.name}</h1>
          <p className="text-xs text-[#737373]">
            Opening balance {formatPaiseToInr(wallet.opening_balance_paise)} on{" "}
            {formatIstDateTime(wallet.opening_balance_at)}
          </p>
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-12">
        <Card className="bg-[#202123] text-white lg:col-span-5">
          <span className="text-xs text-white/70">Recorded wallet balance</span>
          <p className="mt-2 text-3xl font-semibold tabular-nums">
            {formatPaiseToInr(wallet.current_balance_paise)}
          </p>
          <p className="mt-4 text-xs text-white/65">
            {wallet.last_reconciled_at
              ? `Last reconciled: ${formatIstDateTime(wallet.last_reconciled_at)}`
              : "Not reconciled yet"}
          </p>
        </Card>

        <Card className="lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Reconcile balance</h2>
            <RefreshCw className="h-4 w-4 text-[#737373]" />
          </div>
          <p className="mt-1 text-xs text-[#737373]">
            Compare Traco&apos;s recorded balance against your actual bank app or cash count.
            Adjustments never inflate ordinary income or expense reports.
          </p>

          {reconError && (
            <div className="mt-3 rounded-2xl bg-[#B84545]/10 px-4 py-2.5 text-xs text-[#962F2F]">
              {reconError}
            </div>
          )}
          {reconSuccess && (
            <div className="mt-3 rounded-2xl bg-[#67B54B]/15 px-4 py-2.5 text-xs text-[#3E7E26]">
              {reconSuccess}
            </div>
          )}

          <form onSubmit={handleReconcile} className="mt-4 space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <FieldLabel>Actual observed balance (₹)</FieldLabel>
                <Input
                  inputMode="decimal"
                  placeholder={formatPaiseForInput(wallet.current_balance_paise)}
                  value={observedBalance}
                  onChange={(e) => setObservedBalance(e.target.value)}
                  required
                />
              </div>
              <div>
                <FieldLabel>Reconciliation note</FieldLabel>
                <Input
                  value={reconNote}
                  onChange={(e) => setReconNote(e.target.value)}
                />
              </div>
            </div>

            {previewDiff !== null && (
              <div className="flex items-center justify-between rounded-2xl bg-[#F7F7F7] px-4 py-2.5 text-xs">
                <span className="text-[#737373]">Difference to adjust</span>
                <span className="font-semibold tabular-nums">
                  {formatPaiseToInr(previewDiff, { showSign: true })}
                </span>
              </div>
            )}

            <div className="flex justify-end">
              <Button type="submit" disabled={reconciling}>
                <CheckCircle2 className="h-4 w-4" />
                <span>{reconciling ? "Reconciling..." : "Confirm reconciliation"}</span>
              </Button>
            </div>
          </form>
        </Card>
      </div>

      <Card>
        <h2 className="text-base font-semibold">Wallet transactions</h2>
        <div className="mt-3 divide-y divide-[#EDEDED]">
          {(txData?.transactions ?? []).length === 0 ? (
            <p className="py-4 text-sm text-[#737373]">No transactions for this wallet yet.</p>
          ) : (
            (txData?.transactions ?? []).map((tx) => (
              <Link
                key={tx.transaction_id}
                href={`/transactions/${tx.transaction_id}`}
                className="flex items-center justify-between py-3 text-sm hover:bg-[#FAFAFA]"
              >
                <div>
                  <span className="font-medium">
                    {tx.merchant || tx.type.replace("_", " ")}
                  </span>
                  <span className="ml-2">
                    <StatusPill>{tx.type}</StatusPill>
                  </span>
                  <p className="mt-0.5 text-xs text-[#737373]">
                    {formatIstDateTime(tx.occurred_at)}
                  </p>
                </div>
                <span className="font-semibold tabular-nums">
                  {formatPaiseToInr(tx.amount_paise)}
                </span>
              </Link>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}
