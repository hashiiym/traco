"use client";

import { useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  CheckCircle2,
  FileUp,
  History,
  Link2,
  Lock,
  ShieldCheck,
} from "lucide-react";
import {
  Button,
  Card,
  FieldLabel,
  Input,
  Select,
  StatusPill,
} from "@/components/ui/primitives";
import { BottomSheet, useToast } from "@/components/ui/mobile-overlays";
import {
  extractAndParseGooglePayPdf,
  PdfPasswordRequiredError,
} from "@/lib/pdf-parser/extract";
import type { DuplicateMatchResult } from "@/lib/pdf-parser/dedupe";
import { apiFetch, newOperationId } from "@/lib/utils/api-client";
import { formatIstDateTime, getIstDateKey } from "@/lib/utils/dates";
import { formatPaiseToInr } from "@/lib/utils/money";
import type { CategoryRecord, TransactionType, WalletWithBalance } from "@/types/domain";

interface PreviewRowState {
  client_row_id: string;
  occurred_at: string;
  amount_paise: number;
  direction: "debit" | "credit";
  type: TransactionType;
  merchant: string;
  status: "completed" | "failed" | "pending";
  external_reference: string;
  wallet_id: string;
  destination_wallet_id: string;
  category_id: string;
  needs_review: boolean;
  review_reasons: string[];
  duplicate: DuplicateMatchResult;
  is_before_opening_balance: boolean;
  link_transaction_id: string;
  skip: boolean;
  learn_merchant_rule: boolean;
}

interface PreviewApiResponse {
  already_imported_batch: { batch_id: string; created_at: string } | null;
  rows: Array<{
    client_row_id: string;
    occurred_at: string;
    amount_paise: number;
    direction: "debit" | "credit";
    suggested_type: TransactionType;
    merchant: string;
    status: "completed" | "failed" | "pending";
    external_reference: string;
    needs_review: boolean;
    review_reasons: string[];
    wallet_id: string;
    category_id: string;
    duplicate: DuplicateMatchResult;
    is_before_opening_balance: boolean;
    default_skip: boolean;
  }>;
  wallets: WalletWithBalance[];
  categories: CategoryRecord[];
}

interface CommitSummary {
  batch: { batch_id: string };
  imported_count: number;
  skipped_count: number;
  linked_count: number;
  net_impact_paise: number;
}

export default function ImportPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [pdfPassword, setPdfPassword] = useState("");
  const [needsPassword, setNeedsPassword] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  const [fingerprint, setFingerprint] = useState("");
  const [parserVersion, setParserVersion] = useState("");
  const [periodStart, setPeriodStart] = useState("");
  const [periodEnd, setPeriodEnd] = useState("");
  const [filterStartDate, setFilterStartDate] = useState("");
  const [filterEndDate, setFilterEndDate] = useState("");

  const [rows, setRows] = useState<PreviewRowState[]>([]);
  const [wallets, setWallets] = useState<WalletWithBalance[]>([]);
  const [categories, setCategories] = useState<CategoryRecord[]>([]);
  const [alreadyImportedNote, setAlreadyImportedNote] = useState<string | null>(null);

  const [confirmSheetOpen, setConfirmSheetOpen] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [commitSummary, setCommitSummary] = useState<CommitSummary | null>(null);
  const [opId, setOpId] = useState(() => newOperationId());

  const currentStep = commitSummary
    ? 5
    : confirmSheetOpen
    ? 4
    : rows.length > 0
    ? 3
    : extracting
    ? 2
    : 1;

  async function processFile(file: File, password?: string) {
    setError(null);
    setCommitSummary(null);
    setExtracting(true);
    try {
      const { file_fingerprint, parsed } = await extractAndParseGooglePayPdf(
        file,
        password
      );
      setNeedsPassword(false);
      setPdfPassword("");
      setFingerprint(file_fingerprint);
      setParserVersion(parsed.parser_version);
      setPeriodStart(parsed.period_start);
      setPeriodEnd(parsed.period_end);
      setWarnings(parsed.warnings);

      const preview = await apiFetch<PreviewApiResponse>("/api/imports/preview", {
        method: "POST",
        body: JSON.stringify({
          file_fingerprint,
          rows: parsed.rows.map((r) => ({
            client_row_id: r.client_row_id,
            occurred_at: r.occurred_at,
            amount_paise: r.amount_paise,
            direction: r.direction,
            suggested_type: r.suggested_type,
            merchant: r.merchant,
            status: r.status,
            external_reference: r.external_reference,
            wallet_hint: r.wallet_hint,
            needs_review: r.needs_review,
            review_reasons: r.review_reasons,
          })),
        }),
      });

      setWallets(preview.wallets);
      setCategories(preview.categories);
      setAlreadyImportedNote(
        preview.already_imported_batch
          ? `This statement was already imported on ${formatIstDateTime(
              preview.already_imported_batch.created_at
            )}. Exact duplicates are skipped automatically.`
          : null
      );

      const fallbackCat =
        preview.categories.find(
          (c) => c.type === "expense" && c.name === "Miscellaneous"
        )?.category_id ?? "";

      setRows(
        preview.rows.map((r) => ({
          client_row_id: r.client_row_id,
          occurred_at: r.occurred_at,
          amount_paise: r.amount_paise,
          direction: r.direction,
          type: r.suggested_type,
          merchant: r.merchant,
          status: r.status,
          external_reference: r.external_reference,
          wallet_id: r.wallet_id,
          destination_wallet_id:
            preview.wallets.find((w) => w.type === "cash")?.wallet_id ?? "",
          category_id: r.category_id || fallbackCat,
          needs_review: r.needs_review,
          review_reasons: r.review_reasons,
          duplicate: r.duplicate,
          is_before_opening_balance: r.is_before_opening_balance,
          link_transaction_id: "",
          skip: r.default_skip,
          learn_merchant_rule: false,
        }))
      );
      setOpId(newOperationId());
    } catch (err) {
      if (err instanceof PdfPasswordRequiredError) {
        setNeedsPassword(true);
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : "Could not parse PDF statement");
      }
    } finally {
      setExtracting(false);
    }
  }

  const visibleRows = rows.filter((r) => {
    const day = getIstDateKey(r.occurred_at);
    if (filterStartDate && day < filterStartDate) return false;
    if (filterEndDate && day > filterEndDate) return false;
    return true;
  });

  const activeNewRows = visibleRows.filter(
    (r) => !r.skip && r.status === "completed" && !r.link_transaction_id
  );
  const linkedRows = visibleRows.filter(
    (r) => !r.skip && r.status === "completed" && Boolean(r.link_transaction_id)
  );
  const skippedRows = visibleRows.filter((r) => r.skip || r.status !== "completed");
  const potentialDuplicates = visibleRows.filter(
    (r) => r.duplicate.status !== "unique"
  );
  const needingReview = visibleRows.filter((r) => r.needs_review && !r.skip);

  const totalReceived = activeNewRows
    .filter((r) => r.direction === "credit")
    .reduce((s, r) => s + r.amount_paise, 0);
  const totalPaid = activeNewRows
    .filter((r) => r.direction === "debit")
    .reduce((s, r) => s + r.amount_paise, 0);
  const expectedNetMovement = totalReceived - totalPaid;

  async function handleCommit() {
    if (committing) return;
    setError(null);
    setCommitting(true);
    try {
      const payloadRows = visibleRows.map((r) => ({
        client_row_id: r.client_row_id,
        occurred_at: r.occurred_at,
        amount_paise: r.amount_paise,
        direction: r.direction,
        type: r.type,
        merchant: r.merchant,
        status: r.status,
        external_reference: r.external_reference,
        wallet_id: r.wallet_id,
        destination_wallet_id: r.type === "transfer" ? r.destination_wallet_id : "",
        category_id: r.category_id,
        payment_method: "gpay" as const,
        note: "",
        link_transaction_id: r.link_transaction_id,
        skip: r.skip,
        learn_merchant_rule: r.learn_merchant_rule,
      }));

      const summary = await apiFetch<CommitSummary>("/api/imports/commit", {
        method: "POST",
        body: JSON.stringify({
          operation_id: opId,
          file_fingerprint: fingerprint,
          period_start: periodStart,
          period_end: periodEnd,
          parser_version: parserVersion,
          rows: payloadRows,
        }),
      });

      setConfirmSheetOpen(false);
      setCommitSummary(summary);
      setRows([]);
      setSelectedFile(null);
      showToast("Statement imported", "success");
      await queryClient.invalidateQueries();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not commit import");
    } finally {
      setCommitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Import Google Pay PDF
          </h1>
          <p className="text-xs text-[#737373]">
            Processed locally in your browser. Raw PDFs are never uploaded.
          </p>
        </div>
        <Link
          href="/import/history"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#DDDDDD] bg-white px-4 text-xs font-medium text-[#171717] hover:bg-[#F7F7F7]"
        >
          <History className="h-4 w-4" />
          <span>History</span>
        </Link>
      </header>

      {/* 5-Step Progress Indicator */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        {[
          [1, "Select"],
          [2, "Extract"],
          [3, "Review"],
          [4, "Confirm"],
          [5, "Done"],
        ].map(([num, label]) => {
          const stepNum = Number(num);
          const active = currentStep === stepNum;
          const completed = currentStep > stepNum;
          return (
            <span
              key={label}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium ${
                active
                  ? "bg-[#202123] text-white"
                  : completed
                  ? "bg-[#67B54B]/15 text-[#3E7E26]"
                  : "bg-white text-[#737373] border border-[#DDDDDD]"
              }`}
            >
              <span>{stepNum}.</span>
              <span>{label}</span>
            </span>
          );
        })}
      </div>

      {/* Step 1 & 2: File Selection & Local Extraction */}
      <Card className="space-y-4">
        <div className="flex items-start gap-2.5 text-xs text-[#3E7E26]">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Privacy guarantee: PDF text extraction runs locally in your browser.
            Only selected, normalized records are saved.
          </span>
        </div>

        <label className="flex min-h-[144px] cursor-pointer flex-col items-center justify-center rounded-[20px] border border-dashed border-[#CCCCCC] bg-[#FAFAFA] px-5 py-7 text-center transition-colors active:bg-[#F2F2F2] hover:border-[#202123]">
          <FileUp className="h-8 w-8 text-[#171717]" />
          <span className="mt-2.5 text-sm font-semibold text-[#171717]">
            {selectedFile ? selectedFile.name : "Tap to select Google Pay PDF"}
          </span>
          <span className="mt-1 text-xs text-[#737373]">
            PDF up to 15 MB / 250 pages • INR statements
          </span>
          <input
            type="file"
            accept=".pdf,application/pdf"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                setSelectedFile(file);
                processFile(file);
              }
            }}
          />
        </label>

        {needsPassword && selectedFile && (
          <div className="space-y-3 rounded-2xl border border-[#DDDDDD] bg-[#F7F7F7] p-4">
            <div>
              <FieldLabel>
                <span className="inline-flex items-center gap-1">
                  <Lock className="h-3.5 w-3.5" /> PDF Password (stays local)
                </span>
              </FieldLabel>
              <Input
                type="password"
                value={pdfPassword}
                onChange={(e) => setPdfPassword(e.target.value)}
                placeholder="Enter PDF unlock password"
              />
            </div>
            <Button
              type="button"
              className="w-full sm:w-auto"
              onClick={() => processFile(selectedFile, pdfPassword)}
              disabled={extracting}
            >
              Unlock &amp; extract
            </Button>
          </div>
        )}

        {extracting && (
          <div className="space-y-2 rounded-2xl bg-[#F7F7F7] p-4">
            <p className="text-sm font-medium text-[#171717]">
              Extracting transactions locally...
            </p>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#DDDDDD]">
              <div className="h-full w-2/3 animate-pulse rounded-full bg-[#202123]" />
            </div>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-2xl border border-[#B84545]/30 bg-[#B84545]/10 px-4 py-3 text-sm text-[#962F2F]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {alreadyImportedNote && (
          <div className="rounded-2xl border border-[#DF9B52]/40 bg-[#DF9B52]/10 px-4 py-3 text-xs text-[#9C5B16]">
            {alreadyImportedNote}
          </div>
        )}

        {warnings.length > 0 && (
          <div className="rounded-2xl border border-[#DDDDDD] bg-[#F7F7F7] px-4 py-3 text-xs text-[#737373]">
            {warnings.slice(0, 3).map((w, i) => (
              <p key={i}>{w}</p>
            ))}
          </div>
        )}
      </Card>

      {/* Step 5: Import Results */}
      {commitSummary && (
        <Card className="space-y-4 border-[#67B54B]">
          <div className="flex items-center gap-2 text-[#3E7E26]">
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            <h2 className="text-base font-semibold">Import completed</h2>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-sm">
            <div>
              <span className="text-xs text-[#737373]">Imported</span>
              <p className="font-semibold tabular-nums">{commitSummary.imported_count}</p>
            </div>
            <div>
              <span className="text-xs text-[#737373]">Skipped</span>
              <p className="font-semibold tabular-nums">{commitSummary.skipped_count}</p>
            </div>
            <div>
              <span className="text-xs text-[#737373]">Linked</span>
              <p className="font-semibold tabular-nums">{commitSummary.linked_count}</p>
            </div>
            <div>
              <span className="text-xs text-[#737373]">Net impact</span>
              <p className="font-semibold tabular-nums">
                {formatPaiseToInr(commitSummary.net_impact_paise, { showSign: true })}
              </p>
            </div>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Link
              href="/dashboard"
              className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[#202123] px-5 text-xs font-medium text-white"
            >
              Back to dashboard
            </Link>
            <Link
              href="/transactions"
              className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#DDDDDD] bg-white px-5 text-xs font-medium text-[#171717]"
            >
              View activity
            </Link>
          </div>
        </Card>
      )}

      {/* Step 3: Mobile Review Cards */}
      {rows.length > 0 && (
        <>
          <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
            <Card className="p-3.5 sm:p-4">
              <span className="text-[11px] text-[#737373]">New to import</span>
              <p className="mt-1 text-xl font-semibold tabular-nums">
                {activeNewRows.length}
              </p>
            </Card>
            <Card className="p-3.5 sm:p-4">
              <span className="text-[11px] text-[#737373]">Duplicates</span>
              <p className="mt-1 text-xl font-semibold tabular-nums">
                {potentialDuplicates.length}
              </p>
            </Card>
            <Card className="p-3.5 sm:p-4">
              <span className="text-[11px] text-[#737373]">Need review</span>
              <p className="mt-1 text-xl font-semibold tabular-nums">
                {needingReview.length}
              </p>
            </Card>
            <Card className="p-3.5 sm:p-4">
              <span className="text-[11px] text-[#737373]">Skipped</span>
              <p className="mt-1 text-xl font-semibold tabular-nums">
                {skippedRows.length}
              </p>
            </Card>
          </div>

          <Card className="grid gap-3 sm:grid-cols-2">
            <div>
              <FieldLabel>Filter from date (IST)</FieldLabel>
              <Input
                type="date"
                value={filterStartDate}
                onChange={(e) => setFilterStartDate(e.target.value)}
              />
            </div>
            <div>
              <FieldLabel>Filter to date (IST)</FieldLabel>
              <Input
                type="date"
                value={filterEndDate}
                onChange={(e) => setFilterEndDate(e.target.value)}
              />
            </div>
          </Card>

          <div className="space-y-3">
            {visibleRows.map((row) => {
              const updateRow = (patch: Partial<PreviewRowState>) =>
                setRows((prev) =>
                  prev.map((item) =>
                    item.client_row_id === row.client_row_id
                      ? { ...item, ...patch }
                      : item
                  )
                );

              return (
                <Card key={row.client_row_id} className={row.skip ? "opacity-60" : ""}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="checkbox"
                          checked={!row.skip}
                          disabled={row.status !== "completed"}
                          onChange={(e) => updateRow({ skip: !e.target.checked })}
                          className="h-5 w-5 accent-[#202123]"
                          aria-label={`Include ${row.merchant}`}
                        />
                        <span className="truncate text-sm font-semibold">
                          {row.merchant}
                        </span>
                        <StatusPill
                          tone={
                            row.status !== "completed"
                              ? "error"
                              : row.duplicate.status === "exact_duplicate"
                              ? "warning"
                              : row.needs_review
                              ? "accent"
                              : "income"
                          }
                        >
                          {row.status !== "completed"
                            ? row.status
                            : row.duplicate.status !== "unique"
                            ? row.duplicate.status.replace(/_/g, " ")
                            : row.needs_review
                            ? "Review"
                            : "Ready"}
                        </StatusPill>
                        {row.is_before_opening_balance && (
                          <StatusPill tone="warning">Before opening date</StatusPill>
                        )}
                      </div>
                      <p className="text-xs text-[#737373]">
                        {formatIstDateTime(row.occurred_at)}
                        {row.external_reference ? ` • Ref ${row.external_reference}` : ""}
                      </p>
                      {row.duplicate.reason && (
                        <p className="text-xs text-[#9C5B16]">{row.duplicate.reason}</p>
                      )}
                      {row.review_reasons.length > 0 && (
                        <p className="text-xs text-[#445C9B]">
                          {row.review_reasons.join(" • ")}
                        </p>
                      )}
                    </div>

                    <span
                      className={`shrink-0 text-base font-semibold tabular-nums ${
                        row.direction === "credit" ? "text-[#3E7E26]" : "text-[#171717]"
                      }`}
                    >
                      {row.direction === "credit" ? "+" : "-"}
                      {formatPaiseToInr(row.amount_paise)}
                    </span>
                  </div>

                  {row.duplicate.status === "possible_manual_match" &&
                    row.duplicate.matched_transaction_id && (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#F7F7F7] px-3.5 py-2.5 text-xs">
                        <span>Matches an existing manual record</span>
                        <Button
                          type="button"
                          size="sm"
                          variant={row.link_transaction_id ? "primary" : "secondary"}
                          onClick={() =>
                            updateRow({
                              link_transaction_id: row.link_transaction_id
                                ? ""
                                : row.duplicate.matched_transaction_id!,
                              skip: false,
                            })
                          }
                        >
                          <Link2 className="h-3.5 w-3.5" />
                          <span>
                            {row.link_transaction_id
                              ? "Linked"
                              : "Link without double counting"}
                          </span>
                        </Button>
                      </div>
                    )}

                  {!row.skip && !row.link_transaction_id && row.status === "completed" && (
                    <div className="mt-3 grid gap-2.5 border-t border-[#EDEDED] pt-3 sm:grid-cols-2 lg:grid-cols-4">
                      <div>
                        <FieldLabel>Type</FieldLabel>
                        <Select
                          value={row.type}
                          onChange={(e) =>
                            updateRow({ type: e.target.value as TransactionType })
                          }
                        >
                          <option value="expense">Expense</option>
                          <option value="income">Income</option>
                          <option value="refund">Refund</option>
                          <option value="transfer">Transfer</option>
                        </Select>
                      </div>

                      <div>
                        <FieldLabel>Wallet</FieldLabel>
                        <Select
                          value={row.wallet_id}
                          onChange={(e) => updateRow({ wallet_id: e.target.value })}
                        >
                          {wallets.map((w) => (
                            <option key={w.wallet_id} value={w.wallet_id}>
                              {w.name}
                            </option>
                          ))}
                        </Select>
                      </div>

                      {row.type === "transfer" ? (
                        <div>
                          <FieldLabel>To wallet</FieldLabel>
                          <Select
                            value={row.destination_wallet_id}
                            onChange={(e) =>
                              updateRow({ destination_wallet_id: e.target.value })
                            }
                          >
                            {wallets.map((w) => (
                              <option key={w.wallet_id} value={w.wallet_id}>
                                {w.name}
                              </option>
                            ))}
                          </Select>
                        </div>
                      ) : (
                        <div>
                          <FieldLabel>Category</FieldLabel>
                          <Select
                            value={row.category_id}
                            onChange={(e) => updateRow({ category_id: e.target.value })}
                          >
                            {categories
                              .filter(
                                (c) =>
                                  c.type === (row.type === "income" ? "income" : "expense")
                              )
                              .map((c) => (
                                <option key={c.category_id} value={c.category_id}>
                                  {c.name}
                                </option>
                              ))}
                          </Select>
                        </div>
                      )}

                      <div>
                        <FieldLabel>Merchant</FieldLabel>
                        <Input
                          value={row.merchant}
                          onChange={(e) => updateRow({ merchant: e.target.value })}
                        />
                      </div>

                      <label className="sm:col-span-2 lg:col-span-4 flex min-h-[36px] items-center gap-2 text-xs text-[#737373]">
                        <input
                          type="checkbox"
                          checked={row.learn_merchant_rule}
                          onChange={(e) =>
                            updateRow({ learn_merchant_rule: e.target.checked })
                          }
                          className="h-4 w-4 accent-[#202123]"
                        />
                        <span>
                          Remember category for future &quot;{row.merchant}&quot; imports
                        </span>
                      </label>
                    </div>
                  )}
                </Card>
              );
            })}
          </div>

          <div className="sticky bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-20 rounded-full bg-[#EDEDED]/90 py-1 backdrop-blur-xs lg:static lg:bg-transparent lg:p-0 lg:flex lg:justify-end">
            <Button
              onClick={() => setConfirmSheetOpen(true)}
              size="lg"
              className="w-full lg:w-auto shadow-md lg:shadow-none"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>
                Review &amp; confirm ({activeNewRows.length + linkedRows.length})
              </span>
            </Button>
          </div>
        </>
      )}

      {/* Step 4: Confirm Import Bottom Sheet */}
      <BottomSheet
        open={confirmSheetOpen}
        onClose={() => setConfirmSheetOpen(false)}
        title="Confirm statement import"
        subtitle="Verify expected wallet impact before committing to Google Sheets."
        footer={
          <div className="flex gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setConfirmSheetOpen(false)}
              disabled={committing}
              className="flex-1"
            >
              Back
            </Button>
            <Button
              type="button"
              onClick={handleCommit}
              disabled={committing}
              className="flex-1"
            >
              {committing ? "Importing..." : "Commit import"}
            </Button>
          </div>
        }
      >
        <div className="space-y-3 text-sm">
          <div className="flex justify-between">
            <span className="text-[#737373]">New transactions</span>
            <span className="font-semibold tabular-nums">{activeNewRows.length}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#737373]">Linked to manual entries</span>
            <span className="font-semibold tabular-nums">{linkedRows.length}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#737373]">Total inflow</span>
            <span className="font-semibold text-[#3E7E26] tabular-nums">
              +{formatPaiseToInr(totalReceived)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#737373]">Total outflow</span>
            <span className="font-semibold tabular-nums">
              -{formatPaiseToInr(totalPaid)}
            </span>
          </div>
          <div className="flex justify-between border-t border-[#EDEDED] pt-3">
            <span className="font-medium text-[#171717]">Expected wallet impact</span>
            <span className="text-base font-semibold tabular-nums">
              {formatPaiseToInr(expectedNetMovement, { showSign: true })}
            </span>
          </div>
        </div>
      </BottomSheet>
    </div>
  );
}
