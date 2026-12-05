/**
 * Imports the school directory workbook into Supabase.
 *
 *   npm run import:directory -- --dry-run            # validate only, print report
 *   npm run import:directory                          # validate, then import
 *   npm run import:directory -- --file other.xlsx --json
 *
 * Requires NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY for a real
 * import. The import runs in one database transaction and is safe to rerun.
 * Errors (missing/duplicate identifiers) block the import; warnings
 * (unmatched mappings, schools without a BRTE) are reported and recorded.
 */
import { config } from "dotenv";
import ExcelJS from "exceljs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { parseDirectoryWorkbook } from "../src/lib/directory/parse-workbook";

config({ path: ".env.local" });
config();

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const file = path.resolve(arg("--file") ?? "data/school-directory.xlsx");
  const dryRun = process.argv.includes("--dry-run");
  const asJson = process.argv.includes("--json");

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const result = parseDirectoryWorkbook(wb, path.basename(file));

  if (asJson) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    const s = result.summary;
    console.log(`Workbook: ${file}`);
    console.log(`  BRTE tabs: ${s.brteSheets.join(", ")}`);
    console.log(`  Ignored tabs: ${s.ignoredSheets.join(", ") || "none"}`);
    for (const d of result.districts) {
      console.log(`  District ${d.name}`);
      for (const b of d.blocks) {
        console.log(`    Block ${b.name}: ${b.clusters.length} clusters`);
        for (const c of b.clusters) {
          const n = result.schools.filter((x) => x.clusterId === c.id).length;
          console.log(`      Cluster ${c.id} ${c.name}: ${n} schools`);
        }
      }
    }
    console.log(
      `  Schools ${s.schools} · with BRTE ${s.schoolsWithBrte} · BRTEs ${s.brtes} · teachers ${s.teachers}`,
    );
    const errors = result.issues.filter((i) => i.severity === "error");
    const warnings = result.issues.filter((i) => i.severity === "warning");
    console.log(`  Issues: ${errors.length} errors, ${warnings.length} warnings`);
    for (const i of result.issues) {
      console.log(`    [${i.severity}] ${i.code} ${i.sheet}${i.row ? ` row ${i.row}` : ""}: ${i.message}`);
    }
  }

  const errors = result.issues.filter((i) => i.severity === "error");
  if (errors.length > 0) {
    console.error(`\nImport blocked: fix ${errors.length} error(s) in the workbook first.`);
    process.exit(1);
  }
  if (dryRun) {
    console.log("\nDry run: nothing written.");
    return;
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (see .env.example).");
    process.exit(1);
  }
  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await supabase.rpc("import_directory", { p_payload: result });
  if (error) {
    console.error("Import failed:", error.message);
    process.exit(1);
  }
  const { count } = await supabase.from("schools").select("udise", { count: "exact", head: true });
  console.log(`\nImported. Run ${data}. Schools in database: ${count}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
