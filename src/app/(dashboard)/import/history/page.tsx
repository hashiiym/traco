"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, FileUp, RotateCcw } from "lucide-react";
import {
  Button,
  Card,
  EmptyState,
  SkeletonCard,
  StatusPill,
} from "@/components/ui/primitives";
import { ConfirmDialog, useToast } from "@/components/ui/mobile-overlays";
import { apiFetch, newOperationId } from "@/lib/utils/api-client";
import { formatIstDate, formatIstDateTime } from "@/lib/utils/dates";
import type { ImportBatchRecord } from "@/types/domain";

export default function ImportHistoryPage() {
  const queryClient = useQueryClient();
  const [reversingId, setReversingId] = useState<string | null>(null);
  const [confirmBatchId, setConfirmBatchId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { showToast } = useToast();

  const { data, isLoading } = useQuery({
    queryKey: ["imports"],
    queryFn: () => apiFetch<{ batches: ImportBatchRecord[] }>("/api/imports"),
  });

  async function handleReverse(batchId: string) {
    setError(null);
    setReversingId(batchId);
    try {
      await apiFetch(`/api/imports/${batchId}/reverse`, {
        method: "POST",
        body: JSON.stringify({ operation_id: newOperationId() }),
      });
      showToast("Import batch reversed", "success");
      setConfirmBatchId(null);
      await queryClient.invalidateQueries();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reverse batch");
    } finally {
      setReversingId(null);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/import"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-[#DDDDDD] bg-white"
            aria-label="Back to import"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Import history</h1>
            <p className="text-xs text-[#737373]">
              Batch metadata only. Original PDF files are never stored.
            </p>
          </div>
        </div>

        <Link
          href="/import"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#202123] px-5 text-xs font-medium text-white"
        >
          <FileUp className="h-4 w-4" />
          <span>New import</span>
        </Link>
      </header>

      {error && (
        <div className="rounded-2xl border border-[#B84545]/30 bg-[#B84545]/10 px-4 py-3 text-sm text-[#962F2F]">
          {error}
        </div>
      )}

      {isLoading ? (
        <SkeletonCard className="h-48" />
      ) : !data || data.batches.length === 0 ? (
        <EmptyState
          icon={<FileUp className="h-6 w-6" />}
          title="No PDF imports yet"
          description="Import a Google Pay PDF statement to reduce manual entry."
          action={
            <Link
              href="/import"
              className="inline-flex min-h-[44px] items-center rounded-full bg-[#202123] px-5 text-sm font-medium text-white"
            >
              Import statement
            </Link>
          }
        />
      ) : (
        <div className="space-y-3">
          {data.batches.map((batch) => (
            <Card key={batch.batch_id} className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold">
                    {formatIstDate(batch.period_start)} – {formatIstDate(batch.period_end)}
                  </span>
                  <StatusPill tone={batch.status === "committed" ? "income" : "neutral"}>
                    {batch.status}
                  </StatusPill>
                </div>
                <p className="mt-1 text-xs text-[#737373]">
                  Imported: {batch.imported_count} • Skipped: {batch.skipped_count} •{" "}
                  Parser: {batch.parser_version} • {formatIstDateTime(batch.created_at)}
                </p>
              </div>

              {batch.status === "committed" && (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={reversingId === batch.batch_id}
                  onClick={() => setConfirmBatchId(batch.batch_id)}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>
                    {reversingId === batch.batch_id ? "Reversing..." : "Reverse batch"}
                  </span>
                </Button>
              )}
            </Card>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmBatchId)}
        onClose={() => setConfirmBatchId(null)}
        onConfirm={() => {
          if (confirmBatchId) handleReverse(confirmBatchId);
        }}
        title="Reverse this import batch?"
        description="Eligible imported transactions from this batch will be voided and wallet balances recalculated. Linked manual records and debts with settlements remain protected."
        confirmLabel="Reverse batch"
        loading={Boolean(reversingId)}
      />
    </div>
  );
}
