# Prospect Sheet Mapping Template

Use this template when the client provides the real `Prospects` sheet.

## Sheet identity

- Workbook:
- Worksheet tab:
- Environment:

## Required launch columns

| Shared contract field | Real sheet column name | Column letter | Notes |
| --- | --- | --- | --- |
| Submission ID |  |  |  |
| Referral Token |  |  |  |
| Prospect First Name |  |  |  |
| Prospect Last Name |  |  |  |
| Prospect Email |  |  |  |
| Prospect Phone |  |  |  |
| Property Address |  |  |  |
| Comments |  |  |  |
| Confirmation Status |  |  |  |
| Submission Status |  |  |  |
| Received At |  |  |  |

## Normalized fields

| Shared normalized field | Real sheet column name | Column letter | Notes |
| --- | --- | --- | --- |
| Normalized Email |  |  |  |
| Normalized Phone |  |  |  |
| Normalized Address |  |  |  |
| Household Key |  |  |  |

## Idempotency and fraud fields

| Shared contract field | Real sheet column name | Column letter | Notes |
| --- | --- | --- | --- |
| Idempotency Key |  |  |  |
| Source IP Hash |  |  |  |
| Request Fingerprint |  |  |  |
| Device Signature |  |  | Optional |
| Challenge Provider |  |  |  |
| Challenge Outcome |  |  |  |

## Status and audit fields

| Shared contract field | Real sheet column name | Column letter | Notes |
| --- | --- | --- | --- |
| Duplicate Decision |  |  |  |
| Throttle Decision |  |  |  |
| Confirmation Queued At |  |  |  |
| Last Attempt Trace |  |  |  |

## Freeze list

- Columns with formulas that must not be overwritten:
- Columns managed by Apps Script only:
- Columns read by dashboard or reporting jobs:
