import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

export interface CopyrightFormTemplateData {
  journalTitle: string;
  paperId: string;
  registrationId: string;
  title: string;
  authors: {
    authorOrder: number;
    isCorresponding: boolean;
    fullName: string;
    designation: string;
    institution: string;
    email: string;
  }[];
  contactEmail: string;
}

function wrapText(text: string, maxChars: number): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ");
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += " " + word;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export async function generateCopyrightFormPdf(
  data: CopyrightFormTemplateData
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 595.28; // A4
  const pageHeight = 841.89;
  const margin = 48;
  const navy = rgb(0.06, 0.16, 0.26);
  const slate = rgb(0.25, 0.3, 0.38);
  const muted = rgb(0.45, 0.5, 0.58);
  const gold = rgb(0.78, 0.54, 0.12);

  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  const ensureSpace = (needed: number) => {
    if (y - needed < margin + 30) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
    }
  };

  // Header
  page.drawRectangle({
    x: 0,
    y: pageHeight - 88,
    width: pageWidth,
    height: 88,
    color: navy,
  });
  page.drawRectangle({
    x: 0,
    y: pageHeight - 92,
    width: pageWidth,
    height: 4,
    color: gold,
  });

  page.drawText(data.journalTitle.toUpperCase(), {
    x: margin,
    y: pageHeight - 36,
    size: 13,
    font: bold,
    color: rgb(1, 1, 1),
  });
  page.drawText("COPYRIGHT TRANSFER & AUTHOR CONSENT FORM", {
    x: margin,
    y: pageHeight - 58,
    size: 11,
    font: bold,
    color: rgb(0.98, 0.84, 0.45),
  });
  page.drawText(`Paper ID: ${data.paperId}   |   Registration ID: ${data.registrationId}`, {
    x: margin,
    y: pageHeight - 75,
    size: 9,
    font,
    color: rgb(0.85, 0.9, 0.95),
  });

  y = pageHeight - 116;

  // Manuscript Info
  page.drawText("1. MANUSCRIPT DETAILS", {
    x: margin,
    y,
    size: 11,
    font: bold,
    color: navy,
  });
  y -= 18;

  const titleLines = wrapText(`Manuscript Title: ${data.title}`, 82);
  for (const line of titleLines) {
    ensureSpace(16);
    page.drawText(line, { x: margin, y, size: 10, font: bold, color: slate });
    y -= 14;
  }
  y -= 4;

  const corr = data.authors.find((a) => a.isCorresponding) ?? data.authors[0];
  if (corr) {
    page.drawText(
      `Corresponding Author: ${corr.fullName} (${corr.email})`,
      { x: margin, y, size: 9.5, font, color: slate }
    );
    y -= 14;
  }
  page.drawText(
    `All Authors: ${data.authors.map((a) => a.fullName).join(", ")}`,
    { x: margin, y, size: 9.5, font, color: slate }
  );
  y -= 22;

  // Declarations
  const sections: { heading: string; body: string }[] = [
    {
      heading: "2. COPYRIGHT TRANSFER DECLARATION",
      body: `The undersigned author(s) hereby transfer(s) and assign(s) to ${data.journalTitle} all rights, title, and interest in the copyright of the above-referenced manuscript, effective upon acceptance for publication, including the right to publish, reproduce, distribute, and archive the article in print and electronic formats.`,
    },
    {
      heading: "3. ORIGINALITY & ETHICS DECLARATION",
      body: "The author(s) warrant that the manuscript is original, has not been previously published in whole or in part, is not under consideration by any other journal, and does not infringe upon any existing copyright, trademark, or third-party rights. All sources and AI-assisted tools (if any) have been properly disclosed.",
    },
    {
      heading: "4. PUBLICATION PERMISSION & AUTHOR CONSENT",
      body: "Each listed author has reviewed and approved the final version of the manuscript, consents to its publication in the journal, and agrees to the authorship order. Where applicable, the corresponding author confirms they are authorized to sign on behalf of all co-authors.",
    },
  ];

  for (const sec of sections) {
    ensureSpace(70);
    page.drawText(sec.heading, { x: margin, y, size: 10.5, font: bold, color: navy });
    y -= 15;
    for (const line of wrapText(sec.body, 88)) {
      ensureSpace(15);
      page.drawText(line, { x: margin, y, size: 9.5, font, color: slate });
      y -= 13.5;
    }
    y -= 10;
  }

  // Signatures
  ensureSpace(90);
  page.drawText("5. AUTHOR SIGNATURES", {
    x: margin,
    y,
    size: 10.5,
    font: bold,
    color: navy,
  });
  y -= 18;

  for (const author of data.authors) {
    ensureSpace(44);
    page.drawText(
      `${author.authorOrder}. ${author.fullName}${author.isCorresponding ? " (Corresponding Author)" : ""} — ${author.institution}`,
      { x: margin, y, size: 9.5, font: bold, color: slate }
    );
    y -= 20;
    page.drawText("Signature: ______________________________________     Date: ___________________", {
      x: margin + 12,
      y,
      size: 9.5,
      font,
      color: muted,
    });
    y -= 22;
  }

  ensureSpace(30);
  page.drawText(
    `After signing, please upload the scanned PDF in your Author Dashboard. Queries: ${data.contactEmail}`,
    { x: margin, y: margin + 6, size: 8.5, font, color: muted }
  );

  return pdfDoc.save();
}
