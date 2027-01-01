import fs from "fs/promises";
import path from "path";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, PDFFont, rgb, StandardFonts } from "pdf-lib";
import QRCode from "qrcode";

export interface CertificatePayload {
  certificateId: string;
  certificateType?: "AUTHOR" | "REVIEWER" | "EDITOR";
  journalTitle: string;
  issnOnline: string;
  issnPrint: string;
  authorName: string;
  authorDesignation: string;
  authorInstitution: string;
  articleTitle: string;
  volumeNumber: number;
  issueNumber: number;
  periodLabel: string;
  paperId: string;
  registrationId: string | null;
  doi: string | null;
  publishedAt: Date;
  verificationUrl: string;
}

/**
 * Signatories printed at the bottom of every certificate (left to right).
 * Edit a designation here and all certificates (old and new) update, because
 * PDFs are rendered on demand.
 */
export const CERTIFICATE_SIGNATORIES: { name: string; designation: string }[] = [
  { name: "Dr. Sanket Lodha", designation: "Editor-in-Chief, Zeel Journal" },
];

export function formatSequentialCertificateNumber(
  year: number,
  seq: number
): string {
  return `CERT-${year}-${String(seq).padStart(5, "0")}`;
}

export function deriveCertificateId(paperId: string): string {
  const match = paperId.match(/(\d{4})-(\d+)/);
  if (match) {
    return `CERT-${match[1]}-${match[2].padStart(5, "0")}`;
  }
  return `CERT-${new Date().getFullYear()}-${paperId.replace(/[^A-Z0-9]/gi, "")}`;
}

async function tryLoadFont(fileName: string): Promise<Uint8Array | null> {
  try {
    const fontPath = path.join(process.cwd(), "public", "fonts", fileName);
    const bytes = await fs.readFile(fontPath);
    return new Uint8Array(bytes);
  } catch {
    return null;
  }
}

function containsDevanagari(text: string): boolean {
  return /[\u0900-\u097F]/.test(text);
}

function wrapLines(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    let width = 0;
    try {
      width = font.widthOfTextAtSize(candidate, fontSize);
    } catch {
      width = candidate.length * fontSize * 0.55;
    }

    if (width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export async function generatePublicationCertificatePdf(
  data: CertificatePayload
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);

  // Match the 1024x682 template aspect ratio cleanly at A4 landscape width.
  const page = pdfDoc.addPage([841.89, 560.71]);
  const { width, height } = page.getSize();

  const isAuthor = (data.certificateType ?? "AUTHOR") === "AUTHOR";
  const artwork = await fs.readFile(
    path.join(process.cwd(), "public", "certificate-templates", isAuthor ? "author.jpg" : "reviewer.jpg")
  );
  page.drawImage(await pdfDoc.embedJpg(artwork), { x: 0, y: 0, width, height });

  const devanagariBytes = await tryLoadFont("NotoSansDevanagari-Regular.ttf");
  const devanagari = devanagariBytes ? await pdfDoc.embedFont(devanagariBytes) : null;
  const serif = await pdfDoc.embedFont(StandardFonts.TimesRoman);
  const bold = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);

  const darkGreen = rgb(16 / 255, 45 / 255, 34 / 255);

  // Positions are in pixels of the 1024 x 682 design, measured from the top.
  const S = width / 1024;
  const cover = (left: number, top: number, w: number, h: number, color: ReturnType<typeof rgb>) =>
    page.drawRectangle({
      x: left * S,
      y: height - (top + h) * S,
      width: w * S,
      height: h * S,
      color,
    });

  const draw = (
    raw: string,
    cx: number,
    top: number,
    size: number,
    font: PDFFont = serif,
    color = darkGreen,
    maxWidth = 700
  ) => {
    let text = raw;
    let used = font;
    if (containsDevanagari(raw) && devanagari) used = devanagari;
    try {
      used.widthOfTextAtSize(text, 10);
    } catch {
      text = raw.replace(/[^\x20-\x7E]/g, "?");
      used = font;
    }
    let pt = size * S;
    const measured = used.widthOfTextAtSize(text, pt);
    if (measured > maxWidth * S) pt *= (maxWidth * S) / measured;
    page.drawText(text, {
      x: cx * S - used.widthOfTextAtSize(text, pt) / 2,
      y: height - top * S,
      size: pt,
      font: used,
      color,
    });
  };

  const date = data.publishedAt.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const titleLines = wrapLines(`"${data.articleTitle}"`, bold, 17 * S, 690 * S).slice(0, 2);
  const qr = await pdfDoc.embedPng(
    await QRCode.toBuffer(data.verificationUrl, { type: "png", width: 200, margin: 1 })
  );
  const drawQr = (left: number, top: number, size: number) =>
    page.drawImage(qr, {
      x: left * S,
      y: height - (top + size) * S,
      width: size * S,
      height: size * S,
    });

  if (isAuthor) {
    // 1. {{AUTHOR_NAME}}
    cover(240, 268, 544, 52, rgb(254 / 255, 252 / 255, 253 / 255));
    draw(data.authorName, 512, 308, 36, bold, darkGreen, 620);

    // 2. "{{PAPER_TITLE}}"
    cover(145, 418, 734, 48, rgb(254 / 255, 246 / 255, 225 / 255));
    if (titleLines.length === 1) {
      draw(titleLines[0], 512, 448, 17, bold, darkGreen, 700);
    } else {
      titleLines.forEach((line, i) => draw(line, 512, 438 + i * 20, 15.5, bold, darkGreen, 700));
    }

    // 3. Volume, Issue, Paper ID, Date
    cover(100, 486, 824, 28, rgb(254 / 255, 252 / 255, 253 / 255));
    draw(
      `Volume ${data.volumeNumber}, Issue ${data.issueNumber} (${data.periodLabel})  |  Paper ID: ${data.paperId}  |  ${date}`,
      512,
      506,
      13.5,
      bold,
      darkGreen,
      800
    );

    // 4. {{CERTIFICATE_ID}}
    cover(202, 588, 208, 30, rgb(254 / 255, 249 / 255, 230 / 255));
    draw(data.certificateId, 306, 610, 14, bold, darkGreen, 196);

    // Verification QR in bottom-left margin
    drawQr(56, 548, 64);
  } else {
    // 1. {{REVIEWER_NAME}}
    cover(270, 272, 484, 50, rgb(254 / 255, 253 / 255, 251 / 255));
    draw(data.authorName, 512, 306, 32, bold, darkGreen, 460);

    // 2. {{CERTIFICATE_ID}}
    cover(220, 554, 216, 28, rgb(252 / 255, 248 / 255, 237 / 255));
    draw(data.certificateId, 328, 574, 14, bold, darkGreen, 200);

    // Verification QR in bottom-right margin
    drawQr(885, 535, 68);
  }

  return pdfDoc.save();
}
