**Sendly Referral Engine**

Project Handoff & Status Summary v3 — Phase 1

Updated: April 6, 2026

# **1\. Project Overview**

| Item | Detail |
| :---- | :---- |
| Developer | sunilkolluru.sk@gmail.com |
| Client Account | uruguay.k@gmail.com |
| Host Sheet | Sendly Engine Host (bound script) |
| Registry Sheet | Sendly Master Registry |
| Script Version | 1 (APPROVED\_LIBRARY\_VERSION) |
| Architecture | Multi-client, script property driven, Google Apps Script |
| Environment | DEV — transition to PROD when Base URL ready |
| Phase | Phase 1 — Core Engine |
| Total .gs Files | 22 (20 original \+ JobService.gs \+ Sidebar.html) |

# **2\. What Is Complete**

## **2.1 Infrastructure & Setup**

| Component | Detail | Status |
| :---- | :---- | :---- |
| Master Registry Sheet | Client Registry \+ Audit Log tabs | ✅ Complete |
| Script Properties | MASTER\_REGISTRY\_ID, ONBOARDING\_ROOT\_FOLDER\_ID, APPROVED\_LIBRARY\_VERSION, CLIENT\_ID | ✅ Complete |
| Host Sheet \+ clasp | Bound script, all files pushed via clasp CLI | ✅ Complete |
| Admin security check | dispatchMenuAction validates email against registry Column C \+ D | ✅ Complete |
| CLIENT\_ID auto-update | masterSetupForClient() now sets CLIENT\_ID in Script Properties on every onboard | ✅ Complete |
| Job Status sheet | 10-column sheet added to Logs workbook, seeded in seedHeaders\_() | ✅ Complete |

## **2.2 Client Onboarding**

| Component | Detail | Status |
| :---- | :---- | :---- |
| Full onboarding flow | Registry → Drive folder → 4 workbooks → all sheets → headers → defaults | ✅ Complete |
| Lifecycle state machine | Draft → Setup In Progress → Ready for Onboarding → Active | ✅ Complete |
| Sheet schema frozen | 18-col Referrers, 23-col Prospects, column-based Config, all seeded | ✅ Complete |
| Templates seeded | 4 default templates (welcome, confirmation, followup1, followup2) | ✅ Complete |
| Merge Variables seeded | 9 variables pre-populated on onboarding | ✅ Complete |
| Lookup Lists seeded | 5 lists pre-populated on onboarding | ✅ Complete |

## **2.3 Core Engine Functions**

| Function | Detail | Status |
| :---- | :---- | :---- |
| generateReferralLinksForClient() | Crypto-safe token, secure ID, referral URL, Status=Invited, job tracking wired. Variable ordering bug fixed. | ✅ Complete |
| generateQRCodesForClient() | Primary \+ fallback QR API, Drive storage, content-type validation, job tracking | ✅ Complete |
| sendWelcomeEmailsForClient() | Template-based, merge vars, brand settings, quota check, job tracking | ✅ Complete |
| sendProspectConfirmationForClient() | Confirmation email with quota check | ✅ Complete |
| registerProspect() | All 23 columns, sanitize, validate, token check, throttle, duplicate check | ✅ Complete |
| refreshDashboardForClient() | KPIs \+ per-referrer counts \+ leaderboard, time guard | ✅ Complete |
| renderTemplate() | Template Code lookup, Enabled check, all merge vars, preheader | ✅ Complete |
| getBrandSettings() | From Email, Reply-To, Company Name from Brand Settings sheet | ✅ Complete |

## **2.4 Job Tracking Service — JobService.gs**

| Function | Detail | Status |
| :---- | :---- | :---- |
| startJob() | Creates Job Status row, stores CURRENT\_JOB\_ID in Script Properties | ✅ Complete |
| updateJobProgress() | Updates processed/skipped/errors/notes every N rows | ✅ Complete |
| completeJob() | Sets Status=Complete, clears CURRENT\_JOB\_ID | ✅ Complete |
| failJob() | Sets Status=Error with reason, clears CURRENT\_JOB\_ID | ✅ Complete |
| getCurrentJobStatus() | Reads last row from Job Status sheet for sidebar polling | ✅ Complete |
| Auto-create Job Status sheet | startJob() auto-creates sheet if missing (null guard added) | ✅ Complete |

## **2.5 Security & Validation**

| Fix | Detail | Status |
| :---- | :---- | :---- |
| Crypto-safe token generation | UUID-seeded, replaces Math.random() | ✅ Complete |
| sanitizeSubmission() in registerProspect | Formula injection stripped before any write | ✅ Complete |
| validateProspectSubmission() called | Required fields, email, phone validated | ✅ Complete |
| Token validation in registerProspect | Invalid token calls rejectInvalidTokenAttempt() | ✅ Complete |
| checkThrottleWindowForClient() called | Rate limiting active, config key fixed to Throttle Hours | ✅ Complete |
| Admin email check in dispatchMenuAction | Unauthorized users blocked with clear message | ✅ Complete |
| QR response content-type validation | Rejects non-image API responses | ✅ Complete |

## **2.6 Bugs Fixed This Session**

| Bug | Root Cause | Fix |
| :---- | :---- | :---- |
| generateFriendlyReferralToken run directly | Function selector in Apps Script editor set to wrong function | Run from Sendly Engine menu or select generateReferralLinks in dropdown |
| Variable ordering in generateReferralLinksForClient | sheet used before declaration — sheet.getLastRow() called before var sheet \= getReferrersSheet() | Reordered: requireWorkbookIds → getReferrersSheet → getLastRow → startJob |
| CLIENT\_ID not updated after onboarding | masterSetupForClient() never called setProperty('CLIENT\_ID') | Added PropertiesService.getScriptProperties().setProperty('CLIENT\_ID', clientId) at end of masterSetupForClient |
| appendRow null error in startJob | Job Status sheet didn't exist in Logs workbook for existing clients | Added null guard in startJob() with auto-create of Job Status sheet |

## **2.7 Code Analysis — Issues Found (6-Min Clause & Batch/Trigger)**

Full analysis performed on: ReferralService, QRService, EmailService, TriggerService, LogService, ProspectService.

| \# | Issue | File | Severity | Status |
| :---- | :---- | :---- | :---- | :---- |
| 1 | WIP zip still has old variable ordering bug in ReferralService. Confirm local .gs file has the fix applied. | ReferralService.gs | Critical | Verify in editor |
| 2 | Timeout exits loop and calls completeJob() — Job Status shows Complete even on a partial timed-out run. Should show Partial so operator knows another run is needed. | ReferralService.gs, QRService.gs, EmailService.gs | Medium | Fix Pending |
| 3 | refreshDashboardForClient() has a time guard but no job tracking. Inconsistent with all other batch functions. | LogService.gs | Low | Fix Pending |
| 4 | installApprovedTriggers() is declared TWICE in TriggerService.gs. First declaration is incomplete. Duplicate causes unpredictable behavior in Apps Script. | TriggerService.gs | Critical | Delete first declaration |
| 5 | No auto-resume trigger for generateReferralLinksForClient or generateQRCodesForClient. If either times out, operator must manually re-run from menu. | TriggerService.gs | Low | Acceptable Phase 1 — Phase 2 fix |
| 6 | TRIGGER\_CLIENT\_ID is a single Script Property. Onboarding a new client overwrites the previous client trigger target. All triggers fire against last-onboarded client only. | TriggerService.gs | Medium | Document now — fix before multi-client go-live |
| 7 | backupSystemLog() references clientContext.logsFolderId which does not exist. Correct key is primaryFolderId. Weekly backup trigger throws silently every run. | LogService.gs | Critical | Change logsFolderId to primaryFolderId |

**6-Minute Clause Coverage**

| Function | Time Guard | Threshold | On Timeout |
| :---- | :---- | :---- | :---- |
| generateReferralLinksForClient | Yes | 270,000ms (4.5 min) | updateJobProgress \+ break |
| generateQRCodesForClient | Yes | 270,000ms (4.5 min) | updateJobProgress \+ break |
| sendWelcomeEmailsForClient | Yes | 270,000ms (4.5 min) | updateJobProgress \+ break |
| refreshDashboardForClient | Yes — no job tracking | 270,000ms (4.5 min) | logSystemEvent \+ break only |
| registerProspect | N/A — single row write | — | No loop, no guard needed |
| backupSystemLog | MISSING | — | Could hang on large log files |

**Auto-Trigger Coverage**

| Trigger | Schedule | Function Called | Notes |
| :---- | :---- | :---- | :---- |
| resumeWelcomeEmailsTrigger | Daily 8am | sendWelcomeEmailsForClient | Fully covered — resumes pending emails |
| runScheduledFollowUpsTrigger | Daily 9am | runScheduledFollowUps | Phase 2 stub — safe no-op currently |
| backupSystemLogTrigger | Weekly | backupSystemLog | Bug Issue 7 — wrong folder ID, fix needed |
| generateReferralLinks resume | None | — | Manual re-run required after timeout |
| generateQRCodes resume | None | — | Manual re-run required after timeout |

# **3\. What Is Remaining — Phase 1**

## **3.1 PRE-LIVE Requirements (Must complete before first real client)**

| Item | Detail | Status |
| :---- | :---- | :---- |
| Column Ownership Standard | Visual color coding (white=editable, blue=system, grey=derived) \+ protected ranges applied during onboarding via seedHeaders\_() and setColumnProtections\_() | ⏳ Pending |
| Legend Tab | Add a 'Legend' tab to each workbook explaining column color coding | ⏳ Pending |

## **3.2 Live Sidebar**

| Item | Detail | Status |
| :---- | :---- | :---- |
| Sidebar.html | Code exists in WIP — needs end-to-end test | 🔄 Testing |
| getSidebarData() in Main.gs | Code exists — returns job status \+ KPI snapshot | 🔄 Testing |
| showSidebar() in Main.gs | Code exists — opens sidebar from menu | 🔄 Testing |
| End-to-end sidebar test | Run a batch job and watch progress update live | ⏳ Pending |

## **3.3 Looker Studio — Resume**

| Item | Detail | Status |
| :---- | :---- | :---- |
| Fix Emails Sent scorecard | Change aggregation from Sum to Count | ⏳ Pending |
| Add bar chart — Referrers by Category | Dimension: Category, Metric: Customer ID Count | ⏳ Pending |
| Complete Page 1 | Align all scorecards in one row | ⏳ Pending |
| Build Page 2 — Leaderboard | Table: Customer ID, Name, Referrals, Won, Conversion Rate | ⏳ Pending |
| Build Page 3 — Prospects Pipeline | Pie: Status, Line: Submissions over time, Donut: Duplicate Results | ⏳ Pending |

## **3.4 Client Access & Data Privacy SOP**

| Item | Detail | Status |
| :---- | :---- | :---- |
| Looker Studio ownership | Build report while logged into client's Google account OR client grants temporary Editor access then revokes after approval | ⏳ Pre-live SOP |
| Data Processing Agreement (DPA) | Must be signed before engaging any real paying client | ⏳ Pre-live |
| Access revocation | After setup, client removes Sendly editor access from all Sheets and Looker Studio | ⏳ Pre-live SOP |

## **3.5 Code Fixes — Outstanding (Not Yet Implemented)**

The following issues were identified during code analysis and have NOT been fixed yet. All must be resolved before go-live.

**Critical — Fix Immediately**

| \# | Issue | File | What To Fix |
| :---- | :---- | :---- | :---- |
| 1 | installApprovedTriggers() declared TWICE. First incomplete declaration must be deleted. Causes unpredictable trigger behavior. | TriggerService.gs | Delete the first declaration (lines 1-7). Keep only the second complete version. |
| 2 | backupSystemLog() uses clientContext.logsFolderId which does not exist. Weekly backup trigger throws silently every run. | LogService.gs | Change clientContext.logsFolderId to clientContext.primaryFolderId |
| 3 | Timeout in batch functions calls completeJob() showing Status=Complete even on partial runs. Operator cannot tell if another run is needed. | ReferralService.gs, QRService.gs, EmailService.gs | Pass notes string Partial — timed out at row X to completeJob() when time guard triggers the break |

**Lifecycle Status — Gaps**

| \# | Issue | Detail | Fix |
| :---- | :---- | :---- | :---- |
| 4 | Active status never set automatically | After masterSetupForClient() completes, status stays Ready for Onboarding. Every menu action then throws a lifecycle error because dispatchMenuAction requires Active. Must be set manually in the Registry. | Either auto-set Active at end of masterSetupForClient() after verifySetupForClient\_() passes, OR document clearly as a required manual step in onboarding checklist |
| 5 | registerProspect() never updates referrer status | When a prospect submits via a referral link, the referrer Status column stays Invited forever. It should update to Lead Submitted. Makes referral lifecycle tracking useless. | After successful appendRow in registerProspect(), find the referrer row by token and set Status \= Lead Submitted |
| 6 | Link Clicked status never tracked | Referral lifecycle has Invited → Link Clicked but doGet() never writes back to the Referrers sheet when someone opens a referral URL. | Phase 2 item — acceptable for now. Document as known gap. |
| 7 | Paused / Disabled / Archived statuses defined but no code handles them | Constants.js defines these states. No function checks for them or acts on them. A Paused client would still run menu actions if status accidentally set. | Add Paused, Disabled, Archived to blocked states in validateExecutionContext() |

**Audit Log — Completely Empty**

logRegistryAudit() is fully built in RegistryService.gs but is never called anywhere. The Audit Log sheet is always blank.

| \# | Where to Call | Event Type | Detail |
| :---- | :---- | :---- | :---- |
| 8 | registerClient() — end of function | CLIENT\_REGISTERED | Log every new client registration with initial Draft status |
| 9 | updateClientRegistryRecord() — when lifecycleStatus changes | LIFECYCLE\_CHANGE | Log old status → new status. Most important audit event. |
| 10 | dispatchMenuAction() — after identity confirmed | MENU\_ACTION | Log which admin ran which action and when |
| 11 | dispatchMenuAction() — in catch block after access denied | ACCESS\_DENIED | Log unauthorized access attempts with email and action |
| 12 | masterSetupForClient() — on completion | SETUP\_COMPLETE | Log when full client setup finishes successfully |
| 13 | installApprovedTriggers() — on completion | TRIGGERS\_INSTALLED | Log when triggers are installed or changed |

**Summary — Fix Priority Order**

| Priority | Issue \# | Description | Effort |
| :---- | :---- | :---- | :---- |
| 1 — Critical | \#1 | Delete duplicate installApprovedTriggers declaration | 2 min |
| 2 — Critical | \#2 | Fix backupSystemLog wrong folder ID | 2 min |
| 3 — Critical | \#4 | Auto-set Active after onboarding OR add to checklist clearly | 10 min |
| 4 — High | \#3 | Fix timeout showing Complete instead of Partial | 15 min |
| 5 — High | \#8-13 | Wire up all logRegistryAudit() call sites | 30 min |
| 6 — Medium | \#5 | registerProspect updates referrer to Lead Submitted | 20 min |
| 7 — Medium | \#7 | Block Paused/Disabled/Archived in validateExecutionContext | 10 min |
| 8 — Low | \#6 | Link Clicked tracking in doGet | Phase 2 |

# **4\. Phase 3 Roadmap**

| Item | Description | Trigger |
| :---- | :---- | :---- |
| Looker Studio API Automation | Programmatically copy master report and repoint data sources to new client Sheet IDs during onboarding via UrlFetchApp | Active client base \> 10 |
| Referrer Self-Service Portal | Magic link login for referrers to view their link, QR, and stats | Phase 2 |
| Reward & Incentive Engine | Automated reward triggers on prospect conversion | Phase 2 |
| CRM / Webhook Integration | POST to HubSpot, Zapier, or Make on form submission | Phase 2 |

