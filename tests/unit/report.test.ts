import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { buildReportPdf, buildReportZip, reportFileName, type ReportData } from "@/lib/report/build";

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);

const data: ReportData = {
  generatedAt: "2026-12-04T09:00:00Z",
  visit: { ref: "MV-1A2B3C4D", recordedBy: "Resource Person", checkInAt: "2026-12-04T04:35:00Z", checkOutAt: "2026-12-04T06:20:00Z", submittedAt: "2026-12-04T06:22:00Z" },
  school: {
    name: "PANCHAYAT UNION PRIMARY SCHOOL A.KURUMBUR", udise: "33072200101", category: "Primary School",
    district: "KALLAKURICHI", block: "Thirunavalur", cluster: "GHSS,SENGURICHI (33072204903)", distanceText: "20.9 KM",
    locationLabel: "PUPS A . KURUMBUR", mapUrl: "https://maps.app.goo.gl/E9wvSG7JkxjHWn2cA",
    profileUrl: "https://stackschools.com/schools/33072200101/panchayat-union-primary-school-akurumbur",
    brte: { name: "BHAKKIALAKSHMI P", phone: "7004960605" }, hm: { name: "K. Venkatesan", phone: "9843948541" },
    teachers: [{ name: "M. Ramesh", phone: "9710202965" }],
  },
  vallamai: { optionLabel: "BRTE Vallamai", listVersion: "dev-fixture-1", approvedList: false, items: [
    { id: "brte.dev.01", label: "[Fixture] BRTE item 1", selected: true },
    { id: "brte.dev.02", label: "[Fixture] BRTE item 2", selected: false },
  ] },
  classroom: [
    { submissionId: "4411", visitType: "Individual", submittedAt: "2026-12-04T05:12:44Z", entries: [{ question: "Notes", answer: "வாசிப்பு நன்று — good reading" }], raw: { notes: "வாசிப்பு நன்று — good reading" } },
    { submissionId: "4412", visitType: "Support", submittedAt: "2026-12-04T05:40:00Z", entries: [{ question: "Support given", answer: "Demo lesson" }], raw: {} },
  ],
  photos: [
    { fileName: "01-classroom.jpg", originalName: "classroom.jpg", bytes: jpeg },
    { fileName: "02-library.jpg", originalName: "library.jpg", bytes: jpeg },
  ],
};

describe("report package", () => {
  it("builds a readable PDF", async () => {
    const pdf = await PDFDocument.load(await buildReportPdf(data));
    expect(pdf.getPageCount()).toBeGreaterThanOrEqual(1);
    expect(pdf.getTitle()).toBe("School visit report 33072200101 MV-1A2B3C4D");
  });

  it("zips the PDF, original photos byte-for-byte, and raw responses under SchoolName_YYYY-MM-DD", async () => {
    const zip = await JSZip.loadAsync(await buildReportZip(data));
    const folder = "PANCHAYAT_UNION_PRIMARY_SCHOOL_A.KURUMBUR_2026-12-04";
    const names = Object.keys(zip.files).filter((n) => !zip.files[n].dir).sort();
    expect(names).toEqual([
      `${folder}/classroom-responses.json`,
      `${folder}/photos/01-classroom.jpg`,
      `${folder}/photos/02-library.jpg`,
      `${folder}/report.pdf`,
    ]);
    expect(await zip.file(`${folder}/photos/01-classroom.jpg`)!.async("uint8array")).toEqual(jpeg);
    const raw = JSON.parse(await zip.file(`${folder}/classroom-responses.json`)!.async("string"));
    expect(raw[0]).toMatchObject({ submissionId: "4411", visitType: "Individual", responses: { notes: "வாசிப்பு நன்று — good reading" } });
    const pdfBytes = await zip.file(`${folder}/report.pdf`)!.async("uint8array");
    expect(new TextDecoder().decode(pdfBytes.slice(0, 5))).toBe("%PDF-");
  });

  it.runIf(process.env.SAMPLE_PDF_OUT)("writes a sample PDF for manual review", async () => {
    const { writeFileSync } = await import("node:fs");
    writeFileSync(process.env.SAMPLE_PDF_OUT!, await buildReportPdf(data));
  });

  it("names the file by school name and India date", () => {
    expect(reportFileName("PUPS A. Kurumbur", "2026-12-04T20:00:00Z")).toBe("PUPS_A._Kurumbur_2026-12-05.zip");
  });
});
