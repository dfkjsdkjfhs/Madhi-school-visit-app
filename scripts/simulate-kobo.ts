/**
 * Sends a KoboToolbox-shaped webhook delivery to the local app, for
 * development before the real REST Service is connected. Exercises the same
 * endpoint, authentication and de-duplication path as Kobo.
 *
 *   npm run kobo:simulate -- --ref MV-1A2B3C4D --type individual
 *   npm run kobo:simulate -- --ref MV-1A2B3C4D --type support --id 9002
 *   (repeat a command to check that duplicate deliveries are not stored twice)
 */
import { config } from "dotenv";

config({ path: ".env.local" });
config();

const arg = (n: string) => {
  const i = process.argv.indexOf(n);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

async function main() {
  const ref = arg("--ref");
  const type = arg("--type") ?? "individual";
  if (!ref) {
    console.error("Usage: npm run kobo:simulate -- --ref MV-XXXXXXXX [--type individual|support] [--id 9001] [--url http://localhost:3000]");
    process.exit(1);
  }
  const base = arg("--url") ?? "http://localhost:3000";
  const user = process.env.KOBO_WEBHOOK_USERNAME ?? "";
  const pass = process.env.KOBO_WEBHOOK_PASSWORD ?? "";
  const refField = process.env.KOBO_VISIT_REF_FIELD ?? "visit_ref";
  const typeField = process.env.KOBO_VISIT_TYPE_FIELD ?? "visit_type";
  const id = Number(arg("--id") ?? 9000 + Math.floor(Math.random() * 1000));
  const payload: Record<string, unknown> = {
    _id: id,
    _uuid: `dev-${id}`,
    _xform_id_string: process.env.KOBO_ASSET_UID || "devAssetUid",
    _submission_time: new Date().toISOString().slice(0, 19),
    [`group_intro/${refField}`]: ref,
    [`group_intro/${typeField}`]: type,
    "group_class/class_observed": "3",
    "group_class/students_present": "18",
    "group_class/observation_notes": `Simulated ${type} visit response`,
  };
  if (type === "support") payload["group_support/support_provided"] = "Demonstration lesson";
  const res = await fetch(`${base}/api/kobo/webhook`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Basic ${Buffer.from(`${user}:${pass}`).toString("base64")}` },
    body: JSON.stringify(payload),
  });
  console.log(res.status, await res.text());
}

main();
