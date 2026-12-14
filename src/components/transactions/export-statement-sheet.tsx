"use client";

import { useState } from "react";
import { Download, FileSpreadsheet, FileText } from "lucide-react";
import { Button, FieldLabel, Input, Select } from "@/components/ui/primitives";
import { BottomSheet, useToast } from "@/components/ui/mobile-overlays";
import { TRANSACTION_TYPE_LABELS } from "@/components/transactions/tx-helpers";
import type { ExportDatePreset } from "@/lib/utils/dates";
import type {
  CategoryRecord,
  ContactRecord,
  WalletRecord,
} from "@/types/domain";

export interface ActivityFilterState {
  q: string;
  walletId: string;
  categoryId: string;
  type: string;
  source: string;
  startDate: string;
  endDate: string;
  includeVoided: boolean;
}

const PRESET_OPTIONS: Array<{
  value: ExportDatePreset | "activity";
  label: string;
}> = [
  { value: "activity", label: "Use current Activity filters" },
  { value: "today", label: "Today" },
  { value: "last_7_days", label: "Last 7 days" },
  { value: "last_30_days", label: "Last 30 days" },
  { value: "this_month", label: "This month" },
  { value: "previous_month", label: "Previous month" },
  { value: "this_year", label: "This year" },
  { value: "custom", label: "Custom date range" },
  { value: "all_time", label: "All time" },
];

export function ExportStatementSheet({
  open,
  onClose,
  activityFilters,
  wallets,
  categories,
  contacts,
}: {
  open: boolean;
  onClose: () => void;
  activityFilters: ActivityFilterState;
  wallets: WalletRecord[];
  categories: CategoryRecord[];
  contacts: ContactRecord[];
}) {
  const { showToast } = useToast();

  const [format, setFormat] = useState<"csv" | "pdf">("csv");
  const [dateMode, setDateMode] = useState<ExportDatePreset | "activity">("activity");
  const [startDate, setStartDate] = useState(activityFilters.startDate);
  const [endDate, setEndDate] = useState(activityFilters.endDate);
  const [walletId, setWalletId] = useState(activityFilters.walletId);
  const [categoryId, setCategoryId] = useState(activityFilters.categoryId);
  const [type, setType] = useState(activityFilters.type);
  const [paymentMethod, setPaymentMethod] = useState("");
  const [contactId, setContactId] = useState("");
  const [source, setSource] = useState(activityFilters.source);
  const [q, setQ] = useState(activityFilters.q);
  const [status, setStatus] = useState<"all" | "posted" | "voided">("all");
  const [includeVoided, setIncludeVoided] = useState(activityFilters.includeVoided);

  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function applyActivityPreset() {
    setDateMode("activity");
    setStartDate(activityFilters.startDate);
    setEndDate(activityFilters.endDate);
    setWalletId(activityFilters.walletId);
    setCategoryId(activityFilters.categoryId);
    setType(activityFilters.type);
    setSource(activityFilters.source);
    setQ(activityFilters.q);
    setIncludeVoided(activityFilters.includeVoided);
    setPaymentMethod("");
    setContactId("");
    setStatus("all");
  }

  async function handleDownload(e: React.FormEvent) {
    e.preventDefault();
    if (downloading) return;
    setError(null);

    if (
      (dateMode === "custom" || dateMode === "activity") &&
      startDate &&
      endDate &&
      startDate > endDate
    ) {
      setError("From date cannot be after To date.");
      return;
    }

    const params = new URLSearchParams();
    params.set("format", format);

    if (dateMode === "activity") {
      if (startDate) params.set("startDate", startDate);
      if (endDate) params.set("endDate", endDate);
    } else if (dateMode === "custom") {
      params.set("preset", "custom");
      if (startDate) params.set("startDate", startDate);
      if (endDate) params.set("endDate", endDate);
    } else {
      params.set("preset", dateMode);
    }

    if (walletId) params.set("walletId", walletId);
    if (categoryId) params.set("categoryId", categoryId);
    if (type) params.set("type", type);
    if (paymentMethod) params.set("paymentMethod", paymentMethod);
    if (contactId) params.set("contactId", contactId);
    if (source) params.set("source", source);
    if (q.trim()) params.set("q", q.trim());
    if (status !== "all") params.set("status", status);
    if (includeVoided) params.set("includeVoided", "true");

    setDownloading(true);
    try {
      const res = await fetch(`/api/export?${params.toString()}`, {
        method: "GET",
        credentials: "same-origin",
      });
      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errJson.error || `Export failed (HTTP ${res.status})`);
      }

      const blob = await res.blob();
      const disp = res.headers.get("Content-Disposition") ?? "";
      const match = /filename="([^"]+)"/.exec(disp);
      const filename = match?.[1] ?? `Traco_Activity.${format}`;

      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);

      showToast(
        format === "pdf" ? "PDF statement downloaded" : "CSV statement downloaded",
        "success"
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not export statement");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Export statement"
      subtitle="Download filtered transaction history as Excel-safe CSV or formatted PDF."
      footer={
        <Button
          type="submit"
          form="export-statement-form"
          disabled={downloading}
          className="w-full"
        >
          <Download className="h-4 w-4" />
          <span>
            {downloading
              ? `Generating ${format.toUpperCase()}...`
              : `Download ${format.toUpperCase()}`}
          </span>
        </Button>
      }
    >
      <form id="export-statement-form" onSubmit={handleDownload} className="space-y-4">
        {error && (
          <p
            role="alert"
            className="rounded-xl bg-[#B84545]/10 px-3 py-2 text-xs text-[#962F2F]"
          >
            {error}
          </p>
        )}

        <div>
          <FieldLabel>Export format</FieldLabel>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setFormat("csv")}
              className={`flex min-h-[44px] items-center justify-center gap-2 rounded-2xl border px-3 text-xs font-medium ${
                format === "csv"
                  ? "border-[#202123] bg-[#202123] text-white"
                  : "border-[#DDDDDD] bg-white text-[#171717]"
              }`}
            >
              <FileSpreadsheet className="h-4 w-4" />
              <span>CSV (.csv)</span>
            </button>
            <button
              type="button"
              onClick={() => setFormat("pdf")}
              className={`flex min-h-[44px] items-center justify-center gap-2 rounded-2xl border px-3 text-xs font-medium ${
                format === "pdf"
                  ? "border-[#202123] bg-[#202123] text-white"
                  : "border-[#DDDDDD] bg-white text-[#171717]"
              }`}
            >
              <FileText className="h-4 w-4" />
              <span>PDF Statement (.pdf)</span>
            </button>
          </div>
        </div>

        <div>
          <FieldLabel>Date range (Asia/Kolkata)</FieldLabel>
          <Select
            aria-label="Date preset"
            value={dateMode}
            onChange={(e) => {
              const next = e.target.value as ExportDatePreset | "activity";
              if (next === "activity") {
                applyActivityPreset();
              } else {
                setDateMode(next);
              }
            }}
          >
            {PRESET_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </Select>
        </div>

        {(dateMode === "custom" || dateMode === "activity") && (
          <div className="grid grid-cols-2 gap-3">
            <div>
              <FieldLabel>From date</FieldLabel>
              <Input
                type="date"
                aria-label="Export from date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  if (dateMode === "activity") setDateMode("custom");
                }}
              />
            </div>
            <div>
              <FieldLabel>To date</FieldLabel>
              <Input
                type="date"
                aria-label="Export to date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  if (dateMode === "activity") setDateMode("custom");
                }}
              />
            </div>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <FieldLabel>Wallet</FieldLabel>
            <Select
              aria-label="Export wallet filter"
              value={walletId}
              onChange={(e) => setWalletId(e.target.value)}
            >
              <option value="">All wallets</option>
              {wallets.map((w) => (
                <option key={w.wallet_id} value={w.wallet_id}>
                  {w.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <FieldLabel>Transaction type</FieldLabel>
            <Select
              aria-label="Export type filter"
              value={type}
              onChange={(e) => setType(e.target.value)}
            >
              <option value="">All types</option>
              {Object.entries(TRANSACTION_TYPE_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <FieldLabel>Category</FieldLabel>
            <Select
              aria-label="Export category filter"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c.category_id} value={c.category_id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <FieldLabel>Payment method</FieldLabel>
            <Select
              aria-label="Export payment method filter"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
            >
              <option value="">All methods</option>
              <option value="gpay">Google Pay</option>
              <option value="upi">UPI</option>
              <option value="cash">Cash</option>
              <option value="bank_transfer">Bank transfer</option>
              <option value="card">Card</option>
              <option value="other">Other</option>
            </Select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <FieldLabel>Person</FieldLabel>
            <Select
              aria-label="Export person filter"
              value={contactId}
              onChange={(e) => setContactId(e.target.value)}
            >
              <option value="">All contacts</option>
              {contacts.map((c) => (
                <option key={c.contact_id} value={c.contact_id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <FieldLabel>Source</FieldLabel>
            <Select
              aria-label="Export source filter"
              value={source}
              onChange={(e) => setSource(e.target.value)}
            >
              <option value="">All sources</option>
              <option value="manual">Manual</option>
              <option value="pdf_import">PDF import</option>
              <option value="reconciliation">Reconciliation</option>
            </Select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <FieldLabel>Status</FieldLabel>
            <Select
              aria-label="Export status filter"
              value={status}
              onChange={(e) =>
                setStatus(e.target.value as "all" | "posted" | "voided")
              }
            >
              <option value="all">Default (Posted only unless checked)</option>
              <option value="posted">Posted only</option>
              <option value="voided">Undone &amp; reversal entries only</option>
            </Select>
          </div>
          <div>
            <FieldLabel>Search text</FieldLabel>
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Merchant, note, ref..."
            />
          </div>
        </div>

        <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 rounded-2xl border border-[#DDDDDD] px-3.5 py-2.5 text-xs">
          <div>
            <p className="font-medium text-[#171717]">
              Include undone &amp; reversed entries (audit)
            </p>
            <p className="text-[11px] text-[#737373]">
              Financial totals still exclude reversed entries automatically.
            </p>
          </div>
          <input
            type="checkbox"
            checked={includeVoided}
            onChange={(e) => setIncludeVoided(e.target.checked)}
            className="h-5 w-5 accent-[#202123]"
          />
        </label>
      </form>
    </BottomSheet>
  );
}
