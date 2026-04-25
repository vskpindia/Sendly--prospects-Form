# Public Intake Remaining Scope Extraction

Source documents:

- `Referral_engine_requirement_doc.md`
- `docs/plans/2026-04-03-sendly-phase-1-design.md`
- `docs/plans/2026-04-03-sendly-phase-1-implementation.md`

Assumed built already unless the client code proves otherwise:

- internal referrer setup
- workbook and admin-sheet setup
- referral token generation
- referral URLs and QR assets
- welcome email flow
- internal onboarding and operational setup

## 1. Remaining scope summary

The remaining launch-critical scope is the public intake slice only. That means one branded public form hosted on the client subdomain, one narrow submission API, and one private internal writer path that appends canonical prospect rows into the existing `Prospects` sheet safely.

The intake slice is not just HTML. The docs make the backend write path mandatory for launch because the public app must not write directly to Sheets, must not expose Apps Script, and must not treat web-side token or duplicate checks as authoritative. The smallest compliant delivery is:

- branded public referral page at `/ref/[token]`
- secure public submission endpoint
- anti-fraud challenge verification plus request fingerprinting
- signed handoff to a private Apps Script writer
- authoritative write into `Prospects`
- queued confirmation handling for accepted rows
- minimal staging and launch verification

## 2. Must-build now

### Form UI

- Build the branded public referral page and form under the client subdomain, with the referral token taken from the URL and preserved in the submission payload.
- Render branding only from the sanitized `Public Config` snapshot or the client's equivalent already-published public branding source.
- Include the required intake fields from the docs:
  - first name
  - last name
  - email
  - phone
  - property address
  - comments
- Include a hidden honeypot field for bot filtering.
- Include a CAPTCHA or challenge control. Default recommendation: Cloudflare Turnstile because it is low-friction, free enough for this use case, and easy to swap later if the client prefers another provider.
- Show clear success and failure states for:
  - invalid token
  - duplicate or throttled submission
  - failed challenge verification
  - generic submission failure
- Keep the page limited to intake only. Do not add dashboard, self-service, funnel reporting, or admin features.

### Backend endpoint

- Build a public submission route that accepts the form payload and applies request guards before any internal write attempt.
- Reject bad method, disallowed origin, oversize payloads, malformed payloads, and obvious bad token format early.
- Generate or pass through request metadata needed by the private writer:
  - idempotency key
  - dedupe fingerprint
  - source IP hash
  - device signature
  - request fingerprint
- Forward the canonical payload to the private Apps Script writer through a signed internal request.
- Return user-safe responses without exposing internal workbook IDs, Apps Script URLs, or signing details.

### Security/validation

- Apply schema validation and normalization before delegation.
- Sanitize every free-text field to prevent spreadsheet formula injection.
- Enforce honeypot rejection or silent discard.
- Verify a challenge token server-side before writer delegation. Keep the provider behind an adapter so Turnstile, hCaptcha, or reCAPTCHA can be swapped later.
- Enforce allowed-origin checks and payload-size limits.
- Add request rate limiting at the public endpoint.
- Capture fraud signals used later for review or suppression:
  - source IP hash
  - device signature
  - request fingerprint
  - challenge-verification outcome
- Treat web-side duplicate and throttle checks as advisory only if they are used for UX. The private writer must rerun authoritative checks against live sheet state.
- Verify private-writer requests with timestamp, key ID, and body signature. Reject stale or invalid signatures before any sheet read or write.
- Redact public runtime logs. Do not log raw payloads, normalized prospect data, workbook IDs, secrets, or request signatures.

### Google Sheets write/integration

- Reuse the client's existing workbook split if it matches the docs:
  - business-data workbook contains only `Referrers` and `Prospects`
  - admin workbook contains `Config`, `Email Settings`, `Public Config`, logs, errors, and helper tabs
- Add or confirm the private Apps Script writer that:
  - validates the referral token against live `Referrers`
  - acquires `LockService`
  - reserves the idempotency key in `Submission Ledger`
  - reruns duplicate and throttle checks against live `Prospects`
  - assigns a submission ID
  - appends exactly one canonical row to `Prospects`
  - appends one log row
  - returns the recorded outcome for replays
- Keep writes append-only.
- Do not let the public runtime append directly to Sheets.
- If the client's engine already has helper tabs or ledger behavior, adapt to that instead of replacing it.

### Email/confirmation behavior

- Reuse the existing sender identity, templates, and email infrastructure already present in the engine.
- On accepted non-throttled submissions, write `Confirmation Status = Pending`.
- On throttled or rejected submissions, suppress confirmation delivery.
- Deliver confirmation emails from an internal batch job, not inside the public request path.
- If the client already has a general mail runner or trigger framework, extend it instead of creating a parallel email system.

### Deployment

- Deploy the public app on the client subdomain with valid TLS.
- Configure public runtime secrets in the hosting environment, not in the repo or sheets.
- Configure anti-fraud challenge secrets and site keys in the hosting environment.
- Configure the private writer endpoint and signing secrets.
- Confirm the public site reads only sanitized branding/public config data.
- Keep intake inactive until staging smoke passes.

### Testing

- Automate the intake slice as much as possible. The docs explicitly push negative-path policy, signature checks, sanitization, replay handling, and concurrency handling into automated tests instead of manual repetition.
- Minimum automated coverage for launch:
  - submission schema validation
  - formula sanitization
  - form rendering
  - request guards
  - challenge verification
  - invalid token rejection
  - duplicate and throttle behavior
  - private writer auth
  - idempotency replay behavior
  - near-concurrent submission behavior
  - queued confirmation behavior
  - runtime log redaction
- Minimal manual checks for launch:
  - visual check on current desktop and mobile
  - one staging or preview accepted submission
  - one check that `Confirmation Status = Pending` becomes sent through the internal batch
  - one check that the public deployment does not expose workbook IDs or raw admin config

## 3. Can be deferred

- `snapshot-backed route UX`
- click tracking
- leaderboard and funnel reporting
- dashboard refresh logic tied to prospect data
- manual attribution
- suspicious referral review flows
- prospect status operations beyond the initial submission state
- referrer self-service portal
- CRM or webhook integrations
- reward or incentive logic

These are either explicitly optional for intake launch or are later-phase operational features in the docs. None of them should block the first intake release unless the client specifically says they already depend on them.

## 4. Required inputs I need from the client

### codebase items

- referral engine repo or code bundle
- Apps Script project structure and deployment details
- current public web app, if any
- existing email sending modules and trigger runners
- any current request-signing or internal API helper code
- any existing prospect submission code, even if incomplete
- current environment variable names and secret-loading pattern

### deployment/environment items

- target subdomain for the hosted form
- hosting platform details, expected environment variable names, and deployment workflow
- preferred anti-fraud provider, if the client has one
- Apps Script web app or execution endpoint details used for private internal calls
- secret rotation expectations for the web-to-GAS signing secret
- allowed origins for submission
- payload size or rate-limit constraints the client wants
- staging or preview environment availability

### Google Sheet items

- live `Prospects` sheet headers
- live `Referrers` sheet headers relevant to token validation
- whether `Submission Ledger` already exists
- whether `Public Config` is already published and what fields it contains
- whether `Email Settings` already contains prospect confirmation templates
- any formulas, protected ranges, triggers, or helper columns in `Prospects` that must not be broken
- whether suspicious-review flags or fraud-review columns already exist in `Prospects`

## 5. Prospect sheet contract to verify

### required columns

The docs expect these intake-critical columns in `Prospects`:

- `Submission ID`
- `Received At` or equivalent timestamp
- `Referral Token`
- `Referrer ID`
- `Referrer Name`
- `Prospect First Name`
- `Prospect Last Name`
- `Prospect Email`
- `Prospect Phone`
- `Property Address`
- `Comments`
- `Idempotency Key`
- `Dedupe Fingerprint`
- `Submission Status`
- `Confirmation Status`
- `Confirmation Sent At`
- `Source IP Hash`
- `Device Signature`
- `Request Fingerprint`
- `Challenge Outcome` or an equivalent fraud-verification field if the client wants the challenge result persisted
- `Suspicious Flags`
- `Requires Manual Review`

### normalized fields

Verify that the sheet has fields, or a safe place to add fields, for:

- `Normalized Email`
- `Normalized Phone`
- `Normalized Address`
- `Household Key`

These are needed for reliable dedupe and throttle behavior from the docs.

### idempotency / dedupe fields

Verify the contract for:

- `Idempotency Key`
- `Dedupe Fingerprint`
- `Submission ID`
- `Submission Ledger` helper tab fields such as:
  - idempotency key
  - submission ID
  - result status
  - prospect row reference
  - locked at
  - last updated at

If the client engine already uses different names for these, keep the existing structure and map to it instead of forcing a rename.

### status fields

Verify at minimum:

- `Submission Status`
- `Confirmation Status`
- `Confirmation Sent At`

For intake launch, the minimum required behavior is:

- accepted non-throttled rows land with `Confirmation Status = Pending`
- throttled rows are still logged but do not queue confirmation
- replayed requests do not create a second canonical prospect row

## 6. Integration assumptions to confirm

- The client engine already owns `Referrers`, token generation, QR generation, welcome emails, and workbook setup.
- The client is fine with reusing the existing Apps Script project as the private writer surface instead of creating a second backend.
- The current `Prospects` sheet is the canonical destination for new submissions.
- The client wants the branded intake page on a custom subdomain and not a third-party form product.
- The client already has or is willing to add a `Public Config` publication path for safe branding data.
- The client is okay with queued confirmation delivery instead of sending confirmation synchronously during submission.
- The client is okay with Cloudflare Turnstile as the default CAPTCHA unless they specify another provider later.
- Optional route snapshot UX and click tracking are off unless the client explicitly asks for them.

## 7. Open questions for the client

- Does the current codebase already have any prospect submission endpoint or private writer stub?
- What is the exact live structure of the `Prospects` sheet today?
- Does `Submission Ledger` already exist, and if not, can it be added to the admin workbook?
- Is there already a prospect confirmation email template in `Email Settings`?
- Should invalid tokens return a clean not-found page on the route, or is submission-time rejection sufficient for launch?
- What exact duplicate and throttle rules does the client want to enforce on day one:
  - email only
  - email and phone
  - email, phone, address, and household
- What is the desired throttle window?
- What exact success message should the public form show after an accepted submission?
- Does the client want Cloudflare Turnstile, hCaptcha, reCAPTCHA, or just a generic anti-bot hook with the provider decided later?
- Which domain and environment will be used for staging and production?
- Are there any existing formulas, automations, or downstream consumers attached to `Prospects` that constrain how new columns can be added?
- Does the client want silent honeypot rejection or a generic success response for bot-like submissions?

## 8. Fastest implementation order

1. Inspect the client codebase and live sheet structure first. Confirm what already exists for `Prospects`, `Submission Ledger`, `Public Config`, and internal mail delivery.
2. Freeze the sheet contract. Do not code the form or private writer until the real `Prospects` columns and helper-tab constraints are known.
3. Build or adapt the shared submission schema and normalization rules around the actual sheet contract.
4. Build the branded `/ref/[token]` page and form using only sanitized public branding data.
5. Build the public submission route with request guards, challenge verification, sanitization, rate limiting, and signed private-writer delegation.
6. Build or adapt the private Apps Script submission writer so it validates the token against live `Referrers`, locks, reserves idempotency, reruns duplicate and throttle checks, records fraud signals, and appends one canonical row.
7. Hook accepted rows into the existing internal confirmation email path, using `Confirmation Status = Pending` and a queued batch send.
8. Add automated tests around the highest-risk flows first:
   - failed challenge verification
   - invalid token
   - replay
   - duplicate and throttled submission
   - signature rejection
   - concurrency
   - pending confirmation
   - log redaction
9. Run one preview or staging submission end to end and verify the actual row, status fields, and queued confirmation behavior.
10. Deploy to the client subdomain only after TLS, env vars, writer auth, and the staging smoke pass are complete.
