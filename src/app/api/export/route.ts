import { NextRequest, NextResponse } from "next/server";
import { isDisplayableTransaction } from "@/domain/finance/engine";
import { getAuthenticatedContext } from "@/lib/auth/session";
import { enforceApiRateLimit, handleApiError } from "@/lib/security/api-utils";
import { toSafeCsvCell } from "@/lib/security/sanitize";
import { formatIstDateTime } from "@/lib/utils/dates";
import { formatPaiseForInput } from "@/lib/utils/money";

export async function GET(req: NextRequest) {
  try {
    const { user, service } = await getAuthenticatedContext();
    enforceApiRateLimit(req, `export:${user.user_id}`);

    const snapshot = await service.getSnapshot();
    const walletMap = new Map(
      snapshot.wallets
        .filter((w) => w.user_id === user.user_id)
        .map((w) => [w.wallet_id, w.name])
    );
    const categoryMap = new Map(
      snapshot.categories
        .filter((c) => c.user_id === user.user_id)
        .map((c) => [c.category_id, c.name])
    );
    const contactMap = new Map(
      snapshot.contacts
        .filter((c) => c.user_id === user.user_id)
        .map((c) => [c.contact_id, c.name])
    );

    const headers = [
      "Transaction ID",
      "Date (IST)",
      "Type",
      "Amount (INR)",
      "Source Wallet",
      "Destination Wallet",
      "Category",
      "Person",
      "Merchant",
      "Payment Method",
      "Note",
      "Source",
      "External Reference",
      "Status",
    ];

    const rows = snapshot.transactions
      .filter((t) => t.user_id === user.user_id && isDisplayableTransaction(t))
      .sort((a, b) => Date.parse(b.occurred_at) - Date.parse(a.occurred_at))
      .map((t) =>
        [
          t.transaction_id,
          formatIstDateTime(t.occurred_at),
          t.type,
          formatPaiseForInput(t.amount_paise),
          walletMap.get(t.source_wallet_id) ?? "",
          walletMap.get(t.destination_wallet_id) ?? "",
          categoryMap.get(t.category_id) ?? "",
          contactMap.get(t.contact_id) ?? "",
          t.merchant,
          t.payment_method,
          t.note,
          t.source,
          t.external_reference,
          t.status,
        ]
          .map(toSafeCsvCell)
          .join(",")
      );

    const csv = [headers.map(toSafeCsvCell).join(","), ...rows].join("\r\n");

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="traco-ledger-export.csv"`,
        "Cache-Control": "private, no-store, max-age=0",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
