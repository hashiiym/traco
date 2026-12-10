"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeftRight, Plus, Wallet as WalletIcon } from "lucide-react";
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
import { apiFetch, newOperationId } from "@/lib/utils/api-client";
import { istDatetimeLocalToUtcIso, toIstDatetimeLocalValue } from "@/lib/utils/dates";
import { formatPaiseToInr, parseInrToPaise } from "@/lib/utils/money";
import type { WalletType, WalletWithBalance } from "@/types/domain";

export default function WalletsPage() {
  const queryClient = useQueryClient();
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState("");
  const [type, setType] = useState<WalletType>("bank");
  const [bankName, setBankName] = useState("");
  const [maskedId, setMaskedId] = useState("");
  const [openingBalance, setOpeningBalance] = useState("0");
  const [openingDateLocal, setOpeningDateLocal] = useState(() =>
    toIstDatetimeLocalValue(new Date().toISOString())
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["wallets"],
    queryFn: () => apiFetch<{ wallets: WalletWithBalance[] }>("/api/wallets"),
  });

  const wallets = data?.wallets ?? [];
  const totalBalance = wallets.reduce((s, w) => s + w.current_balance_paise, 0);

  async function handleCreateWallet(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch("/api/wallets", {
        method: "POST",
        body: JSON.stringify({
          operation_id: newOperationId(),
          name: name.trim(),
          type,
          bank_name: bankName.trim(),
          masked_identifier: maskedId.trim(),
          opening_balance_paise: parseInrToPaise(openingBalance || "0"),
          opening_balance_at: istDatetimeLocalToUtcIso(openingDateLocal),
        }),
      });
      setName("");
      setBankName("");
      setMaskedId("");
      setOpeningBalance("0");
      setShowAdd(false);
      await queryClient.invalidateQueries();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create wallet");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Wallets</h1>
          <p className="text-xs text-[#737373]">
            Recorded balances across cash and bank accounts (not live bank feeds).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/transactions/new?type=transfer"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#DDDDDD] bg-white px-4 text-xs font-medium text-[#171717] hover:bg-[#F7F7F7]"
          >
            <ArrowLeftRight className="h-4 w-4" />
            <span>Transfer money</span>
          </Link>
          <Button onClick={() => setShowAdd((p) => !p)}>
            <Plus className="h-4 w-4" />
            <span>New wallet</span>
          </Button>
        </div>
      </header>

      <Card className="bg-[#202123] text-white">
        <span className="text-xs text-white/70">Total available across wallets</span>
        <p className="mt-1.5 text-3xl font-semibold tabular-nums">
          {formatPaiseToInr(totalBalance)}
        </p>
      </Card>

      {showAdd && (
        <Card>
          <form onSubmit={handleCreateWallet} className="space-y-4">
            <h2 className="text-base font-semibold">Add wallet</h2>
            {error && <p className="text-xs text-[#962F2F]">{error}</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <FieldLabel>Wallet name</FieldLabel>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. SBI Savings"
                  required
                />
              </div>
              <div>
                <FieldLabel>Wallet type</FieldLabel>
                <Select
                  value={type}
                  onChange={(e) => setType(e.target.value as WalletType)}
                >
                  <option value="bank">Bank account</option>
                  <option value="cash">Cash in hand</option>
                  <option value="savings">Savings account</option>
                  <option value="upi_lite">UPI Lite wallet</option>
                  <option value="custom">Custom wallet</option>
                </Select>
              </div>
              <div>
                <FieldLabel>Bank name (optional)</FieldLabel>
                <Input
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  placeholder="SBI, HDFC..."
                />
              </div>
              <div>
                <FieldLabel>Masked identifier (optional)</FieldLabel>
                <Input
                  value={maskedId}
                  onChange={(e) => setMaskedId(e.target.value)}
                  placeholder="e.g. XXXX1234"
                />
              </div>
              <div>
                <FieldLabel>Opening balance (₹)</FieldLabel>
                <Input
                  inputMode="decimal"
                  value={openingBalance}
                  onChange={(e) => setOpeningBalance(e.target.value)}
                  required
                />
              </div>
              <div>
                <FieldLabel>Opening balance date (IST)</FieldLabel>
                <Input
                  type="datetime-local"
                  value={openingDateLocal}
                  onChange={(e) => setOpeningDateLocal(e.target.value)}
                  required
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setShowAdd(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Creating..." : "Create wallet"}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {isLoading ? (
        <SkeletonCard className="h-48" />
      ) : wallets.length === 0 ? (
        <EmptyState
          icon={<WalletIcon className="h-6 w-6" />}
          title="No wallets yet"
          description="Create your cash and bank wallets to track balances accurately."
          action={<Button onClick={() => setShowAdd(true)}>Add wallet</Button>}
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {wallets.map((w) => (
            <Link key={w.wallet_id} href={`/wallets/${w.wallet_id}`}>
              <Card className="space-y-3 transition-colors hover:border-[#202123]">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold">{w.name}</h2>
                    <p className="text-xs text-[#737373]">
                      {w.type.replace("_", " ")}
                      {w.bank_name ? ` • ${w.bank_name}` : ""}
                      {w.masked_identifier ? ` • ${w.masked_identifier}` : ""}
                    </p>
                  </div>
                  <StatusPill tone={w.reconciliation_warning ? "warning" : "neutral"}>
                    {w.reconciliation_warning ? "Needs check" : "Active"}
                  </StatusPill>
                </div>

                <p className="text-2xl font-semibold tabular-nums">
                  {formatPaiseToInr(w.current_balance_paise)}
                </p>

                {w.reconciliation_warning && (
                  <p className="flex items-center gap-1.5 text-xs text-[#9C5B16]">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    <span>Negative recorded balance — reconcile or import missing entries.</span>
                  </p>
                )}
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
