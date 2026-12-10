"use client";

import { parseGooglePayStatementLines, type StatementParseResult } from "./parser";

export const PDF_MAX_BYTES = 15 * 1024 * 1024; // 15 MB
export const PDF_MAX_PAGES = 250;

export class PdfPasswordRequiredError extends Error {
  constructor(message = "This PDF is password-protected.") {
    super(message);
    this.name = "PdfPasswordRequiredError";
  }
}

export async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  const hashBuffer = await crypto.subtle.digest("SHA-256", buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Extracts text lines locally in the browser using PDF.js.
 * Never uploads the PDF, never sends passwords or raw PDF text over the network,
 * and clears temporary buffers after extraction.
 */
export async function extractAndParseGooglePayPdf(
  file: File,
  password?: string
): Promise<{
  file_fingerprint: string;
  parsed: StatementParseResult;
}> {
  if (file.type && file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
    throw new Error("Only PDF files are supported.");
  }
  if (file.size === 0) {
    throw new Error("The selected PDF file is empty.");
  }
  if (file.size > PDF_MAX_BYTES) {
    throw new Error("PDF exceeds the 15 MB limit.");
  }

  let arrayBuffer: ArrayBuffer | null = await file.arrayBuffer();
  try {
    const headerBytes = new Uint8Array(arrayBuffer.slice(0, 5));
    const header = String.fromCharCode(...headerBytes);
    if (header !== "%PDF-") {
      throw new Error("Invalid PDF file signature.");
    }

    const fingerprint = await computeSha256Hex(arrayBuffer);
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(arrayBuffer),
      password,
    });

    let pdfDoc: Awaited<typeof loadingTask.promise>;
    try {
      pdfDoc = await loadingTask.promise;
    } catch (err: unknown) {
      const name = err && typeof err === "object" && "name" in err ? String(err.name) : "";
      const msg = err instanceof Error ? err.message : "";
      if (name === "PasswordException" || /password/i.test(msg)) {
        throw new PdfPasswordRequiredError(
          password
            ? "Incorrect PDF password. Please try again."
            : "This PDF is password-protected. Enter the password locally to unlock it."
        );
      }
      throw new Error("Unable to open this PDF statement.");
    }

    try {
      if (pdfDoc.numPages > PDF_MAX_PAGES) {
        throw new Error(`PDF has ${pdfDoc.numPages} pages, exceeding the ${PDF_MAX_PAGES}-page limit.`);
      }

      const allLines: string[] = [];

      for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
        const page = await pdfDoc.getPage(pageNum);
        const textContent = await page.getTextContent();
        const lineBuckets = new Map<number, Array<{ x: number; text: string }>>();

        for (const item of textContent.items) {
          if (!("str" in item) || !item.str.trim()) continue;
          const transform = item.transform as number[];
          const x = transform[4] ?? 0;
          const y = Math.round((transform[5] ?? 0) / 3) * 3; // Group items within ~3pt vertically
          const bucket = lineBuckets.get(y) ?? [];
          bucket.push({ x, text: item.str });
          lineBuckets.set(y, bucket);
        }

        const sortedYs = Array.from(lineBuckets.keys()).sort((a, b) => b - a);
        for (const y of sortedYs) {
          const items = lineBuckets.get(y) ?? [];
          items.sort((a, b) => a.x - b.x);
          const line = items.map((i) => i.text).join(" ").replace(/\s+/g, " ").trim();
          if (line) allLines.push(line);
        }

        page.cleanup();
      }

      if (allLines.length === 0) {
        throw new Error(
          "This PDF appears to be scanned or image-only with no extractable text. Please use a digital Google Pay PDF statement or add entries manually."
        );
      }

      const parsed = parseGooglePayStatementLines(allLines);
      return {
        file_fingerprint: fingerprint,
        parsed,
      };
    } finally {
      await pdfDoc.cleanup();
      await loadingTask.destroy();
    }
  } finally {
    // Drop buffer reference immediately after local processing
    arrayBuffer = null;
  }
}
