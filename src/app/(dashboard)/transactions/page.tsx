"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Download, FileUp, Plus, Search, SlidersHorizontal } from "lucide-react";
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
import { BottomSheet } from "@/components/ui/mobile-overlays";
import {
  ExportStatementSheet,
} from "@/components/transactions/export-statement-sheet";
import {
  getTransactionIcon,
  isCreditDirection,
  isDebitDirection,
  PAYMENT_METHOD_LABELS,
  TRANSACTION_TYPE_LABELS,
} from "@/components/transactions/tx-helpers";
import { apiFetch } from "@/lib/utils/api-client";
import {
  formatIstDate,
  formatIstDateTime,
  getIstDateKey,
  getIstDayRangeUtc,
} from "@/lib/utils/dates";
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

function getFriendlyDateHeading(dateKey: string, sampleIso: string): string {
  const todayKey = getIstDateKey(new Date());
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const yesterdayKey = getIstDateKey(yesterday);
  if (dateKey === todayKey) return "Today";
  if (dateKey === yesterdayKey) return "Yesterday";
  return formatIstDate(sampleIso);
}

export default function TransactionsPage() {
  const [q, setQ] = useState("");
  const [walletId, setWalletId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [type, setType] = useState("");
  const [source, setSource] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [includeVoided, setIncludeVoided] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  const queryParams = new URLSearchParams();
  if (q.trim()) queryParams.set("q", q.trim());
  if (walletId) queryParams.set("walletId", walletId);
  if (categoryId) queryParams.set("categoryId", categoryId);
  if (type) queryParams.set("type", type);
  if (source) queryParams.set("source", source);
  if (startDate) queryParams.set("start", getIstDayRangeUtc(startDate).startUtc);
  if (endDate) queryParams.set("end", getIstDayRangeUtc(endDate).endUtc);
  if (includeVoided) queryParams.set("includeVoided", "true");

  const { data, isLoading } = useQuery({
    queryKey: [
      "transactions",
      q,
      walletId,
      categoryId,
      type,
      source,
      startDate,
      endDate,
      includeVoided,
    ],
    queryFn: () =>
      apiFetch<TransactionsResponse>(`/api/transactions?${queryParams.toString()}`),
  });

  const walletMap = new Map((data?.wallets ?? []).map((w) => [w.wallet_id, w.name]));
  const categoryMap = new Map((data?.categories ?? []).map((c) => [c.category_id, c]));
  const contactMap = new Map((data?.contacts ?? []).map((c) => [c.contact_id, c.name]));

  const activeFilterCount =
    [walletId, categoryId, type, source, startDate, endDate].filter(Boolean).length +
    (includeVoided ? 1 : 0);

  function clearFilters() {
    setWalletId("");
    setCategoryId("");
    setType("");
    setSource("");
    setStartDate("");
    setEndDate("");
    setIncludeVoided(false);
  }

  // Group transactions by IST calendar date
  const groupedByDate: Array<{
    dateKey: string;
    heading: string;
    items: TransactionRecord[];
  }> = [];

  for (const tx of data?.transactions ?? []) {
    const key = getIstDateKey(tx.occurred_at);
    const lastGroup = groupedByDate[groupedByDate.length - 1];
    if (!lastGroup || lastGroup.dateKey !== key) {
      groupedByDate.push({
        dateKey: key,
        heading: getFriendlyDateHeading(key, tx.occurred_at),
        items: [tx],
      });
    } else {
      lastGroup.items.push(tx);
    }
  }

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Activity</h1>
          <p className="text-xs text-[#737373]">
            Search, filter, inspect, or export your ledger.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setExportOpen(true)}
            aria-label="Export statement"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#DDDDDD] bg-white px-4 text-xs font-medium text-[#171717] hover:bg-[#F7F7F7]"
          >
            <Download className="h-4 w-4" />
            <span className="hidden sm:inline">Export</span>
          </button>
          <Link
            href="/import"
            className="hidden min-h-[44px] items-center gap-2 rounded-full border border-[#DDDDDD] bg-white px-4 text-xs font-medium text-[#171717] hover:bg-[#F7F7F7] sm:inline-flex"
          >
            <FileUp className="h-4 w-4" />
            <span>Import PDF</span>
          </Link>
          <Link
            href="/transactions/new"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[#202123] px-4 sm:px-5 text-xs font-medium text-white hover:bg-[#101010]"
          >
            <Plus className="h-4 w-4" />
            <span>Add</span>
          </Link>
        </div>
      </header>

      {/* Compact Mobile Search + Filter Trigger */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#737373]" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search merchant, note, or UPI ref..."
            className="pl-10 rounded-full"
          />
        </div>
        <Button
          type="button"
          variant={activeFilterCount > 0 ? "primary" : "secondary"}
          onClick={() => setFiltersOpen(true)}
          className="shrink-0 px-4"
        >
          <SlidersHorizontal className="h-4 w-4" />
          <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}</span>
        </Button>
      </div>

      {/* Quick Type Chips */}
      <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
        {[
          ["", "All"],
          ["expense", "Expenses"],
          ["income", "Income"],
          ["transfer", "Transfers"],
          ["lend", "Lent"],
          ["borrow", "Borrowed"],
        ].map(([val, label]) => (
          <button
            key={label}
            type="button"
            onClick={() => setType(val)}
            className={`min-h-[38px] shrink-0 rounded-full px-3.5 text-xs font-medium transition-colors active:scale-95 ${
              type === val
                ? "bg-[#202123] text-white"
                : "border border-[#DDDDDD] bg-white text-[#171717]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Date-grouped Transaction Cards */}
      {isLoading ? (
        <SkeletonCard className="h-64" />
      ) : groupedByDate.length === 0 ? (
        <EmptyState
          icon={<Plus className="h-5 w-5" />}
          title="No matching transactions"
          description="Clear filters or record a new transaction."
          action={
            activeFilterCount > 0 || q ? (
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setQ("");
                  clearFilters();
                }}
              >
                Clear filters
              </Button>
            ) : (
              <Link
                href="/transactions/new"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#202123] px-5 text-sm font-medium text-white"
              >
                Add transaction
              </Link>
            )
          }
        />
      ) : (
        <div className="space-y-4">
          {groupedByDate.map((group) => (
            <section key={group.dateKey} className="space-y-2">
              <h2 className="px-1 text-xs font-semibold uppercase tracking-wide text-[#737373]">
                {group.heading}
              </h2>
              <Card className="divide-y divide-[#EDEDED] p-0">
                {group.items.map((tx) => {
                  const cat = categoryMap.get(tx.category_id);
                  const Icon = getTransactionIcon(tx, cat?.icon);
                  const title =
                    tx.merchant ||
                    contactMap.get(tx.contact_id) ||
                    TRANSACTION_TYPE_LABELS[tx.type];
                  const walletLabel =
                    tx.type === "transfer"
                      ? `${walletMap.get(tx.source_wallet_id) ?? ""} → ${
                          walletMap.get(tx.destination_wallet_id) ?? ""
                        }`
                      : walletMap.get(tx.source_wallet_id || tx.destination_wallet_id) ??
                        "";
                  const categoryLabel =
                    cat?.name || TRANSACTION_TYPE_LABELS[tx.type];
                  const credit = isCreditDirection(tx);
                  const debit = isDebitDirection(tx);
                  const isReversedEntry = tx.status === "voided" || Boolean(tx.reversal_of);

                  return (
                    <Link
                      key={tx.transaction_id}
                      href={`/transactions/${tx.transaction_id}`}
                      className={`flex min-h-[64px] items-center justify-between gap-3 px-4 py-3.5 transition-colors active:bg-[#F5F5F5] hover:bg-[#FAFAFA] ${
                        isReversedEntry ? "opacity-65" : ""
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#EDEDED] text-[#171717]">
                          <Icon className="h-[18px] w-[18px]" />
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`truncate text-sm font-medium text-[#171717] ${
                                tx.status === "voided" ? "line-through" : ""
                              }`}
                            >
                              {title}
                            </span>
                            <StatusPill
                              tone={tx.source === "pdf_import" ? "accent" : "neutral"}
                            >
                              {tx.source === "pdf_import" ? "Imported" : "Manual"}
                            </StatusPill>
                            {isReversedEntry && (
                              <StatusPill tone="error">
                                {tx.reversal_of ? "Reversal" : "Undone"}
                              </StatusPill>
                            )}
                          </div>
                          <p className="mt-0.5 truncate text-xs text-[#737373]">
                            {categoryLabel}
                            {walletLabel ? ` • ${walletLabel}` : ""} •{" "}
                            {PAYMENT_METHOD_LABELS[tx.payment_method] ?? tx.payment_method}
                          </p>
                          <p className="text-[11px] text-[#737373]">
                            {formatIstDateTime(tx.occurred_at)}
                          </p>
                        </div>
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
            </section>
          ))}
        </div>
      )}

      {/* Advanced Filters Bottom Sheet */}
      <BottomSheet
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        title="Filter activity"
        subtitle="Narrow down transactions by wallet, category, date, or source."
        footer={
          <div className="flex gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={clearFilters}
              className="flex-1"
            >
              Reset
            </Button>
            <Button
              type="button"
              onClick={() => setFiltersOpen(false)}
              className="flex-1"
            >
              Show results
            </Button>
          </div>
        }
      >
        <div className="space-y-3.5">
          <div>
            <FieldLabel>Wallet</FieldLabel>
            <Select value={walletId} onChange={(e) => setWalletId(e.target.value)}>
              <option value="">All wallets</option>
              {(data?.wallets ?? []).map((w) => (
                <option key={w.wallet_id} value={w.wallet_id}>
                  {w.name}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <FieldLabel>Category</FieldLabel>
            <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">All categories</option>
              {(data?.categories ?? []).map((c) => (
                <option key={c.category_id} value={c.category_id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <FieldLabel>Transaction type</FieldLabel>
            <Select value={type} onChange={(e) => setType(e.target.value)}>
              <option value="">All types</option>
              {Object.entries(TRANSACTION_TYPE_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <FieldLabel>Source</FieldLabel>
            <Select value={source} onChange={(e) => setSource(e.target.value)}>
              <option value="">All sources</option>
              <option value="manual">Manual</option>
              <option value="pdf_import">PDF import</option>
              <option value="reconciliation">Reconciliation</option>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <FieldLabel>From date</FieldLabel>
              <Input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div>
              <FieldLabel>To date</FieldLabel>
              <Input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          </div>

          <label className="flex min-h-[44px] cursor-pointer items-center justify-between rounded-2xl border border-[#DDDDDD] px-3.5 py-2.5 text-sm">
            <div>
              <p className="font-medium text-[#171717]">Show undone &amp; reversed entries</p>
              <p className="text-xs text-[#737373]">
                Audit records remain stored even when reversed.
              </p>
            </div>
            <input
              type="checkbox"
              checked={includeVoided}
              onChange={(e) => setIncludeVoided(e.target.checked)}
              className="h-5 w-5 accent-[#202123]"
            />
          </label>
        </div>
      </BottomSheet>

      {exportOpen && (
        <ExportStatementSheet
          open={exportOpen}
          onClose={() => setExportOpen(false)}
          activityFilters={{
            q,
            walletId,
            categoryId,
            type,
            source,
            startDate,
            endDate,
            includeVoided,
          }}
          wallets={data?.wallets ?? []}
          categories={data?.categories ?? []}
          contacts={data?.contacts ?? []}
        />
      )}
    </div>
  );
}
