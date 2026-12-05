import "server-only";

/** Server-only configuration. Never import this from client components. */
export const serverEnv = {
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
  /** Optional single-user lock: only this email is allowed to access the app. */
  authorizedUserEmail: (process.env.AUTHORIZED_USER_EMAIL ?? "").trim().toLowerCase(),
  koboFormUrl: process.env.KOBO_FORM_URL ?? "",
  /** Enketo prefill path for the visit reference, e.g. /aBcDeF123/visit_ref */
  koboPrefillPath: process.env.KOBO_VISIT_REF_PREFILL_PATH ?? "",
  /** Field name (last path segment) holding the visit reference in submissions. */
  koboVisitRefField: process.env.KOBO_VISIT_REF_FIELD ?? "visit_ref",
  /** Field name holding Individual/Support visit type. */
  koboVisitTypeField: process.env.KOBO_VISIT_TYPE_FIELD ?? "visit_type",
  /** Optional: only accept submissions from this Kobo asset (project) UID. */
  koboAssetUid: process.env.KOBO_ASSET_UID ?? "",
  koboWebhookUser: process.env.KOBO_WEBHOOK_USERNAME ?? "",
  koboWebhookPassword: process.env.KOBO_WEBHOOK_PASSWORD ?? "",
};
