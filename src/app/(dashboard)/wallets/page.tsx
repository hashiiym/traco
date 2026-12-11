"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeftRight,
  Banknote,
  ChevronRight,
  Landmark,
  PiggyBank,
  Plus,
  RefreshCw,
  Smartphone,
  Wallet as WalletIcon,
} from "lucide-react";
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
import { formatPaiseToInr, parseInrToPaise } from "@/lib/utils/money";
import type { WalletType, WalletWithBalance } from "@/types/domain";

function getWalletIcon(type: WalletType) {
  switch (type) {
    case "cash":
      return Banknote;
    case "bank":
      return Landmark;
    case "savings":
      return PiggyBank;
    case "upi_lite":
      return Smartphone;
    default:
      return WalletIcon;
  }
}

export default function WalletsPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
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
      showToast("Wallet created", "success");
      await queryClient.invalidateQueries();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create wallet");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Wallets</h1>
          <p className="text-xs text-[#737373]">
            Google Pay routes payments through your linked bank wallet.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/transactions/new?type=transfer"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[#DDDDDD] bg-white px-4 text-xs font-medium text-[#171717] hover:bg-[#F7F7F7]"
          >
            <ArrowLeftRight className="h-4 w-4" />
            <span>Transfer</span>
          </Link>
          <Button onClick={() => setShowAdd(true)}>
            <Plus className="h-4 w-4" />
            <span>New wallet</span>
          </Button>
        </div>
      </header>

      <Card className="rounded-[26px] bg-[#202123] text-white">
        <span className="text-xs text-white/70">Total available across wallets</span>
        <p className="mt-1.5 text-3xl font-semibold tabular-nums">
          {formatPaiseToInr(totalBalance)}
        </p>
        {(() => {
          const reservedSavings = wallets
            .filter((w) => w.type === "savings")
            .reduce((sum, w) => sum + w.current_balance_paise, 0);
          const outsideSavings = totalBalance - reservedSavings;
          return (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3.5 text-xs">
              <div className="flex flex-wrap gap-4">
                <div>
                  <span className="text-white/60">Reserved savings</span>
                  <p className="mt-0.5 font-semibold text-[#67F542] tabular-nums">
                    {formatPaiseToInr(reservedSavings)}
                  </p>
                </div>
                <div>
                  <span className="text-white/60">Outside savings</span>
                  <p className="mt-0.5 font-semibold text-white tabular-nums">
                    {formatPaiseToInr(outsideSavings)}
                  </p>
                </div>
              </div>
              <Link
                href="/savings"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-white/15 px-3.5 text-xs font-medium text-white hover:bg-white/25"
              >
                <PiggyBank className="h-3.5 w-3.5 text-[#67F542]" />
                <span>Savings tracker</span>
                <ChevronRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          );
        })()}
      </Card>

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
        <div className="space-y-3">
          {wallets.map((w) => {
            const Icon = getWalletIcon(w.type);
            return (
              <Card key={w.wallet_id} className="space-y-3">
                <Link
                  href={`/wallets/${w.wallet_id}`}
                  className="flex items-center justify-between gap-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#EDEDED] text-[#171717]">
                      <Icon className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="truncate text-base font-semibold">{w.name}</h2>
                        <StatusPill
                          tone={w.reconciliation_warning ? "warning" : "neutral"}
                        >
                          {w.reconciliation_warning ? "Needs check" : "Active"}
                        </StatusPill>
                      </div>
                      <p className="truncate text-xs text-[#737373]">
                        {w.type.replace("_", " ")}
                        {w.bank_name ? ` • ${w.bank_name}` : ""}
                        {w.masked_identifier ? ` • ${w.masked_identifier}` : ""}
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[#737373]" />
                </Link>

                <div className="flex flex-wrap items-end justify-between gap-2 border-t border-[#EDEDED] pt-3">
                  <div>
                    <span className="block text-[11px] text-[#737373]">
                      {w.last_reconciled_at
                        ? `Reconciled ${formatIstDate(w.last_reconciled_at)}`
                        : "Not reconciled yet"}
                    </span>
                    <p className="text-2xl font-semibold tabular-nums">
                      {formatPaiseToInr(w.current_balance_paise)}
                    </p>
                  </div>

                  <Link
                    href={`/wallets/${w.wallet_id}`}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[#DDDDDD] bg-[#FAFAFA] px-3.5 text-xs font-medium text-[#171717]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Reconcile</span>
                  </Link>
                </div>

                {w.reconciliation_warning && (
                  <p className="flex items-center gap-1.5 text-xs text-[#9C5B16]">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      Negative recorded balance — reconcile or import missing entries.
                    </span>
                  </p>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <BottomSheet
        open={showAdd}
        onClose={() => setShowAdd(false)}
        title="Add wallet"
        subtitle="Never enter full account numbers or banking credentials."
      >
        <form onSubmit={handleCreateWallet} className="space-y-3.5">
          {error && <p className="text-xs text-[#962F2F]">{error}</p>}
          <div>
            <FieldLabel>Wallet name</FieldLabel>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. SBI Savings"
              required
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
              <FieldLabel>Opening balance (₹)</FieldLabel>
              <Input
                inputMode="decimal"
                value={openingBalance}
                onChange={(e) => setOpeningBalance(e.target.value)}
                required
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
          <div className="flex gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setShowAdd(false)}
              className="flex-1"
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting} className="flex-1">
              {submitting ? "Creating..." : "Create wallet"}
            </Button>
          </div>
        </form>
      </BottomSheet>
    </div>
  );
}
