import JSZip from "jszip";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { durationMs, formatDuration, formatIST, istDate } from "@/lib/visits/time";

export type ReportData = {
  generatedAt: string;
  visit: {
    ref: string;
    recordedBy: string;
    checkInAt: string;
    checkOutAt: string | null;
    submittedAt: string | null;
  };
  school: {
    name: string;
    udise: string;
    category: string | null;
    district: string;
    block: string;
    cluster: string;
    distanceText: string | null;
    locationLabel: string | null;
    mapUrl: string | null;
    profileUrl: string | null;
    brte: { name: string; phone: string } | null;
    hm: { name: string | null; phone: string | null };
    teachers: { name: string; phone: string | null }[];
  };
  vallamai: {
    optionLabel: string | null;
    listVersion: string | null;
    approvedList: boolean;
    items: { id: string; label: string; selected: boolean }[];
  };
  classroom: {
    submissionId: string;
    visitType: string;
    submittedAt: string | null;
    entries: { question: string; answer: string }[];
    raw: unknown;
  }[];
  photos: { fileName: string; originalName: string; bytes: Uint8Array }[];
};

const REPLACEMENTS: Record<string, string> = {
  "‘": "'", "’": "'", "“": '"', "”": '"', "–": "-", "—": "-",
  "…": "...", "•": "-", " ": " ", "→": "->", "✓": "x", "₹": "Rs.",
};

/** Standard PDF fonts only cover Latin-1; other scripts are replaced and flagged. */
function toLatin1(text: string): { text: string; replaced: boolean } {
  let replaced = false;
  let out = "";
  for (const ch of text.replace(/\r\n?/g, "\n")) {
    if (REPLACEMENTS[ch]) out += REPLACEMENTS[ch];
    else if (ch === "\n" || ch === "\t") out += " ";
    else {
      const code = ch.codePointAt(0)!;
      if ((code >= 0x20 && code <= 0x7e) || (code >= 0xa1 && code <= 0xff)) out += ch;
      else {
        out += "?";
        replaced = true;
      }
    }
  }
  return { text: out, replaced };
}

class PdfWriter {
  page!: PDFPage;
  y = 0;
  replacedText = false;
  readonly margin = 48;
  readonly width = 595.28;
  readonly height = 841.89;

  constructor(private doc: PDFDocument, private font: PDFFont, private bold: PDFFont) {
    this.newPage();
  }

  newPage() {
    this.page = this.doc.addPage([this.width, this.height]);
    this.y = this.height - this.margin;
  }

  ensure(space: number) {
    if (this.y - space < this.margin) this.newPage();
  }

  clean(s: string) {
    const r = toLatin1(s);
    if (r.replaced) this.replacedText = true;
    return r.text;
  }

  wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
    const words = this.clean(text).split(/ +/);
    const lines: string[] = [];
    let line = "";
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      // hard-break very long words (URLs)
      let rest = word;
      while (font.widthOfTextAtSize(rest, size) > maxWidth) {
        let i = rest.length;
        while (i > 1 && font.widthOfTextAtSize(rest.slice(0, i), size) > maxWidth) i--;
        lines.push(rest.slice(0, i));
        rest = rest.slice(i);
      }
      line = rest;
    }
    if (line) lines.push(line);
    return lines.length ? lines : [""];
  }

  text(text: string, opts: { size?: number; bold?: boolean; indent?: number; color?: [number, number, number]; gap?: number } = {}) {
    const size = opts.size ?? 10;
    const font = opts.bold ? this.bold : this.font;
    const x = this.margin + (opts.indent ?? 0);
    const lines = this.wrap(text, font, size, this.width - x - this.margin);
    for (const line of lines) {
      this.ensure(size + 4);
      this.page.drawText(line, { x, y: this.y - size, size, font, color: rgb(...(opts.color ?? [0.1, 0.12, 0.14])) });
      this.y -= size + 4;
    }
    this.y -= opts.gap ?? 0;
  }

  heading(text: string) {
    // keep a heading with at least a few lines of its section
    this.ensure(80);
    this.y -= 10;
    this.text(text, { size: 13, bold: true, color: [0.05, 0.35, 0.32] });
    this.page.drawLine({
      start: { x: this.margin, y: this.y + 1 },
      end: { x: this.width - this.margin, y: this.y + 1 },
      thickness: 0.6,
      color: rgb(0.75, 0.82, 0.8),
    });
    this.y -= 6;
  }

  field(label: string, value: string | null | undefined) {
    const size = 10;
    const labelWidth = 130;
    const valueLines = this.wrap(value || "—", this.font, size, this.width - this.margin * 2 - labelWidth);
    this.ensure((size + 4) * Math.min(valueLines.length, 3));
    this.page.drawText(this.clean(label), { x: this.margin, y: this.y - size, size, font: this.bold, color: rgb(0.35, 0.4, 0.42) });
    for (const line of valueLines) {
      this.ensure(size + 4);
      this.page.drawText(line, { x: this.margin + labelWidth, y: this.y - size, size, font: this.font, color: rgb(0.1, 0.12, 0.14) });
      this.y -= size + 4;
    }
    this.y -= 2;
  }
}

export async function buildReportPdf(data: ReportData): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`School visit report ${data.school.udise}`);
  doc.setAuthor("Madi Foundation");
  doc.setCreationDate(new Date(data.generatedAt));
  const w = new PdfWriter(doc, await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold));

  w.text("Madi Foundation", { size: 10, bold: true, color: [0.05, 0.35, 0.32] });
  w.text("School Visit Report", { size: 20, bold: true, gap: 2 });
  w.text(data.school.name, { size: 12, gap: 2 });
  w.text(`Submitted on: ${formatIST(data.visit.submittedAt ?? data.generatedAt)}`, { size: 9, color: [0.4, 0.45, 0.48] });

  w.heading("School");
  w.field("School name", data.school.name);
  w.field("UDISE code", data.school.udise);
  w.field("Category", data.school.category);
  w.field("District / Block", `${data.school.district} / ${data.school.block}`);
  w.field("Cluster", data.school.cluster);
  w.field("Location", data.school.locationLabel);
  w.field("Distance", data.school.distanceText);
  w.field("Mapped BRTE", data.school.brte ? `${data.school.brte.name}${data.school.brte.phone ? ` (${data.school.brte.phone})` : ""}` : null);
  w.field("Head master", data.school.hm.name ? `${data.school.hm.name}${data.school.hm.phone ? ` (${data.school.hm.phone})` : ""}` : null);
  w.field(
    "Teachers",
    data.school.teachers.length ? data.school.teachers.map((t) => (t.phone ? `${t.name} (${t.phone})` : t.name)).join("; ") : null,
  );

  w.heading("Visit");
  w.field("Recorded by", "Harish - Senior Resource Person");
  w.field("Check-in", formatIST(data.visit.checkInAt));
  w.field("Check-out", formatIST(data.visit.checkOutAt));
  w.field("Duration", formatDuration(durationMs(data.visit.checkInAt, data.visit.checkOutAt)));
  w.field("Submitted on", formatIST(data.visit.submittedAt));

  w.heading("Photos");
  w.text(`Photos uploaded: ${data.photos.length}`);

  w.heading("Classroom visit");
  if (data.classroom.length === 0) w.text("No classroom visit responses were received.");
  data.classroom.forEach((c, i) => {
    w.text(`Response ${i + 1}: ${c.visitType}`, { bold: true, size: 11 });
    const entries = c.entries.filter(
      (e) => !/^(source|note|visit.?ref|visit.?type)$/i.test(e.question.trim()) && !/manual_confirmation|submitted on kobotoolbox/i.test(e.answer),
    );
    for (const e of entries) w.field(e.question, e.answer);
    w.y -= 6;
  });

  const brteItems = data.vallamai.items.filter((i) => i.id.startsWith("brte."));
  const teacherItems = data.vallamai.items.filter((i) => i.id.startsWith("teachers."));
  const otherItems = data.vallamai.items.filter((i) => !i.id.startsWith("brte.") && !i.id.startsWith("teachers."));

  if (brteItems.length > 0) {
    w.heading("BRTE Vallamai");
    for (const item of brteItems) {
      const isSub = item.id.split(".").length > 2;
      w.text(`[${item.selected ? "x" : " "}] ${item.label}`, { indent: isSub ? 20 : 8 });
    }
  }
  if (teacherItems.length > 0) {
    w.heading("Teachers Vallamai");
    for (const item of teacherItems) {
      const isSub = item.id.split(".").length > 2;
      w.text(`[${item.selected ? "x" : " "}] ${item.label}`, { indent: isSub ? 20 : 8 });
    }
  }
  if (otherItems.length > 0 || (brteItems.length === 0 && teacherItems.length === 0)) {
    w.heading("Vallamai");
    w.field("Option", data.vallamai.optionLabel);
    for (const item of otherItems) {
      w.text(`[${item.selected ? "x" : " "}] ${item.label}`, { indent: 8 });
    }
  }

  const pages = doc.getPages();
  const footerFont = await doc.embedFont(StandardFonts.Helvetica);
  pages.forEach((p, i) =>
    p.drawText(`Page ${i + 1} of ${pages.length}`, {
      x: 48, y: 24, size: 8, font: footerFont, color: rgb(0.5, 0.55, 0.58),
    }),
  );
  return doc.save();
}

export function reportFolderName(schoolName: string, dateIso: string) {
  const safeName = schoolName
    .trim()
    .replace(/[/\\?%*:|"<>]/g, "")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
  return `${safeName || "School"}_${istDate(dateIso)}`;
}

export function reportFileName(schoolName: string, dateIso: string) {
  return `${reportFolderName(schoolName, dateIso)}.zip`;
}

/** ZIP: <SchoolName_YYYY-MM-DD>/ (report.pdf + photos/ + classroom-responses.json). */
export async function buildReportZip(data: ReportData): Promise<Uint8Array> {
  const zip = new JSZip();
  const fixedDate = new Date(data.generatedAt);
  const rootName = reportFolderName(data.school.name, data.visit.submittedAt ?? data.visit.checkInAt);
  const root = zip.folder(rootName)!;
  root.file("report.pdf", await buildReportPdf(data), { date: fixedDate });
  const photos = root.folder("photos")!;
  for (const p of data.photos) photos.file(p.fileName, p.bytes, { date: fixedDate, binary: true });
  root.file(
    "classroom-responses.json",
    JSON.stringify(data.classroom.map((c) => ({ submissionId: c.submissionId, visitType: c.visitType, submittedAt: c.submittedAt, responses: c.raw })), null, 2),
    { date: fixedDate },
  );
  return zip.generateAsync({ type: "uint8array", compression: "STORE" });
}
