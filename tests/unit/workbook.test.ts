import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { parseDirectoryWorkbook } from "@/lib/directory/parse-workbook";

async function load() {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile("data/school-directory.xlsx");
  return wb;
}

describe("workbook import", () => {
  it("reads the verified directory: Kallakurichi → Thirunavalur → 9 clusters → 91 schools", async () => {
    const r = parseDirectoryWorkbook(await load());
    expect(r.summary).toMatchObject({ schools: 91, districts: 1, blocks: 1, clusters: 9, schoolsWithBrte: 91, brtes: 5 });
    expect(r.summary.ignoredSheets.sort()).toEqual(["Sheet8", "Student data"]);
    expect(r.summary.brteSheets).toHaveLength(5);
    expect(r.issues).toEqual([]);
    expect(r.districts[0].name).toBe("KALLAKURICHI");
    expect(r.districts[0].blocks[0].name).toBe("Thirunavalur");
    expect(new Set(r.schools.map((s) => s.udise)).size).toBe(91);
    expect(r.schools.every((s) => s.mapUrl && s.profileUrl && s.distanceText)).toBe(true);
  });

  it("keeps UDISE and cluster IDs as strings", async () => {
    const r = parseDirectoryWorkbook(await load());
    const s = r.schools.find((x) => x.udise === "33072200101")!;
    expect(s).toMatchObject({ clusterId: "33072204903", clusterName: "GHSS,SENGURICHI", distanceText: "20.9 KM", distanceKm: 20.9 });
    expect(s.brte).toEqual({ name: "BHAKKIALAKSHMI P", phone: "7004960605" });
  });

  it("surfaces duplicates, missing identifiers and unmatched mappings", async () => {
    const wb = await load();
    const dist = wb.getWorksheet("Distance")!;
    const udiseCol = 6;
    const dup = dist.getRow(3).getCell(udiseCol).value;
    dist.getRow(2).getCell(udiseCol).value = dup; // duplicate
    dist.getRow(4).getCell(udiseCol).value = null; // missing
    const brte = wb.worksheets.find((w) => w.name.startsWith("BRTE"))!;
    brte.getRow(2).getCell(1).value = "33099999999"; // unmatched
    const r = parseDirectoryWorkbook(wb);
    const codes = r.issues.map((i) => i.code);
    expect(codes).toContain("duplicate_udise");
    expect(codes).toContain("missing_udise");
    expect(codes).toContain("unmatched_mapping");
    expect(r.issues.filter((i) => i.severity === "error").length).toBeGreaterThanOrEqual(2);
  });
});
