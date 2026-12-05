# Madi Foundation — School Visits

Mobile-first web app for a Senior Resource Person to visit the 91 Thirunavalur
schools, record each visit in five steps, and download a report package
(PDF + original photos) for supervising officials.

Next.js 15 (App Router, TypeScript) · Tailwind CSS 4 · shadcn/ui · Supabase
(Google sign-in, Postgres with Row Level Security, private Storage).

## Local setup

```bash
npm install
cp .env.example .env.local      # fill in the values (placeholders shown)
npm run dev                      # http://localhost:3000
```

Other commands:

| Command | What it does |
| --- | --- |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript, no emit |
| `npm test` | Vitest: unit tests + database tests (migration and RLS run in PGlite) |
| `npm run build` | Production build |
| `npm run import:directory -- --dry-run` | Validate the workbook and print the hierarchy and issues |
| `npm run import:directory` | Import the workbook into Supabase (one transaction, safe to rerun) |
| `npm run member:add -- --email … --role …` | Authorize a Google account |
| `npm run kobo:simulate -- --ref MV-XXXXXXXX --type support` | Send a Kobo-shaped webhook to the local app |

### Supabase project

1. Create a project. Apply `supabase/migrations/20261204000000_init.sql`
   (SQL editor, or `supabase db push` with the Supabase CLI). It creates the
   tables, functions, RLS policies, and two **private** buckets
   (`visit-photos`, `visit-reports`).
2. **Auth → Providers → Google**: enable it with a Google OAuth client
   (Google Cloud Console → Credentials → OAuth client ID, type *Web*).
   - Authorized redirect URI in Google: `https://YOUR-PROJECT.supabase.co/auth/v1/callback`
   - Supabase **Auth → URL configuration**: Site URL = the app URL; add
     `http://localhost:3000/auth/callback` and `https://APP-DOMAIN/auth/callback`
     to Redirect URLs.
   - Disable the Email provider (or require confirmation) so only Google
     accounts sign in. Membership also requires a confirmed email.
3. Import the directory. The workbook is not committed (it holds contact details
   and student data). Download it from the Google Sheet as `.xlsx` to
   `data/school-directory.xlsx`, then:
   ```bash
   npm run import:directory -- --dry-run
   npm run import:directory
   ```
   Uses only the **Distance** tab and the five **BRTE** tabs; **Student data** and
   **Sheet8** are skipped. Missing/invalid/duplicate UDISE codes and conflicting
   clusters block the import. Unmatched BRTE rows, schools without a BRTE, and
   duplicate teachers are reported as warnings and saved in `import_runs`.
4. Authorize people. Google sign-in only proves identity; access comes from
   `public.members`:
   ```bash
   npm run member:add -- --email rp@example.org --role resource_person \
     --name "Senior Resource Person" --nsnop-url "https://nammaschool.tnschools.gov.in/rp-validate-otp?..."
   npm run member:add -- --email lead@example.org --role admin
   npm run member:add -- --email officer@example.org --role viewer
   ```
   - `resource_person`: records visits, sees all visits and reports.
   - `admin`: same, plus member list, import runs, unmatched Kobo submissions.
   - `viewer`: read-only dashboard, visits and report downloads.
   - Anyone else who signs in sees “Access not set up”.
   The NSNOP link carries resource-person identifiers, so it is stored per
   account and shown only to that account (and admins).

### KoboToolbox

The classroom visit form is opened from step 3 with the visit's reference
(`MV-` + 8 hex characters, created at check-in).

1. Add a text question to the form for the reference (name it `visit_ref`, or set
   `KOBO_VISIT_REF_FIELD`). The visit type question is read from
   `KOBO_VISIT_TYPE_FIELD` (default `visit_type`).
2. **Pre-filling (verify on the deployed form).** Enketo accepts
   `?d[/<root>/<question path>]=value`. Set `KOBO_VISIT_REF_PREFILL_PATH`, e.g.
   `/aBcDeFgHiJ/visit_ref`, then open the form from the app and confirm the field
   is filled. If it is not, leave the variable empty: the app shows the reference
   with a copy button for manual entry (agree this with the form owner).
3. **REST Service**: Project → Settings → REST Services → Register:
   - Endpoint `https://APP-DOMAIN/api/kobo/webhook`, type JSON.
   - Security: Basic Auth with `KOBO_WEBHOOK_USERNAME` / `KOBO_WEBHOOK_PASSWORD`.
4. Each delivery is stored once per (`_xform_id_string`, `_id`); repeated
   deliveries only increase `delivery_count`. A submission whose reference does
   not match a visit is stored with no visit (HTTP 202) and flagged on the admin
   dashboard; fix it with
   `update kobo_submissions set visit_id = '<visit id>' where submission_id = '<id>';`
5. The visit shows **Pending** until a matching submission is stored, then
   **Received** with the visit type. Step 3 polls every 15 s and when the tab
   regains focus.

For local development without Kobo access: `npm run kobo:simulate -- --ref MV-XXXXXXXX --type individual`
(and `--type support`). Run the same `--id` twice to see de-duplication.

### Vallamai lists

`src/config/vallamai.ts` holds both lists with stable item IDs. The current
items are **development fixtures** (labelled `[Fixture]`, `approved: false`), and
the app shows a "Development checklist" notice. For production, replace the labels
with the Foundation-approved copy, keep IDs stable once visits use them, bump
`version`, and set `approved: true`.

## How it works

- **Dashboard**: four cards counted by distinct school (`school_progress` view):
  Completed = ≥1 submitted visit; In progress = checked in, nothing submitted;
  Remaining = never started. Below: searchable District → Block → Cluster →
  School tree.
- **Visit steps** (`/schools/[udise]?step=N`; the step is saved on the visit):
  1. NSNOP link (new tab) + **Check in**: `start_visit()` records server `now()`;
     retries and repeat taps return the same open visit and original time.
  2. **Photos**: camera capture or gallery upload; files are kept in IndexedDB
     until the server confirms them, so failed uploads survive refresh and can be
     retried. Uploads go directly to the private bucket through signed upload
     URLs (with progress); `complete_photo()` attaches a photo only once the
     object exists.
  3. **Classroom visit**: Kobo form launch; Pending/Received status.
  4. **Vallamai**: single radio group; only the final option's selections are saved.
  5. **Check out** (`check_out_visit()`, retry-safe), elapsed time, **Submit**
     (validated in the API and again in `submit_visit()`; the response names the
     step that needs attention), **Download report**.
- **Report**: `report.pdf` + `photos/` (original files) + `classroom-responses.json`,
  built from the saved visit and the school/Vallamai snapshot taken at submission.
  Stored privately at `visit-reports/<visit id>/report.zip` and served through a
  5-minute signed URL; later downloads reuse it.
- **Times**: stored as UTC `timestamptz`, displayed in `Asia/Kolkata`.
- **Security**: RLS on every table; visit timestamps and status can only change
  through the `security definer` functions (column privileges block direct
  edits); storage policies tie each photo object to a pending photo row on the
  uploader's own open visit. The service-role key is used only by the webhook and
  CLI scripts.

## Verification status

Done locally:
- `npm run lint`, `npm run typecheck`, `npm run build` pass.
- `npm test`: 40 tests (plus 1 opt-in sample-PDF writer). These include the real migration and RLS policies run in
  PGlite with stand-ins for Supabase's `auth`/`storage` schemas: 91-school import,
  hierarchy, all 91 BRTE joins, rerun safety, non-member/unconfirmed/viewer
  access, retry-safe check-in and check-out, photo storage policies,
  Kobo de-duplication for both visit types, submission guards, and report bucket
  policy. Also covered: workbook issue detection, IST formatting and duration,
  dashboard counts, Vallamai validation, webhook auth, and the PDF/ZIP contents.
- UI checked at 375×812 with fixture data from the workbook (dashboard, tree, all five steps,
  submitted state).

Not yet verified (needs Foundation access):
- Live Google OAuth, Supabase Auth/Storage/PostgREST, and signed-upload behavior.
  PGlite tests policies and SQL, not the hosted services.
- Camera capture on a real phone over HTTPS.
- Kobo REST Service delivery, Enketo pre-fill path, and both form branches against
  the deployed form.

## Inputs still needed

- Madi Foundation website link and brand assets (colors are placeholders in
  `src/app/globals.css`; the mark is in `src/components/brand.tsx`).
- Final BRTE Vallamai and Teachers Vallamai checklist copy.
- Authorized Google accounts; production Google OAuth client and Supabase project.
- KoboToolbox project owner access and the field that carries the visit reference.
- Any official report template; the PDF + photos ZIP is the current default.

## Known limitations

- The PDF uses standard Latin fonts, so Tamil text shows as `?` in the PDF. The PDF
  says so, and the exact responses are in `classroom-responses.json`. Tamil in the
  PDF would need an embedded Tamil font with proper text shaping.
- Kobo question labels are not fetched; the report shows question names
  (e.g. `class_observed` → "Class observed"). Labels could come from the Kobo API
  with a project token.
