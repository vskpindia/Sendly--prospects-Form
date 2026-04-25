# Sendly Intake — Column Mapping Integration Prompt

> **Instructions for the client:** Fill in the three tables below with your actual Google Sheet column layout, then give this entire document to your AI coding agent as a prompt.

---

## Task

Update the Sendly public intake codebase so it reads from and writes to our actual Google Sheet columns instead of the default assumed layout. There are exactly **3 files** that contain hardcoded column positions and tab names. All changes are index updates, range string updates, and tab name updates — no logic changes needed.

---

## Our Actual Sheet Layout

### Sheet 1: Referrers Tab

**Workbook:** The business-data workbook (`SENDLY_SHEET_ID`)  
**Tab name:** `__REFERRERS_TAB_NAME__`

<!-- Replace the placeholder values below with your actual column letters -->

| Data Field     | Column Letter |
|----------------|---------------|
| Customer ID    | `__COL__`     |
| First Name     | `__COL__`     |
| Last Name      | `__COL__`     |
| Referral Token | `__COL__`     |

### Sheet 2: Submissions Tab

**Workbook:** The business-data workbook (`SENDLY_SHEET_ID`)  
**Tab name:** `__SUBMISSIONS_TAB_NAME__`

<!-- Replace the placeholder values below with your actual column letters, in order from left to right. If a column doesn't exist in your sheet, write SKIP. If you have extra columns, add them at the end. -->

| Data Field            | Column Letter |
|-----------------------|---------------|
| Submission ID         | `__COL__`     |
| Received At           | `__COL__`     |
| Referral Token        | `__COL__`     |
| Referrer ID           | `__COL__`     |
| Referrer Name         | `__COL__`     |
| Prospect First Name   | `__COL__`     |
| Prospect Last Name    | `__COL__`     |
| Prospect Email        | `__COL__`     |
| Prospect Phone        | `__COL__`     |
| Property Address      | `__COL__`     |
| Comments              | `__COL__`     |
| Idempotency Key       | `__COL__`     |
| Dedupe Fingerprint    | `__COL__`     |
| Submission Status     | `__COL__`     |
| Confirmation Status   | `__COL__`     |
| Confirmation Sent At  | `__COL__`     |
| Source IP Hash        | `__COL__`     |
| Device Signature      | `__COL__`     |
| Request Fingerprint   | `__COL__`     |
| Suspicious Flags      | `__COL__`     |
| Requires Manual Review| `__COL__`     |
| Normalized Email      | `__COL__`     |
| Normalized Phone      | `__COL__`     |
| Normalized Address    | `__COL__`     |
| Household Key         | `__COL__`     |

### Sheet 3: Public Config Tab

**Workbook:** The admin workbook (`SENDLY_ADMIN_SHEET_ID`)  
**Tab name:** `__PUBLIC_CONFIG_TAB_NAME__`

| Data Field   | Column Letter |
|--------------|---------------|
| Key Name     | `__COL__`     |
| Value        | `__COL__`     |

---

## Files to Update

### File 1: `apps/web/src/adapters/token-validator/google-sheets-token-validator.ts`

**What this file does:** Reads the Referrers sheet to validate a referral token and extract the referrer's name and ID.

**Current assumptions (update these):**

- Tab name is hardcoded as `"Referrers"` in the range string `Referrers!A:H`
- The range reads columns A through H — adjust the ending column to match the rightmost column you listed for the Referrers tab above
- Token is at **index 7** (Column H): `rows[i][7]`
- Customer ID is at **index 0** (Column A): `rows[i][0]`
- First Name is at **index 1** (Column B): `rows[i][1]`
- Last Name is at **index 2** (Column C): `rows[i][2]`

**How to update:**
1. Replace the tab name in the range string with `__REFERRERS_TAB_NAME__`
2. Convert each column letter from the Referrers table above to a 0-based index (A=0, B=1, C=2, ..., H=7, etc.)
3. Update `rows[i][7]` to `rows[i][TOKEN_INDEX]`
4. Update `rows[i][0]` to `rows[i][CUSTOMER_ID_INDEX]`
5. Update `rows[i][1]` to `rows[i][FIRST_NAME_INDEX]`
6. Update `rows[i][2]` to `rows[i][LAST_NAME_INDEX]`
7. Update the range ending column letter to cover all needed columns

---

### File 2: `apps/web/src/adapters/prospect-writer/google-sheets-prospect-writer.ts`

**What this file does:** Writes new submission rows to the Submissions sheet, checks for idempotent replays and duplicate emails.

**Current assumptions (update these):**

- Tab name is hardcoded as `"Submissions"` in `this.sheetName` (line ~52)
- The append range is `Submissions!A:Y` — adjust to match your actual column range
- The `row` array (lines ~106–132) writes 25 values in this exact positional order:
  ```
  [0]  Submission ID
  [1]  Received At (timestamp)
  [2]  Referral Token
  [3]  Referrer ID
  [4]  Referrer Name
  [5]  First Name
  [6]  Last Name
  [7]  Email
  [8]  Phone
  [9]  Property Address
  [10] Comments
  [11] Idempotency Key
  [12] Dedupe Fingerprint (Household Key)
  [13] Submission Status ("Accepted")
  [14] Confirmation Status ("Pending")
  [15] Confirmation Sent At (empty string)
  [16] Source IP Hash
  [17] Device Signature
  [18] Request Fingerprint
  [19] Suspicious Flags (empty string)
  [20] Requires Manual Review (empty string)
  [21] Normalized Email
  [22] Normalized Phone
  [23] Normalized Address
  [24] Household Key
  ```
- `findByIdempotencyKey` reads range `Submissions!A:O` and checks `rows[i][11]` for the Idempotency Key and `rows[i][14]` for Confirmation Status
- `findByNormalizedEmail` reads range `Submissions!V:V` (the Normalized Email column)
- `updateConfirmationStatus` updates cell `O{row}` (column O = Confirmation Status)

**How to update:**
1. Change `this.sheetName` to `__SUBMISSIONS_TAB_NAME__`
2. Reorder the `row` array so each value lands in the correct column position according to the Submissions table above. If a column is marked SKIP, remove it from the array. If the client has extra columns between existing ones, insert empty strings `""` as spacers.
3. Update `findByIdempotencyKey`:
   - Change the range to cover columns A through at least the Confirmation Status column
   - Update `rows[i][11]` to the 0-based index of the Idempotency Key column
   - Update `rows[i][14]` to the 0-based index of the Confirmation Status column
4. Update `findByNormalizedEmail`:
   - Change `V:V` to the actual column letter of Normalized Email
5. Update `updateConfirmationStatus`:
   - Change the cell reference `O${rowIndex}` to use the actual column letter of Confirmation Status

---

### File 3: `apps/web/src/adapters/public-config/google-sheets-public-config-provider.ts`

**What this file does:** Reads the Public Config tab to get branding/copy for the referral form.

**Current assumptions (update these):**

- Tab name is hardcoded as `"Public Config"` in the range string `Public Config!A:B`
- Key names are in column A (index 0)
- Values are in column B (index 1)

**How to update:**
1. Replace the tab name in the range string with `__PUBLIC_CONFIG_TAB_NAME__`
2. Update column indices if key/value are not in columns A and B

---

## Verification

After making the changes, run:

```bash
npx vitest run apps/web/tests/google-sheets-token-validator.test.ts apps/web/tests/google-sheets-public-config.test.ts apps/web/tests/google-sheets-confirmation-queue.test.ts apps/web/tests/container-mode.test.ts
```

All tests should still pass because they mock the Google Sheets API — the column indices are only exercised against real sheets.

To verify against real sheets, start the dev server and run:

```bash
node apps/web/test-referral.mjs
```

Expected: `{ "status": "Accepted", "replayed": false }` with Referrer ID and Referrer Name populated in the Google Sheet row.
