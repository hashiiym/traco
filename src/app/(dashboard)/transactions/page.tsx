"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Download, FileUp, Plus, Search } from "lucide-react";
import {
  Card,
  EmptyState,
  Input,
  Select,
  SkeletonCard,
  StatusPill,
} from "@/components/ui/primitives";
import {
  isCreditDirection,
  isDebitDirection,
  PAYMENT_METHOD_LABELS,
  TRANSACTION_TYPE_LABELS,
} from "@/components/transactions/tx-helpers";
import { apiFetch } from "@/lib/utils/api-client";
import { formatIstDateTime } from "@/lib/utils/dates";
import { formatPaiseToInr } from "@/lib/utils/money";
import type {
  CategoryRecord,
  ContactRecord,
  TransactionRecord,
  WalletRecord,
} from "@/types/domain";

interface TransactionsResponse {
  transactions: TransactionRecord[];
  wallets: WalletRecord[];
  categories: CategoryRecord[];
  contacts: ContactRecord[];
}

export default function TransactionsPage() {
  const [q, setQ] = useState("");
  const [walletId, setWalletId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [type, setType] = useState("");
  const [source, setSource] = useState("");

  const queryParams = new URLSearchParams();
  if (q.trim()) queryParams.set("q", q.trim());
  if (walletId) queryParams.set("walletId", walletId);
  if (categoryId) queryParams.set("categoryId", categoryId);
  if (type) queryParams.set("type", type);
  if (source) queryParams.set("source", source);

  const { data, isLoading } = useQuery({
    queryKey: ["transactions", q, walletId, categoryId, type, source],
    queryFn: () =>
      apiFetch<TransactionsResponse>(`/api/transactions?${queryParams.toString()}`),
  });

  const walletMap = new Map((data?.wallets ?? []).map((w) => [w.wallet_id, w.name]));
  const categoryMap = new Map((data?.categories ?? []).map((c) => [c.category_id, c.name]));
  const contactMap = new Map((data?.contacts ?? []).map((c) => [c.contact_id, c.name]));

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Activity</h1>
          <p className="text-xs text-[#737373]">
            Search, inspect, edit, or export your recorded financial ledger.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href="/api/export"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#DDDDDD] bg-white px-4 text-xs font-medium text-[#171717] hover:bg-[#F7F7F7]"
          >
            <Download className="h-4 w-4" />
            <span>Export CSV</span>
          </a>
          <Link
            href="/import"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#DDDDDD] bg-white px-4 text-xs font-medium text-[#171717] hover:bg-[#F7F7F7]"
          >
            <FileUp className="h-4 w-4" />
            <span>Import PDF</span>
          </Link>
          <Link
            href="/transactions/new"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#202123] px-5 text-xs font-medium text-white hover:bg-[#101010]"
          >
            <Plus className="h-4 w-4" />
            <span>Add transaction</span>
          </Link>
        </div>
      </header>

      <Card className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#737373]" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search merchant, note, or UPI reference..."
            className="pl-10"
          />
        </div>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <Select value={walletId} onChange={(e) => setWalletId(e.target.value)}>
            <option value="">All wallets</option>
            {(data?.wallets ?? []).map((w) => (
              <option key={w.wallet_id} value={w.wallet_id}>
                {w.name}
              </option>
            ))}
          </Select>

          <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">All categories</option>
            {(data?.categories ?? []).map((c) => (
              <option key={c.category_id} value={c.category_id}>
                {c.name}
              </option>
            ))}
          </Select>

          <Select value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">All types</option>
            {Object.entries(TRANSACTION_TYPE_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </Select>

          <Select value={source} onChange={(e) => setSource(e.target.value)}>
            <option value="">All sources</option>
            <option value="manual">Manual</option>
            <option value="pdf_import">PDF import</option>
            <option value="reconciliation">Reconciliation</option>
          </Select>
        </div>
      </Card>

      {isLoading ? (
        <SkeletonCard className="h-64" />
      ) : !data || data.transactions.length === 0 ? (
        <EmptyState
          icon={<Plus className="h-5 w-5" />}
          title="No matching transactions"
          description="Try clearing your search filters or record a new transaction."
          action={
            <Link
              href="/transactions/new"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#202123] px-5 text-sm font-medium text-white"
            >
              Add transaction
            </Link>
          }
        />
      ) : (
        <Card className="divide-y divide-[#EDEDED] p-0">
          {data.transactions.map((tx) => {
            const title =
              tx.merchant ||
              contactMap.get(tx.contact_id) ||
              TRANSACTION_TYPE_LABELS[tx.type];
            const walletLabel =
              tx.type === "transfer"
                ? `${walletMap.get(tx.source_wallet_id) ?? ""} → ${
                    walletMap.get(tx.destination_wallet_id) ?? ""
                  }`
                : walletMap.get(tx.source_wallet_id || tx.destination_wallet_id) ?? "";
            const categoryLabel =
              categoryMap.get(tx.category_id) || TRANSACTION_TYPE_LABELS[tx.type];
            const credit = isCreditDirection(tx);
            const debit = isDebitDirection(tx);

            return (
              <Link
                key={tx.transaction_id}
                href={`/transactions/${tx.transaction_id}`}
                className="flex items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-[#FAFAFA]"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-sm font-medium text-[#171717]">
                      {title}
                    </span>
                    <StatusPill tone={tx.source === "pdf_import" ? "accent" : "neutral"}>
                      {tx.source === "pdf_import" ? "PDF" : tx.source}
                    </StatusPill>
                  </div>
                  <p className="mt-1 truncate text-xs text-[#737373]">
                    {categoryLabel} • {walletLabel} •{" "}
                    {PAYMENT_METHOD_LABELS[tx.payment_method] ?? tx.payment_method} •{" "}
                    {formatIstDateTime(tx.occurred_at)}
                  </p>
                </div>

                <span
                  className={`shrink-0 text-sm font-semibold tabular-nums ${
                    credit
                      ? "text-[#3E7E26]"
                      : debit
                      ? "text-[#171717]"
                      : "text-[#737373]"
                  }`}
                >
                  {credit ? "+" : debit ? "-" : ""}
                  {formatPaiseToInr(tx.amount_paise)}
                </span>
              </Link>
            );
          })}
        </Card>
      )}
    </div>
  );
}
