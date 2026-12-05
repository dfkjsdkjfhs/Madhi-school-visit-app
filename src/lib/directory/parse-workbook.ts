import type { Cell, Workbook, Worksheet } from "exceljs";

/**
 * Parses the school directory workbook:
 *   - "Distance" tab: the school directory (hierarchy, distance, links)
 *   - "BRTE ..." tabs: teacher and BRTE assignments per school
 * "Student data" and "Sheet8" are deliberately excluded.
 */

export type IssueSeverity = "error" | "warning";
export type ImportIssue = {
  severity: IssueSeverity;
  code:
    | "missing_sheet"
    | "missing_column"
    | "missing_udise"
    | "invalid_udise"
    | "duplicate_udise"
    | "missing_cluster"
    | "conflicting_cluster"
    | "unmatched_mapping"
    | "school_without_brte"
    | "conflicting_brte"
    | "missing_brte"
    | "duplicate_teacher";
  sheet: string;
  row?: number;
  udise?: string;
  message: string;
};

export type ParsedSchool = {
  udise: string;
  serialNo: number | null;
  name: string;
  category: string | null;
  district: string;
  block: string;
  clusterId: string;
  clusterName: string;
  locationLabel: string | null;
  mapUrl: string | null;
  profileUrl: string | null;
  distanceText: string | null;
  distanceKm: number | null;
  brte: { name: string; phone: string } | null;
  hmName: string | null;
  hmPhone: string | null;
};

export type ParsedTeacher = {
  udise: string;
  name: string;
  phone: string | null;
  teacherRef: string | null;
  gradeType: string | null;
  gradeCombination: string | null;
  sourceSheet: string;
  sourceRow: number;
};

export type DirectoryImport = {
  source: string;
  districts: { name: string; blocks: { name: string; clusters: { id: string; name: string }[] }[] }[];
  brtes: { name: string; phone: string }[];
  schools: ParsedSchool[];
  teachers: ParsedTeacher[];
  summary: {
    schools: number;
    districts: number;
    blocks: number;
    clusters: number;
    brtes: number;
    teachers: number;
    schoolsWithBrte: number;
    brteSheets: string[];
    ignoredSheets: string[];
  };
  issues: ImportIssue[];
};

export const EXCLUDED_SHEETS = ["student data", "sheet8"];
const DISTANCE_SHEET = "distance";
const isBrteSheet = (name: string) => /^brte\b/i.test(name.trim());

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export function cellText(cell: Cell | undefined): string {
  if (!cell) return "";
  const v = cell.value as unknown;
  if (v == null) return "";
  if (typeof v === "string") return v.trim();
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : String(v);
  if (typeof v === "boolean") return String(v);
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if (Array.isArray(o.richText)) {
      return (o.richText as { text: string }[]).map((r) => r.text).join("").trim();
    }
    if ("text" in o) {
      const t = o.text as unknown;
      if (typeof t === "string") return t.trim();
      if (t && typeof t === "object" && Array.isArray((t as { richText?: unknown }).richText)) {
        return ((t as { richText: { text: string }[] }).richText).map((r) => r.text).join("").trim();
      }
    }
    if ("result" in o && o.result != null) return String(o.result).trim();
  }
  return String(v).trim();
}

export function cellHyperlink(cell: Cell | undefined): string | null {
  if (!cell) return null;
  const v = cell.value as unknown;
  if (v && typeof v === "object" && "hyperlink" in (v as object)) {
    const h = (v as { hyperlink?: unknown }).hyperlink;
    if (typeof h === "string" && h.trim()) return h.trim();
  }
  const h = (cell as unknown as { hyperlink?: unknown }).hyperlink;
  if (typeof h === "string" && h.trim()) return h.trim();
  const text = cellText(cell);
  return /^https?:\/\//i.test(text) ? text : null;
}

export function parseDistanceKm(text: string | null): number | null {
  if (!text) return null;
  const m = text.replace(",", ".").match(/(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : null;
}

export function normalizePhone(raw: string): string | null {
  const t = raw.trim();
  if (!t || /^null$/i.test(t)) return null;
  const digits = t.replace(/\D/g, "");
  return digits.length === 10 ? digits : t;
}

const blankToNull = (s: string) => (s === "" || /^null$/i.test(s) ? null : s);

function headerMap(ws: Worksheet): Map<string, number> {
  const map = new Map<string, number>();
  ws.getRow(1).eachCell({ includeEmpty: false }, (cell, col) => {
    const key = norm(cellText(cell));
    if (key && !map.has(key)) map.set(key, col);
  });
  return map;
}

function findCol(map: Map<string, number>, ...aliases: string[]): number | undefined {
  for (const a of aliases) {
    const col = map.get(norm(a));
    if (col) return col;
  }
  // prefix match, e.g. "Teacher Status (Permanent/deputation)"
  for (const a of aliases) {
    const n = norm(a);
    for (const [k, col] of map) if (k.startsWith(n)) return col;
  }
  return undefined;
}

function isEmptyRow(ws: Worksheet, r: number): boolean {
  let empty = true;
  ws.getRow(r).eachCell({ includeEmpty: false }, (cell) => {
    if (cellText(cell) !== "") empty = false;
  });
  return empty;
}

export function parseDirectoryWorkbook(wb: Workbook, source = "workbook"): DirectoryImport {
  const issues: ImportIssue[] = [];
  const ignoredSheets: string[] = [];
  let distance: Worksheet | undefined;
  const brteSheets: Worksheet[] = [];

  for (const ws of wb.worksheets) {
    const n = ws.name.trim().toLowerCase();
    if (n === DISTANCE_SHEET) distance = ws;
    else if (isBrteSheet(ws.name)) brteSheets.push(ws);
    else ignoredSheets.push(ws.name);
  }

  const empty: DirectoryImport = {
    source, districts: [], brtes: [], schools: [], teachers: [], issues,
    summary: { schools: 0, districts: 0, blocks: 0, clusters: 0, brtes: 0, teachers: 0, schoolsWithBrte: 0,
      brteSheets: brteSheets.map((s) => s.name), ignoredSheets },
  };
  if (!distance) {
    issues.push({ severity: "error", code: "missing_sheet", sheet: "Distance", message: "Distance tab not found" });
    return empty;
  }
  if (brteSheets.length === 0) {
    issues.push({ severity: "warning", code: "missing_sheet", sheet: "BRTE", message: "No BRTE tabs found" });
  }

  // ---- Distance tab -------------------------------------------------------
  const dh = headerMap(distance);
  const col = {
    serial: findCol(dh, "S.No"),
    district: findCol(dh, "Edu_District", "District"),
    block: findCol(dh, "Block"),
    clusterId: findCol(dh, "Cluster ID"),
    clusterName: findCol(dh, "Cluster Name"),
    udise: findCol(dh, "UDISE_Code", "UDISE"),
    name: findCol(dh, "School_Name"),
    category: findCol(dh, "Category"),
    profile: dh.get(norm("School Location")),
    distance: findCol(dh, "Distance"),
    map: dh.get(norm("School Locations")),
  };
  for (const [k, v] of Object.entries(col)) {
    if (!v && k !== "serial") {
      issues.push({ severity: "error", code: "missing_column", sheet: distance.name, message: `Column for "${k}" not found` });
    }
  }
  if (issues.some((i) => i.severity === "error")) return empty;

  const schools = new Map<string, ParsedSchool>();
  const clusterInfo = new Map<string, { name: string; district: string; block: string; row: number }>();

  for (let r = 2; r <= distance.rowCount; r++) {
    if (isEmptyRow(distance, r)) continue;
    const row = distance.getRow(r);
    const get = (c?: number) => (c ? cellText(row.getCell(c)) : "");
    const udise = get(col.udise).replace(/\s/g, "");
    const name = get(col.name);
    if (!udise) {
      issues.push({ severity: "error", code: "missing_udise", sheet: distance.name, row: r, message: `Row ${r} (${name || "no name"}) has no UDISE code` });
      continue;
    }
    if (!/^\d{11}$/.test(udise)) {
      issues.push({ severity: "error", code: "invalid_udise", sheet: distance.name, row: r, udise, message: `UDISE "${udise}" is not 11 digits` });
      continue;
    }
    if (schools.has(udise)) {
      issues.push({ severity: "error", code: "duplicate_udise", sheet: distance.name, row: r, udise, message: `UDISE ${udise} appears more than once` });
      continue;
    }
    const clusterId = get(col.clusterId).replace(/\s/g, "");
    const clusterName = get(col.clusterName);
    const district = get(col.district);
    const block = get(col.block);
    if (!clusterId || !district || !block) {
      issues.push({ severity: "error", code: "missing_cluster", sheet: distance.name, row: r, udise, message: `Row ${r} is missing district, block or cluster ID` });
      continue;
    }
    const seen = clusterInfo.get(clusterId);
    if (seen && (seen.name !== clusterName || seen.block !== block || seen.district !== district)) {
      issues.push({ severity: "error", code: "conflicting_cluster", sheet: distance.name, row: r, udise,
        message: `Cluster ${clusterId} is "${seen.name}" (${seen.block}) on row ${seen.row} but "${clusterName}" (${block}) here` });
      continue;
    }
    if (!seen) clusterInfo.set(clusterId, { name: clusterName, district, block, row: r });

    const distanceText = blankToNull(get(col.distance));
    const serial = Number(get(col.serial));
    schools.set(udise, {
      udise,
      serialNo: Number.isFinite(serial) && serial > 0 ? serial : null,
      name,
      category: blankToNull(get(col.category)),
      district,
      block,
      clusterId,
      clusterName,
      locationLabel: blankToNull(get(col.map)),
      mapUrl: col.map ? cellHyperlink(row.getCell(col.map)) : null,
      profileUrl: col.profile ? cellHyperlink(row.getCell(col.profile)) : null,
      distanceText,
      distanceKm: parseDistanceKm(distanceText),
      brte: null,
      hmName: null,
      hmPhone: null,
    });
  }

  // ---- BRTE tabs ----------------------------------------------------------
  const teachers: ParsedTeacher[] = [];
  const brtes = new Map<string, { name: string; phone: string }>();
  const teacherKeys = new Set<string>();

  for (const ws of brteSheets) {
    const h = headerMap(ws);
    const c = {
      udise: findCol(h, "UDISE_Code", "UDISE"),
      schoolName: findCol(h, "School_Name"),
      teacher: findCol(h, "Teacher Name"),
      teacherPhone: findCol(h, "Teacher Contact No"),
      teacherRef: findCol(h, "Teacher ID", "Teacher Status"),
      gradeType: findCol(h, "Mono/Multi Grade"),
      gradeCombination: findCol(h, "Grade/if Multi Grade"),
      hm: findCol(h, "HM Name"),
      hmPhone: findCol(h, "HM contact No"),
      brte: findCol(h, "BRTE Mapped"),
      brtePhone: findCol(h, "BRTE Contact No"),
    };
    if (!c.udise || !c.brte) {
      issues.push({ severity: "error", code: "missing_column", sheet: ws.name, message: "UDISE or BRTE Mapped column not found" });
      continue;
    }
    for (let r = 2; r <= ws.rowCount; r++) {
      if (isEmptyRow(ws, r)) continue;
      const row = ws.getRow(r);
      const get = (n?: number) => (n ? cellText(row.getCell(n)) : "");
      const udise = get(c.udise).replace(/\s/g, "");
      if (!udise) {
        issues.push({ severity: "warning", code: "missing_udise", sheet: ws.name, row: r, message: `Row ${r} (${get(c.schoolName) || "no name"}) has no UDISE code` });
        continue;
      }
      const school = schools.get(udise);
      if (!school) {
        issues.push({ severity: "warning", code: "unmatched_mapping", sheet: ws.name, row: r, udise,
          message: `UDISE ${udise} (${get(c.schoolName)}) is not in the Distance tab` });
        continue;
      }
      const brteName = blankToNull(get(c.brte));
      if (!brteName) {
        issues.push({ severity: "warning", code: "missing_brte", sheet: ws.name, row: r, udise, message: `No BRTE mapped on row ${r}` });
      } else {
        const brte = { name: brteName, phone: normalizePhone(get(c.brtePhone)) ?? "" };
        brtes.set(`${brte.name}|${brte.phone}`, brte);
        if (school.brte && (school.brte.name !== brte.name || school.brte.phone !== brte.phone)) {
          issues.push({ severity: "warning", code: "conflicting_brte", sheet: ws.name, row: r, udise,
            message: `UDISE ${udise} is mapped to ${school.brte.name} and ${brte.name}; keeping the first` });
        } else {
          school.brte = brte;
        }
      }
      school.hmName ??= blankToNull(get(c.hm));
      school.hmPhone ??= normalizePhone(get(c.hmPhone));

      const teacherName = blankToNull(get(c.teacher));
      if (teacherName) {
        const key = `${udise}|${norm(teacherName)}`;
        if (teacherKeys.has(key)) {
          issues.push({ severity: "warning", code: "duplicate_teacher", sheet: ws.name, row: r, udise,
            message: `${teacherName} is listed more than once for ${udise}` });
          continue;
        }
        teacherKeys.add(key);
        teachers.push({
          udise,
          name: teacherName,
          phone: normalizePhone(get(c.teacherPhone)),
          teacherRef: blankToNull(get(c.teacherRef)),
          gradeType: blankToNull(get(c.gradeType)),
          gradeCombination: blankToNull(get(c.gradeCombination)),
          sourceSheet: ws.name,
          sourceRow: r,
        });
      }
    }
  }

  for (const s of schools.values()) {
    if (!s.brte) {
      issues.push({ severity: "warning", code: "school_without_brte", sheet: distance.name, udise: s.udise,
        message: `${s.name} (${s.udise}) has no BRTE mapping` });
    }
  }

  // ---- Hierarchy ----------------------------------------------------------
  const tree = new Map<string, Map<string, Map<string, string>>>();
  for (const [id, info] of clusterInfo) {
    if (![...schools.values()].some((s) => s.clusterId === id)) continue;
    const blocks = tree.get(info.district) ?? new Map();
    tree.set(info.district, blocks);
    const clusters = blocks.get(info.block) ?? new Map();
    blocks.set(info.block, clusters);
    clusters.set(id, info.name);
  }
  const districts = [...tree].map(([name, blocks]) => ({
    name,
    blocks: [...blocks].map(([bname, clusters]) => ({
      name: bname,
      clusters: [...clusters].map(([id, cname]) => ({ id, name: cname })),
    })),
  }));

  const schoolList = [...schools.values()];
  return {
    source,
    districts,
    brtes: [...brtes.values()],
    schools: schoolList,
    teachers,
    issues,
    summary: {
      schools: schoolList.length,
      districts: districts.length,
      blocks: districts.reduce((n, d) => n + d.blocks.length, 0),
      clusters: districts.reduce((n, d) => n + d.blocks.reduce((m, b) => m + b.clusters.length, 0), 0),
      brtes: brtes.size,
      teachers: teachers.length,
      schoolsWithBrte: schoolList.filter((s) => s.brte).length,
      brteSheets: brteSheets.map((s) => s.name),
      ignoredSheets,
    },
  };
}
