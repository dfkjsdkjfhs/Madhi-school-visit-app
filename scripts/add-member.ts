/**
 * Adds or updates a Foundation member (authorization for a Google account).
 *
 *   npm run member:add -- --email person@example.org --role resource_person \
 *     --name "Display Name" --nsnop-url "https://nammaschool.tnschools.gov.in/..."
 *
 * Roles: admin | resource_person | viewer.  --inactive revokes access.
 * The NSNOP link contains resource-person identifiers; it is stored only on
 * that member's row and shown only to them (and admins).
 */
import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";

config({ path: ".env.local" });
config();

const arg = (n: string) => {
  const i = process.argv.indexOf(n);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

async function main() {
  const email = arg("--email")?.trim().toLowerCase();
  const role = arg("--role") ?? "resource_person";
  if (!email || !["admin", "resource_person", "viewer"].includes(role)) {
    console.error("Usage: npm run member:add -- --email x@y --role admin|resource_person|viewer [--name N] [--nsnop-url URL] [--inactive]");
    process.exit(1);
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
    process.exit(1);
  }
  const row: Record<string, unknown> = { email, role, active: !process.argv.includes("--inactive") };
  if (arg("--name")) row.display_name = arg("--name");
  if (arg("--nsnop-url")) row.nsnop_url = arg("--nsnop-url");
  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const { error } = await supabase.from("members").upsert(row, { onConflict: "email" });
  if (error) {
    console.error(error.message);
    process.exit(1);
  }
  console.log(`Saved ${email} as ${role}${row.active ? "" : " (inactive)"}.`);
}

main();
