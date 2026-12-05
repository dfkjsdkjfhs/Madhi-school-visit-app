/**
 * Helpers for KoboToolbox REST Service (JSON) payloads. Kobo sends the
 * submission as flat JSON keyed by question path (e.g. "group_a/visit_ref"),
 * plus metadata such as _id, _uuid, _xform_id_string and _submission_time.
 */

export type KoboPayload = Record<string, unknown>;

export function normalizeVisitRef(raw: unknown): string | null {
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  const compact = String(raw).toUpperCase().replace(/[^0-9A-Z]/g, "");
  if (!compact) return null;
  const body = compact.startsWith("MV") ? compact.slice(2) : compact;
  return /^[0-9A-F]{8}$/.test(body) ? `MV-${body}` : null;
}

/** Finds a field by its last path segment, e.g. "visit_ref" matches "grp/visit_ref". */
export function findField(payload: KoboPayload, field: string): unknown {
  if (field in payload) return payload[field];
  const suffix = `/${field}`;
  for (const [k, v] of Object.entries(payload)) if (k.endsWith(suffix)) return v;
  return undefined;
}

export function extractSubmission(payload: KoboPayload, opts: { visitRefField: string; visitTypeField: string }) {
  const assetUid = String(payload._xform_id_string ?? payload["formhub/uuid"] ?? "").trim();
  const idRaw = payload._id ?? payload._uuid ?? payload["meta/instanceID"];
  const submissionId = idRaw == null ? "" : String(idRaw).trim();
  const visitRef = normalizeVisitRef(findField(payload, opts.visitRefField));
  const typeRaw = findField(payload, opts.visitTypeField);
  const visitType = typeRaw == null || typeRaw === "" ? null : String(typeRaw);
  const t = payload._submission_time;
  let submittedAt: string | null = null;
  if (typeof t === "string" && t) {
    // Kobo sends UTC without a zone suffix, e.g. "2026-12-04T05:12:44"
    const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(t) ? t : `${t}Z`);
    submittedAt = Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  return { assetUid, submissionId, visitRef, visitType, submittedAt };
}

const META_PREFIXES = ["_", "meta/", "formhub/", "__version__"];

/** Question/answer pairs for the report, without Kobo metadata. */
export function responseEntries(payload: KoboPayload): { question: string; answer: string }[] {
  const out: { question: string; answer: string }[] = [];
  for (const [k, v] of Object.entries(payload)) {
    if (META_PREFIXES.some((p) => k.startsWith(p))) continue;
    if (v == null || v === "") continue;
    const question = humanizeKey(k);
    if (Array.isArray(v)) {
      // repeat groups: arrays of objects
      v.forEach((item, i) => {
        if (item && typeof item === "object") {
          for (const [ik, iv] of Object.entries(item as Record<string, unknown>)) {
            if (iv == null || iv === "") continue;
            out.push({ question: `${question} #${i + 1} · ${humanizeKey(ik)}`, answer: String(iv) });
          }
        } else {
          out.push({ question: `${question} #${i + 1}`, answer: String(item) });
        }
      });
    } else if (typeof v === "object") {
      out.push({ question, answer: JSON.stringify(v) });
    } else {
      out.push({ question, answer: String(v) });
    }
  }
  return out;
}

export function humanizeKey(key: string): string {
  const last = key.split("/").pop() ?? key;
  const s = last.replace(/_/g, " ").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function humanizeVisitType(t: string | null): string {
  if (!t) return "Not recorded";
  const s = t.replace(/_/g, " ").trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Launch URL for the Enketo web form, pre-filling the visit reference when configured. */
export function buildKoboLaunchUrl(formUrl: string, visitRef: string, prefillPath: string): string | null {
  if (!formUrl) return null;
  const url = new URL(formUrl);
  if (prefillPath) url.searchParams.set(`d[${prefillPath}]`, visitRef);
  return url.toString();
}
