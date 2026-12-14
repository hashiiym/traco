import fs from "fs";
import path from "path";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { formatIstDateTime } from "@/lib/utils/dates";
import { formatPaiseToInr } from "@/lib/utils/money";
import type { PreparedStatementExport } from "./engine";

const COLOR_GRAPHITE = rgb(0x20 / 255, 0x21 / 255, 0x23 / 255);
const COLOR_TEXT = rgb(0x17 / 255, 0x17 / 255, 0x17 / 255);
const COLOR_MUTED = rgb(0x73 / 255, 0x73 / 255, 0x73 / 255);
const COLOR_BORDER = rgb(0xdd / 255, 0xdd / 255, 0xdd / 255);
const COLOR_SURFACE_ALT = rgb(0xf6 / 255, 0xf6 / 255, 0xf6 / 255);
const COLOR_GREEN = rgb(0x3e / 255, 0x7e / 255, 0x26 / 255);
const COLOR_BRAND_ACCENT = rgb(0x67 / 255, 0xb5 / 255, 0x4b / 255);
const COLOR_WHITE = rgb(1, 1, 1);

const PAGE_W = 595.28; // A4 width in pt
const PAGE_H = 841.89; // A4 height in pt
const MARGIN_X = 36;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const TOP_Y = PAGE_H - 40;
const BOTTOM_Y = 46;

function loadFontBytes(): { regular: Uint8Array; bold: Uint8Array } {
  const regularPath = path.join(
    process.cwd(),
    "node_modules",
    "dejavu-fonts-ttf",
    "ttf",
    "DejaVuSans.ttf"
  );
  const boldPath = path.join(
    process.cwd(),
    "node_modules",
    "dejavu-fonts-ttf",
    "ttf",
    "DejaVuSans-Bold.ttf"
  );
  return {
    regular: fs.readFileSync(/*turbopackIgnore: true*/ regularPath),
    bold: fs.readFileSync(/*turbopackIgnore: true*/ boldPath),
  };
}

function loadBrandLogoBytes(): Uint8Array | null {
  const primaryPath = path.join(process.cwd(), "public", "brand", "logo-light.png");
  if (fs.existsSync(/*turbopackIgnore: true*/ primaryPath)) {
    return fs.readFileSync(/*turbopackIgnore: true*/ primaryPath);
  }
  const fallbackPath = path.join(process.cwd(), "public", "brand", "app-icon.png");
  if (fs.existsSync(/*turbopackIgnore: true*/ fallbackPath)) {
    return fs.readFileSync(/*turbopackIgnore: true*/ fallbackPath);
  }
  return null;
}

function truncateTextToWidth(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number
): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (!cleaned) return "-";
  if (font.widthOfTextAtSize(cleaned, fontSize) <= maxWidth) {
    return cleaned;
  }
  let low = 0;
  let high = cleaned.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const candidate = `${cleaned.slice(0, mid)}...`;
    if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  return low > 0 ? `${cleaned.slice(0, low)}...` : "...";
}

function txTypeLabel(type: string): string {
  const map: Record<string, string> = {
    income: "Income",
    expense: "Expense",
    transfer: "Transfer",
    lend: "Lent",
    borrow: "Borrowed",
    repayment_received: "Repayment In",
    debt_repayment: "Debt Repaid",
    refund: "Refund",
    balance_adjustment: "Adjustment",
  };
  return map[type] ?? type;
}

export async function generateExportPdf(
  prepared: PreparedStatementExport
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);
  pdfDoc.setTitle("TRACO Financial Statement");
  pdfDoc.setAuthor("TRACO Personal Finance");
  pdfDoc.setSubject(prepared.periodLabel);

  const { regular: regBytes, bold: boldBytes } = loadFontBytes();
  const fontRegular = await pdfDoc.embedFont(regBytes);
  const fontBold = await pdfDoc.embedFont(boldBytes);

  const logoBytes = loadBrandLogoBytes();
  const logoImage = logoBytes ? await pdfDoc.embedPng(logoBytes) : null;

  const pages: PDFPage[] = [];
  let page = pdfDoc.addPage([PAGE_W, PAGE_H]);
  pages.push(page);
  let y = TOP_Y;

  const ensureSpace = (neededHeight: number, onNewPage?: () => void) => {
    if (y - neededHeight < BOTTOM_Y) {
      page = pdfDoc.addPage([PAGE_W, PAGE_H]);
      pages.push(page);
      y = TOP_Y;
      onNewPage?.();
    }
  };

  // --- Header Band ---
  if (logoImage) {
    const scaledHeight = 20;
    const scaledWidth = (logoImage.width / logoImage.height) * scaledHeight;
    page.drawImage(logoImage, {
      x: MARGIN_X,
      y: y - scaledHeight + 2,
      width: Math.min(130, scaledWidth),
      height: scaledHeight,
    });
  } else {
    page.drawText("TRACO", {
      x: MARGIN_X,
      y: y - 14,
      size: 16,
      font: fontBold,
      color: COLOR_GRAPHITE,
    });
  }

  const titleText = "Financial Activity Statement";
  const titleWidth = fontBold.widthOfTextAtSize(titleText, 14);
  page.drawText(titleText, {
    x: MARGIN_X + CONTENT_W - titleWidth,
    y: y - 12,
    size: 14,
    font: fontBold,
    color: COLOR_TEXT,
  });
  y -= 28;

  // Accent bar
  page.drawRectangle({
    x: MARGIN_X,
    y,
    width: 36,
    height: 2.5,
    color: COLOR_BRAND_ACCENT,
  });
  page.drawRectangle({
    x: MARGIN_X + 36,
    y,
    width: CONTENT_W - 36,
    height: 0.75,
    color: COLOR_BORDER,
  });
  y -= 16;

  // Metadata block
  const metaRows: Array<[string, string]> = [
    ["Account holder", prepared.userDisplayName || "Traco Owner"],
    ["Statement period", prepared.periodLabel],
    ["Generated (IST)", prepared.generatedAtIst],
    [
      "Report scope",
      prepared.isFilteredSubset
        ? `Filtered subset (${prepared.activeFilterLabels.join(" | ")})`
        : "Full account activity in selected period",
    ],
  ];

  for (const [label, value] of metaRows) {
    page.drawText(`${label}:`, {
      x: MARGIN_X,
      y,
      size: 8.5,
      font: fontBold,
      color: COLOR_MUTED,
    });
    page.drawText(truncateTextToWidth(value, fontRegular, 8.5, CONTENT_W - 105), {
      x: MARGIN_X + 100,
      y,
      size: 8.5,
      font: fontRegular,
      color: COLOR_TEXT,
    });
    y -= 13;
  }

  y -= 8;

  // --- Financial Summary Grid ---
  const s = prepared.summary;
  const boxW = (CONTENT_W - 16) / 3;
  const boxH = 44;

  const summaryBoxes: Array<{ label: string; value: string; sub: string; green?: boolean }> = [
    {
      label: "Total Income",
      value: formatPaiseToInr(s.total_income_paise),
      sub: `${s.posted_count} posted records`,
      green: true,
    },
    {
      label: "Net Expenses",
      value: formatPaiseToInr(s.net_expense_paise),
      sub:
        s.refund_offset_paise > 0
          ? `Refunds offset: ${formatPaiseToInr(s.refund_offset_paise)}`
          : `Gross: ${formatPaiseToInr(s.gross_expense_paise)}`,
    },
    {
      label: "Savings Contributions",
      value: formatPaiseToInr(s.net_savings_contribution_paise, { showSign: true }),
      sub: `In: ${formatPaiseToInr(s.savings_deposits_paise)} | Out: ${formatPaiseToInr(
        s.savings_withdrawals_paise
      )}`,
      green: s.net_savings_contribution_paise > 0,
    },
    {
      label: "Lending & Borrowing",
      value: `Lent ${formatPaiseToInr(s.lending_paise)}`,
      sub: `Borrowed: ${formatPaiseToInr(s.borrowing_paise)}`,
    },
    {
      label: "Debt Repayments",
      value: `In ${formatPaiseToInr(s.repayment_received_paise)}`,
      sub: `Paid: ${formatPaiseToInr(s.debt_repayment_paise)}`,
    },
    {
      label:
        s.opening_balance_paise !== null ? "Closing / Opening" : "Internal Transfers",
      value:
        s.closing_balance_paise !== null
          ? formatPaiseToInr(s.closing_balance_paise)
          : `${s.internal_transfer_count} transfers`,
      sub:
        s.opening_balance_paise !== null
          ? `Opening: ${formatPaiseToInr(s.opening_balance_paise)}`
          : `Volume: ${formatPaiseToInr(s.internal_transfer_volume_paise)}`,
    },
  ];

  for (let i = 0; i < summaryBoxes.length; i++) {
    const col = i % 3;
    if (i > 0 && col === 0) {
      y -= boxH + 8;
    }
    const bx = MARGIN_X + col * (boxW + 8);
    const by = y - boxH;
    const item = summaryBoxes[i]!;

    page.drawRectangle({
      x: bx,
      y: by,
      width: boxW,
      height: boxH,
      color: COLOR_SURFACE_ALT,
      borderColor: COLOR_BORDER,
      borderWidth: 0.75,
    });
    page.drawText(item.label, {
      x: bx + 8,
      y: y - 13,
      size: 7.5,
      font: fontBold,
      color: COLOR_MUTED,
    });
    page.drawText(truncateTextToWidth(item.value, fontBold, 10.5, boxW - 16), {
      x: bx + 8,
      y: y - 26,
      size: 10.5,
      font: fontBold,
      color: item.green ? COLOR_GREEN : COLOR_TEXT,
    });
    page.drawText(truncateTextToWidth(item.sub, fontRegular, 6.8, boxW - 16), {
      x: bx + 8,
      y: y - 37,
      size: 6.8,
      font: fontRegular,
      color: COLOR_MUTED,
    });
  }
  y -= boxH + 18;

  // --- Expense Category Breakdown ---
  if (prepared.categoryBreakdown.length > 0) {
    ensureSpace(48);
    page.drawText("Expense Category Breakdown (Net of Refunds)", {
      x: MARGIN_X,
      y,
      size: 10,
      font: fontBold,
      color: COLOR_TEXT,
    });
    y -= 14;

    const topCats = prepared.categoryBreakdown.slice(0, 12);
    for (const cat of topCats) {
      ensureSpace(15);
      page.drawText(truncateTextToWidth(cat.name, fontRegular, 8.2, 240), {
        x: MARGIN_X,
        y,
        size: 8.2,
        font: fontRegular,
        color: COLOR_TEXT,
      });
      const amtText = `${formatPaiseToInr(cat.amount_paise)} (${cat.percentage}%)`;
      const amtWidth = fontBold.widthOfTextAtSize(amtText, 8.2);
      page.drawText(amtText, {
        x: MARGIN_X + CONTENT_W - amtWidth,
        y,
        size: 8.2,
        font: fontBold,
        color: COLOR_TEXT,
      });
      y -= 5;
      page.drawRectangle({
        x: MARGIN_X,
        y,
        width: CONTENT_W,
        height: 2,
        color: COLOR_SURFACE_ALT,
      });
      page.drawRectangle({
        x: MARGIN_X,
        y,
        width: Math.max(2, (CONTENT_W * Math.min(100, cat.percentage)) / 100),
        height: 2,
        color: COLOR_GRAPHITE,
      });
      y -= 11;
    }
    y -= 8;
  }

  // --- Transaction Activity Table ---
  const drawTableHeader = () => {
    page.drawRectangle({
      x: MARGIN_X,
      y: y - 18,
      width: CONTENT_W,
      height: 18,
      color: COLOR_GRAPHITE,
    });
    const cols: Array<{ label: string; x: number; alignRight?: boolean }> = [
      { label: "Date (IST)", x: MARGIN_X + 6 },
      { label: "Merchant / Details", x: MARGIN_X + 94 },
      { label: "Type / Category", x: MARGIN_X + 252 },
      { label: "Wallet & Method", x: MARGIN_X + 356 },
      { label: "Amount (INR)", x: MARGIN_X + CONTENT_W - 6, alignRight: true },
    ];
    for (const col of cols) {
      const drawX = col.alignRight
        ? col.x - fontBold.widthOfTextAtSize(col.label, 7.5)
        : col.x;
      page.drawText(col.label, {
        x: drawX,
        y: y - 12,
        size: 7.5,
        font: fontBold,
        color: COLOR_WHITE,
      });
    }
    y -= 20;
  };

  ensureSpace(50);
  page.drawText(
    `Transaction Activity (${prepared.transactions.length} matching ${
      prepared.transactions.length === 1 ? "entry" : "entries"
    })`,
    {
      x: MARGIN_X,
      y,
      size: 10,
      font: fontBold,
      color: COLOR_TEXT,
    }
  );
  y -= 10;
  drawTableHeader();

  if (prepared.transactions.length === 0) {
    ensureSpace(28);
    page.drawText("No transactions match the selected date range and filters.", {
      x: MARGIN_X + 6,
      y: y - 14,
      size: 8.5,
      font: fontRegular,
      color: COLOR_MUTED,
    });
    y -= 24;
  } else {
    const rowH = 19;
    prepared.transactions.forEach((tx, index) => {
      ensureSpace(rowH + 4, () => {
        drawTableHeader();
      });

      if (index % 2 === 1) {
        page.drawRectangle({
          x: MARGIN_X,
          y: y - rowH + 3,
          width: CONTENT_W,
          height: rowH,
          color: COLOR_SURFACE_ALT,
        });
      }

      const rowY = y - 11;
      const dateStr = formatIstDateTime(tx.occurred_at);
      const contactName = prepared.contactMap.get(tx.contact_id) ?? "";
      const titleStr =
        tx.merchant ||
        contactName ||
        tx.note ||
        txTypeLabel(tx.type);
      const isVoidedRow = tx.status === "voided" || Boolean(tx.reversal_of);
      const detailsLabel = isVoidedRow
        ? `[${tx.reversal_of ? "Reversal" : "Undone"}] ${titleStr}`
        : titleStr;

      const catName = prepared.categoryMap.get(tx.category_id) ?? "";
      const typeCatStr = catName ? `${txTypeLabel(tx.type)} · ${catName}` : txTypeLabel(tx.type);

      const srcWallet = prepared.walletMap.get(tx.source_wallet_id) ?? "";
      const dstWallet = prepared.walletMap.get(tx.destination_wallet_id) ?? "";
      const walletText =
        srcWallet && dstWallet
          ? `${srcWallet} -> ${dstWallet}`
          : srcWallet || dstWallet || tx.payment_method;

      const amtPrefix =
        tx.type === "income" ||
        tx.type === "borrow" ||
        tx.type === "repayment_received" ||
        tx.type === "refund"
          ? "+"
          : tx.type === "expense" || tx.type === "lend" || tx.type === "debt_repayment"
          ? "-"
          : "";
      const amtText = `${amtPrefix}${formatPaiseToInr(tx.amount_paise)}`;

      page.drawText(truncateTextToWidth(dateStr, fontRegular, 7.2, 84), {
        x: MARGIN_X + 6,
        y: rowY,
        size: 7.2,
        font: fontRegular,
        color: COLOR_MUTED,
      });
      page.drawText(truncateTextToWidth(detailsLabel, fontBold, 7.6, 152), {
        x: MARGIN_X + 94,
        y: rowY,
        size: 7.6,
        font: isVoidedRow ? fontRegular : fontBold,
        color: isVoidedRow ? COLOR_MUTED : COLOR_TEXT,
      });
      page.drawText(truncateTextToWidth(typeCatStr, fontRegular, 7.4, 98), {
        x: MARGIN_X + 252,
        y: rowY,
        size: 7.4,
        font: fontRegular,
        color: COLOR_TEXT,
      });
      page.drawText(truncateTextToWidth(walletText, fontRegular, 7.4, 96), {
        x: MARGIN_X + 356,
        y: rowY,
        size: 7.4,
        font: fontRegular,
        color: COLOR_MUTED,
      });

      const amtWidth = fontBold.widthOfTextAtSize(amtText, 7.8);
      page.drawText(amtText, {
        x: MARGIN_X + CONTENT_W - 6 - amtWidth,
        y: rowY,
        size: 7.8,
        font: fontBold,
        color:
          amtPrefix === "+" && !isVoidedRow
            ? COLOR_GREEN
            : isVoidedRow
            ? COLOR_MUTED
            : COLOR_TEXT,
      });

      y -= rowH;
    });
  }

  // --- Footers with Page X of Y on all pages ---
  const totalPages = pages.length;
  for (let idx = 0; idx < totalPages; idx++) {
    const p = pages[idx]!;
    p.drawRectangle({
      x: MARGIN_X,
      y: 30,
      width: CONTENT_W,
      height: 0.5,
      color: COLOR_BORDER,
    });
    p.drawText("TRACO · Money, made clear. Generated locally without third-party PDF uploads.", {
      x: MARGIN_X,
      y: 18,
      size: 7,
      font: fontRegular,
      color: COLOR_MUTED,
    });
    const pageLabel = `Page ${idx + 1} of ${totalPages}`;
    const labelW = fontBold.widthOfTextAtSize(pageLabel, 7.2);
    p.drawText(pageLabel, {
      x: MARGIN_X + CONTENT_W - labelW,
      y: 18,
      size: 7.2,
      font: fontBold,
      color: COLOR_MUTED,
    });
  }

  return pdfDoc.save();
}
