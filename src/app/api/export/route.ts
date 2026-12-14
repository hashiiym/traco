import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  ExportValidationError,
  generateExportCsv,
  prepareTransactionExport,
} from "@/domain/export/engine";
import { generateExportPdf } from "@/domain/export/pdf";
import {
  PaymentMethodSchema,
  TransactionTypeSchema,
} from "@/domain/validation/schemas";
import { getAuthenticatedContext } from "@/lib/auth/session";
import { enforceApiRateLimit, handleApiError, privateJson } from "@/lib/security/api-utils";
import type { ExportDatePreset } from "@/lib/utils/dates";
import type { PaymentMethod, TransactionSource, TransactionType } from "@/types/domain";

const PresetSchema = z.enum([
  "today",
  "last_7_days",
  "last_30_days",
  "this_month",
  "previous_month",
  "this_year",
  "all_time",
  "custom",
]);

const SourceSchema = z.enum(["manual", "pdf_import", "reconciliation"]);
const StatusSchema = z.enum(["all", "posted", "voided"]);

export async function GET(req: NextRequest) {
  try {
    const { user, service } = await getAuthenticatedContext();
    enforceApiRateLimit(req, `export:${user.user_id}`);

    const sp = req.nextUrl.searchParams;
    const rawFormat = sp.get("format") ?? "csv";
    if (rawFormat !== "csv" && rawFormat !== "pdf") {
      return privateJson({ error: "format must be csv or pdf" }, 400);
    }

    const rawPreset = sp.get("preset") ?? "";
    let preset: ExportDatePreset | undefined;
    if (rawPreset) {
      const pRes = PresetSchema.safeParse(rawPreset);
      if (!pRes.success) {
        return privateJson({ error: "Invalid export date preset" }, 400);
      }
      preset = pRes.data;
    }

    const rawType = sp.get("type") ?? "";
    let type: TransactionType | "" = "";
    if (rawType) {
      const tRes = TransactionTypeSchema.safeParse(rawType);
      if (!tRes.success) {
        return privateJson({ error: "Invalid transaction type filter" }, 400);
      }
      type = tRes.data;
    }

    const rawMethod = sp.get("paymentMethod") ?? "";
    let paymentMethod: PaymentMethod | "" = "";
    if (rawMethod) {
      const mRes = PaymentMethodSchema.safeParse(rawMethod);
      if (!mRes.success) {
        return privateJson({ error: "Invalid payment method filter" }, 400);
      }
      paymentMethod = mRes.data;
    }

    const rawSource = sp.get("source") ?? "";
    let source: TransactionSource | "" = "";
    if (rawSource) {
      const sRes = SourceSchema.safeParse(rawSource);
      if (!sRes.success) {
        return privateJson({ error: "Invalid transaction source filter" }, 400);
      }
      source = sRes.data;
    }

    const rawStatus = sp.get("status") ?? "all";
    const statusRes = StatusSchema.safeParse(rawStatus);
    if (!statusRes.success) {
      return privateJson({ error: "Invalid status filter" }, 400);
    }

    const snapshot = await service.getSnapshot();

    const prepared = prepareTransactionExport({
      snapshot,
      userId: user.user_id,
      userDisplayName: user.display_name,
      input: {
        format: rawFormat,
        preset,
        startDate: sp.get("startDate") ?? "",
        endDate: sp.get("endDate") ?? "",
        startUtc: sp.get("start") ?? "",
        endUtc: sp.get("end") ?? "",
        walletId: sp.get("walletId") ?? "",
        categoryId: sp.get("categoryId") ?? "",
        type,
        paymentMethod,
        contactId: sp.get("contactId") ?? "",
        source,
        q: sp.get("q") ?? "",
        status: statusRes.data,
        includeVoided: sp.get("includeVoided") === "true",
        hasExplicitParams: Array.from(sp.keys()).length > 0,
      },
    });

    if (prepared.format === "pdf") {
      const pdfBytes = await generateExportPdf(prepared);
      return new NextResponse(Buffer.from(pdfBytes), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${prepared.filename}"`,
          "Cache-Control": "private, no-store, max-age=0",
        },
      });
    }

    const csv = generateExportCsv(prepared);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${prepared.filename}"`,
        "Cache-Control": "private, no-store, max-age=0",
      },
    });
  } catch (err) {
    if (err instanceof ExportValidationError) {
      return privateJson({ error: err.message, code: "VALIDATION_ERROR" }, 400);
    }
    return handleApiError(err);
  }
}
