var TEST_MODE_PROPERTY_KEY_ = "SENDLY_TEST_MODE";

var REGISTRY_HEADERS_ = [
  "Client ID",
  "Client Name",
  "Primary Admin Email",
  "Backup Admin Emails",
  "Primary Folder ID",
  "Environment",
  "Lifecycle Status",
  "Feature Flags",
  "Approved Library Version",
  "Intake Domain",
  "Master Data ID",
  "Configs ID",
  "Email Settings ID",
  "Logs ID",
  "Setup Date",
  "Last Activity",
  "Notes"
];

var REGISTRY_AUDIT_HEADERS_ = ["Timestamp", "Client ID", "Event"];
var TOKEN_INDEX_HEADERS_ = [
  "Friendly Referral Token",
  "Client ID",
  "Master Data ID"
];

var BASE_CLIENT_OPTIONS_ = {
  clientId: "client-0408",
  clientName: "Sample Realty",
  adminEmail: "admin@example.com",
  backupAdminEmails: ["backup@example.com"],
  approvedLibraryVersion: "1.0.0",
  environment: "sandbox",
  featureFlags: ["submissions", "referrals", "admin"],
  intakeDomain: "intake.example.com"
};

var TEST_SIGNING_SECRET_ = "sendly-phase-c-test-secret";
var BASE_PRIVATE_WRITER_PAYLOAD_ = {
  referralToken: "TOKEN1234",
  challengeToken: "turnstile-pass-token",
  idempotencyKey: "idem-shared-001",
  sourceIpHash: "ip-hash-shared-001",
  requestFingerprint: "fp-shared-001",
  name: "Jordan Lee",
  email: "Jordan@example.com",
  phone: "(555) 222-3333",
  mailingAddress: "55 Market St",
  propertyAddress: "9 Elm St",
  isPrimaryPropertyProtest: "Yes",
  additionalProperties: ["11 Oak Ave", "13 Pine Rd"],
  submitterRole: "Owner",
  selfReportedReferral: "Neighbor",
  termsAgreedAt: "2026-04-11T12:00:00.000Z"
};

function cloneScenarioObject_(value) {
  return JSON.parse(JSON.stringify(value));
}

function buildDoPostPayload_(overrides) {
  var payload = cloneScenarioObject_(BASE_PRIVATE_WRITER_PAYLOAD_);
  Object.keys(overrides || {}).forEach(function(key) {
    payload[key] = overrides[key];
  });
  return {
    timestamp: "__NOW__",
    nonce: "scenario-nonce",
    keyId: "web-v1",
    signature: "__AUTO__",
    payload: payload
  };
}

var TEST_FIXTURES_ = {
  "base-client": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    referrers: [],
    prospects: []
  },
  "submission.valid-clean": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    referrers: [
      {
        referralToken: "VALIDTOKEN1",
        status: "Invited"
      }
    ],
    prospects: []
  },
  "submission.throttled-repeat": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    referrers: [
      {
        referralToken: "VALIDTOKEN1",
        status: "Active"
      }
    ],
    prospects: [
      {
        email: "throttle@example.com",
        phone: "+15551234567",
        propertyAddress: "1 Main St",
        receivedAt: "2026-04-09T10:00:00.000Z"
      }
    ]
  },
  "submission.invalid-token": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    referrers: [],
    prospects: []
  },
  "submission.dry-run": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    scriptProperties: {
      SENDLY_SIGNING_SECRET: TEST_SIGNING_SECRET_
    },
    referrers: [
      {
        customerId: "CUST-001",
        firstName: "Ava",
        lastName: "Stone",
        email: "ava@example.com",
        referralToken: "TOKEN1234",
        internalSecureId: "SECURE-001",
        referralLink: "https://referrals.example.com/?ref=TOKEN1234",
        linkGenerated: true,
        status: "Active"
      }
    ],
    prospects: []
  },
  "admin.unauthorized-menu": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: "not-an-admin@example.com"
  },
  "admin.no-active-client-menu": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    scriptProperties: {
      CLIENT_ID: ""
    }
  },
  "admin.paused-menu": {
    client: Object.assign({}, BASE_CLIENT_OPTIONS_, {
      lifecycleStatus: "Paused"
    }),
    useCurrentAdminEmail: true,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    referrers: [
      {
        customerId: "CUST-PAUSE-01",
        firstName: "Pia",
        lastName: "Pause",
        email: "pia@example.com",
        referralToken: "PAUSE001",
        internalSecureId: "SEC-PAUSE-01",
        referralLink: "https://referrals.example.com/?ref=PAUSE001",
        linkGenerated: true,
        qrGenerated: true,
        welcomeEmailSent: false,
        status: "Invited"
      }
    ],
    prospects: []
  },
  "onboarding.full-client-setup": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    referrers: [],
    prospects: []
  },
  "onboarding.rerun-existing-workspace": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    referrers: [],
    prospects: []
  },
  "onboarding.missing-sheet-recovery": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    referrers: [],
    prospects: [],
    removeSheets: [
      {
        workbookRole: "MASTER_DATA",
        sheetName: "Referrers"
      },
      {
        workbookRole: "LOGS",
        sheetName: "Errors"
      }
    ]
  },
  "email.bulk-welcome-quota-exhausted": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    scriptProperties: {
      MOCK_GMAIL_QUOTA: "2"
    },
    referrers: [
      {
        customerId: "CUST-Q01",
        firstName: "Quota",
        lastName: "One",
        email: "sshanto785@gmail.com",
        referralToken: "QTOKEN01",
        referralLink: "https://referrals.example.com/?ref=QTOKEN01",
        linkGenerated: true,
        welcomeEmailSent: false,
        status: "Invited"
      },
      {
        customerId: "CUST-Q02",
        firstName: "Quota",
        lastName: "Two",
        email: "sshanto785@gmail.com",
        referralToken: "QTOKEN02",
        referralLink: "https://referrals.example.com/?ref=QTOKEN02",
        linkGenerated: true,
        welcomeEmailSent: false,
        status: "Invited"
      },
      {
        customerId: "CUST-Q03",
        firstName: "Quota",
        lastName: "Three",
        email: "sshanto785@gmail.com",
        referralToken: "QTOKEN03",
        referralLink: "https://referrals.example.com/?ref=QTOKEN03",
        linkGenerated: true,
        welcomeEmailSent: false,
        status: "Invited"
      },
      {
        customerId: "CUST-Q04",
        firstName: "Quota",
        lastName: "Four",
        email: "sshanto785@gmail.com",
        referralToken: "QTOKEN04",
        referralLink: "https://referrals.example.com/?ref=QTOKEN04",
        linkGenerated: true,
        welcomeEmailSent: false,
        status: "Invited"
      },
      {
        customerId: "CUST-Q05",
        firstName: "Quota",
        lastName: "Five",
        email: "sshanto785@gmail.com",
        referralToken: "QTOKEN05",
        referralLink: "https://referrals.example.com/?ref=QTOKEN05",
        linkGenerated: true,
        welcomeEmailSent: false,
        status: "Invited"
      }
    ],
    prospects: []
  },
  "email.bulk-welcome-with-partial-failure": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    referrers: [
      {
        customerId: "CUST-W01",
        firstName: "Valid",
        lastName: "One",
        email: "sshanto785@gmail.com",
        referralToken: "WTOKEN01",
        referralLink: "https://referrals.example.com/?ref=WTOKEN01",
        linkGenerated: true,
        welcomeEmailSent: false,
        status: "Invited"
      },
      {
        customerId: "CUST-W02",
        firstName: "Invalid",
        lastName: "Email",
        email: "not-a-valid-email",
        referralToken: "WTOKEN02",
        referralLink: "https://referrals.example.com/?ref=WTOKEN02",
        linkGenerated: true,
        welcomeEmailSent: false,
        status: "Invited"
      },
      {
        customerId: "CUST-W03",
        firstName: "Valid",
        lastName: "Three",
        email: "sshanto785@gmail.com",
        referralToken: "WTOKEN03",
        referralLink: "https://referrals.example.com/?ref=WTOKEN03",
        linkGenerated: true,
        welcomeEmailSent: false,
        status: "Invited"
      }
    ],
    prospects: []
  },
  "email.template-rendering": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    referrers: [
      {
        customerId: "CUST-T01",
        firstName: "Template",
        lastName: "Test",
        email: "template@example.com",
        referralToken: "TTOKEN01",
        referralLink: "https://referrals.example.com/?ref=TTOKEN01",
        linkGenerated: true,
        welcomeEmailSent: false,
        status: "Invited"
      }
    ],
    prospects: []
  },
  "referral.bulk-link-generation": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    referrers: [
      {
        customerId: "CUST-R01",
        firstName: "Alice",
        lastName: "Ref",
        email: "alice@example.com",
        referralToken: "",
        internalSecureId: "",
        referralLink: "",
        qrDriveLink: "",
        linkGenerated: false,
        qrGenerated: false,
        welcomeEmailSent: false,
        status: "New"
      },
      {
        customerId: "CUST-R02",
        firstName: "Bob",
        lastName: "Ref",
        email: "bob@example.com",
        referralToken: "",
        internalSecureId: "",
        referralLink: "",
        qrDriveLink: "",
        linkGenerated: false,
        qrGenerated: false,
        welcomeEmailSent: false,
        status: "New"
      },
      {
        customerId: "CUST-R03",
        firstName: "Carol",
        lastName: "Ref",
        email: "carol@example.com",
        referralToken: "",
        internalSecureId: "",
        referralLink: "",
        qrDriveLink: "",
        linkGenerated: false,
        qrGenerated: false,
        welcomeEmailSent: false,
        status: "New"
      }
    ],
    prospects: []
  },
  "referral.rerun-single-link-generation": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    referrers: [
      {
        customerId: "CUST-R01",
        firstName: "Alice",
        lastName: "Ref",
        email: "alice@example.com",
        referralToken: "",
        internalSecureId: "",
        referralLink: "",
        qrDriveLink: "",
        linkGenerated: false,
        qrGenerated: false,
        welcomeEmailSent: false,
        status: "New"
      }
    ],
    prospects: []
  },
  "referral.missing-referrers-sheet": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    referrers: [],
    prospects: [],
    removeSheets: [
      {
        workbookRole: "MASTER_DATA",
        sheetName: "Referrers"
      }
    ]
  },
  "submission.follow-up-scheduling": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    referrers: [
      {
        referralToken: "FTOKEN01",
        status: "Active"
      }
    ],
    prospects: [
      {
        submissionId: "SUB-FOLLOWUP1",
        receivedAt: "2026-04-04T10:00:00.000Z",
        referralToken: "FTOKEN01",
        email: "prospect-followup@example.com",
        firstName: "Follow",
        lastName: "Up",
        propertyAddress: "100 Follow St",
        status: "Submitted",
        confirmationEmailSent: true,
        followUp1Sent: false,
        followUp2Sent: false
      }
    ]
  },
  "trigger.follow-up-wrapper": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    scriptProperties: {
      TRIGGER_CLIENT_ID: BASE_CLIENT_OPTIONS_.clientId
    },
    referrers: [],
    prospects: []
  },
  "submission.multi-property-valid": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    scriptProperties: {
      SENDLY_SIGNING_SECRET: TEST_SIGNING_SECRET_
    },
    referrers: [
      {
        customerId: "CUST-001",
        firstName: "Ava",
        lastName: "Stone",
        email: "ava@example.com",
        referralToken: "TOKEN1234",
        internalSecureId: "SECURE-001",
        referralLink: "https://referrals.example.com/?ref=TOKEN1234",
        linkGenerated: true,
        status: "Active"
      }
    ],
    prospects: []
  },
  "submission.multi-property-hard-duplicate": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    scriptProperties: {
      SENDLY_SIGNING_SECRET: TEST_SIGNING_SECRET_
    },
    referrers: [
      {
        customerId: "CUST-001",
        firstName: "Ava",
        lastName: "Stone",
        email: "ava@example.com",
        referralToken: "TOKEN1234",
        internalSecureId: "SECURE-001",
        referralLink: "https://referrals.example.com/?ref=TOKEN1234",
        linkGenerated: true,
        status: "Active"
      }
    ],
    prospects: [
      {
        submissionId: "SUB-OLD-001",
        receivedAt: "2026-04-09T10:00:00.000Z",
        referralToken: "TOKEN1234",
        email: "duplicate@example.com",
        phone: "5551112222",
        firstName: "Existing",
        lastName: "Prospect",
        propertyAddress: "1 Existing St",
        status: "Submitted",
        duplicateCheckResult: "Clean",
        propertyType: "Primary",
        propertyIndex: 1,
        isPrimaryProtest: "Yes",
        mailingAddress: "1 Existing St",
        submitterRole: "Owner",
        termsAgreedAt: "2026-04-09T10:00:00.000Z",
        idempotencyKey: "seed-idem",
        sourceIpHash: "seed-ip",
        requestFingerprint: "seed-fingerprint",
        selfReportedReferral: "Seed"
      }
    ]
  },
  "submission.idempotency-replay": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    scriptProperties: {
      SENDLY_SIGNING_SECRET: TEST_SIGNING_SECRET_
    },
    referrers: [
      {
        customerId: "CUST-001",
        firstName: "Ava",
        lastName: "Stone",
        email: "ava@example.com",
        referralToken: "TOKEN1234",
        internalSecureId: "SECURE-001",
        referralLink: "https://referrals.example.com/?ref=TOKEN1234",
        linkGenerated: true,
        status: "Active"
      }
    ],
    prospects: []
  },
  "submission.envelope-invalid-signature": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    scriptProperties: {
      SENDLY_SIGNING_SECRET: TEST_SIGNING_SECRET_
    },
    referrers: [
      {
        customerId: "CUST-001",
        firstName: "Ava",
        lastName: "Stone",
        email: "ava@example.com",
        referralToken: "TOKEN1234",
        internalSecureId: "SECURE-001",
        referralLink: "https://referrals.example.com/?ref=TOKEN1234",
        linkGenerated: true,
        status: "Active"
      }
    ],
    prospects: []
  },
  "submission.envelope-timestamp-skew": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    scriptProperties: {
      SENDLY_SIGNING_SECRET: TEST_SIGNING_SECRET_
    },
    referrers: [
      {
        customerId: "CUST-001",
        firstName: "Ava",
        lastName: "Stone",
        email: "ava@example.com",
        referralToken: "TOKEN1234",
        internalSecureId: "SECURE-001",
        referralLink: "https://referrals.example.com/?ref=TOKEN1234",
        linkGenerated: true,
        status: "Active"
      }
    ],
    prospects: []
  },
  "submission.envelope-replay-nonce": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    scriptProperties: {
      SENDLY_SIGNING_SECRET: TEST_SIGNING_SECRET_
    },
    referrers: [
      {
        customerId: "CUST-001",
        firstName: "Ava",
        lastName: "Stone",
        email: "ava@example.com",
        referralToken: "TOKEN1234",
        internalSecureId: "SECURE-001",
        referralLink: "https://referrals.example.com/?ref=TOKEN1234",
        linkGenerated: true,
        status: "Active"
      }
    ],
    prospects: []
  },
  "token-index.cache-miss-rebuild": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    scriptProperties: {
      SENDLY_SIGNING_SECRET: TEST_SIGNING_SECRET_
    },
    referrers: [
      {
        customerId: "CUST-001",
        firstName: "Ava",
        lastName: "Stone",
        email: "ava@example.com",
        referralToken: "TOKEN1234",
        internalSecureId: "SECURE-001",
        referralLink: "https://referrals.example.com/?ref=TOKEN1234",
        linkGenerated: true,
        status: "Active"
      }
    ],
    prospects: []
  },
  "token-index.garbage-token-negative-cache": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    scriptProperties: {
      SENDLY_SIGNING_SECRET: TEST_SIGNING_SECRET_
    },
    referrers: [],
    prospects: []
  },
  "submission.concurrent-lock": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    scriptProperties: {
      SENDLY_SIGNING_SECRET: TEST_SIGNING_SECRET_
    },
    referrers: [
      {
        customerId: "CUST-001",
        firstName: "Ava",
        lastName: "Stone",
        email: "ava@example.com",
        referralToken: "TOKEN1234",
        internalSecureId: "SECURE-001",
        referralLink: "https://referrals.example.com/?ref=TOKEN1234",
        linkGenerated: true,
        status: "Active"
      }
    ],
    prospects: []
  },
  "dashboard.multi-property-count": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    referrers: [
      {
        customerId: "CUST-001",
        firstName: "Ava",
        lastName: "Stone",
        email: "ava@example.com",
        referralToken: "TOKEN1234",
        internalSecureId: "SECURE-001",
        referralLink: "https://referrals.example.com/?ref=TOKEN1234",
        linkGenerated: true,
        status: "Invited"
      }
    ],
    prospects: [
      {
        submissionId: "SUB-MULTI01",
        receivedAt: "2026-04-10T10:00:00.000Z",
        referralToken: "TOKEN1234",
        refCustomerId: "CUST-001",
        firstName: "Jordan",
        lastName: "Lee",
        email: "jordan@example.com",
        phone: "5552223333",
        propertyAddress: "9 Elm St",
        status: "Submitted",
        propertyType: "Primary",
        propertyIndex: 1
      },
      {
        submissionId: "SUB-MULTI01",
        receivedAt: "2026-04-10T10:00:00.000Z",
        referralToken: "TOKEN1234",
        refCustomerId: "CUST-001",
        firstName: "Jordan",
        lastName: "Lee",
        email: "jordan@example.com",
        phone: "5552223333",
        propertyAddress: "11 Oak Ave",
        status: "Submitted",
        propertyType: "Additional",
        propertyIndex: 2
      }
    ]
  },
  "onboarding.share-failures-logged": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    referrers: [],
    prospects: []
  },
  "referral.bulk-link-generation-partial-timeout": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    scriptProperties: {
      BATCH_TIME_BUDGET_MS: "-1"
    },
    referrers: [
      {
        customerId: "CUST-RT01",
        firstName: "Tina",
        lastName: "Timeout",
        email: "tina@example.com",
        referralToken: "",
        internalSecureId: "",
        referralLink: "",
        qrDriveLink: "",
        linkGenerated: false,
        qrGenerated: false,
        welcomeEmailSent: false,
        status: "New"
      },
      {
        customerId: "CUST-RT02",
        firstName: "Tom",
        lastName: "Timeout",
        email: "tom@example.com",
        referralToken: "",
        internalSecureId: "",
        referralLink: "",
        qrDriveLink: "",
        linkGenerated: false,
        qrGenerated: false,
        welcomeEmailSent: false,
        status: "New"
      }
    ],
    prospects: []
  },
  "qr.bulk-partial-timeout": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    scriptProperties: {
      BATCH_TIME_BUDGET_MS: "-1"
    },
    referrers: [
      {
        customerId: "CUST-QT01",
        firstName: "Quincy",
        lastName: "Timeout",
        email: "quincy@example.com",
        referralToken: "QTOKEN01",
        internalSecureId: "SECURE-QT01",
        referralLink: "https://referrals.example.com/?ref=QTOKEN01",
        qrDriveLink: "",
        linkGenerated: true,
        qrGenerated: false,
        welcomeEmailSent: false,
        status: "Invited"
      },
      {
        customerId: "CUST-QT02",
        firstName: "Quinn",
        lastName: "Timeout",
        email: "quinn@example.com",
        referralToken: "QTOKEN02",
        internalSecureId: "SECURE-QT02",
        referralLink: "https://referrals.example.com/?ref=QTOKEN02",
        qrDriveLink: "",
        linkGenerated: true,
        qrGenerated: false,
        welcomeEmailSent: false,
        status: "Invited"
      }
    ],
    prospects: []
  },
  "email.bulk-welcome-partial-timeout": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    scriptProperties: {
      BATCH_TIME_BUDGET_MS: "-1"
    },
    referrers: [
      {
        customerId: "CUST-ET01",
        firstName: "Ellie",
        lastName: "Timeout",
        email: "sshanto785@gmail.com",
        referralToken: "ETOKEN01",
        referralLink: "https://referrals.example.com/?ref=ETOKEN01",
        linkGenerated: true,
        welcomeEmailSent: false,
        status: "Invited"
      },
      {
        customerId: "CUST-ET02",
        firstName: "Eric",
        lastName: "Timeout",
        email: "sshanto785@gmail.com",
        referralToken: "ETOKEN02",
        referralLink: "https://referrals.example.com/?ref=ETOKEN02",
        linkGenerated: true,
        welcomeEmailSent: false,
        status: "Invited"
      }
    ],
    prospects: []
  },
  "setup.ensure-legend-tabs": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    referrers: [],
    prospects: []
  },
  "trigger.multi-client-trigger-dispatch": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    scriptProperties: {
      TRIGGER_CLIENT_ID_client_0408: BASE_CLIENT_OPTIONS_.clientId
    },
    referrers: [],
    prospects: []
  },
  "sidebar.get-data-with-kpis": {
    client: BASE_CLIENT_OPTIONS_,
    sessionEmail: BASE_CLIENT_OPTIONS_.adminEmail,
    referrers: [
      {
        customerId: "CUST-S01",
        firstName: "Sidebar",
        lastName: "Test",
        email: "sidebar@example.com",
        referralToken: "STOKEN01",
        referralLink: "https://referrals.example.com/?ref=STOKEN01",
        linkGenerated: true,
        welcomeEmailSent: true,
        status: "Invited"
      },
      {
        customerId: "CUST-S02",
        firstName: "Sidebar2",
        lastName: "Test",
        email: "sidebar2@example.com",
        referralToken: "STOKEN02",
        referralLink: "https://referrals.example.com/?ref=STOKEN02",
        linkGenerated: false,
        welcomeEmailSent: false,
        status: "Invited"
      }
    ],
    prospects: []
  }
};

var TEST_SCENARIOS_ = {
  "submission.valid-clean": {
    fixtureName: "submission.valid-clean",
    functionName: "registerProspect",
    payload: {
      "Friendly Referral Token": "TOKEN1234",
      "Prospect First Name": "Jordan",
      "Prospect Last Name": "Lee",
      "Prospect Email": "Jordan@example.com",
      "Prospect Phone": "(555) 222-3333",
      "Property Address": "9 Elm St",
      Comments: "Needs follow-up"
    },
    expected: {
      result: "SUB-00000001",
      sheetDiffSummary: {
        Prospects: {
          addedRows: 1,
          changedCells: 0
        }
      },
      eventTraceAssertions: [
        {
          source: "SpreadsheetApp",
          action: "appendRow",
          sheetName: "Prospects"
        }
      ],
      sideEffects: {
        email: "no-op",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  "submission.throttled-repeat": {
    fixtureName: "submission.throttled-repeat",
    functionName: "registerProspect",
    payload: {
      "Friendly Referral Token": "TOKEN1234",
      "Prospect First Name": "Jordan",
      "Prospect Last Name": "Lee",
      "Prospect Email": "throttle@example.com",
      "Prospect Phone": "(555) 222-3333",
      "Property Address": "9 Elm St",
      Comments: "Needs follow-up"
    },
    expected: {
      result: "SUB-00000002",
      sheetDiffSummary: {
        Prospects: {
          addedRows: 1,
          changedCells: 0
        }
      },
      eventTraceAssertions: [
        {
          source: "SpreadsheetApp",
          action: "appendRow",
          sheetName: "Prospects"
        }
      ],
      sideEffects: {
        email: "no-op",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  "submission.invalid-token": {
    fixtureName: "submission.invalid-token",
    functionName: "registerProspect",
    payload: {
      "Friendly Referral Token": "NOPE1234",
      "Prospect First Name": "Jordan",
      "Prospect Last Name": "Lee",
      "Prospect Email": "jordan@example.com",
      "Prospect Phone": "(555) 222-3333",
      "Property Address": "9 Elm St",
      Comments: "Needs follow-up"
    },
    expected: {
      error: "Invalid referral token",
      sheetDiffSummary: {
        Prospects: {
          addedRows: 0,
          changedCells: 0
        }
      },
      eventTraceAssertions: [
        {
          source: "SpreadsheetApp",
          action: "appendRow",
          sheetName: "Errors"
        }
      ],
      sideEffects: {
        email: "no-op",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  "submission.dry-run": {
    fixtureName: "submission.dry-run",
    functionName: "doPost",
    payload: buildDoPostPayload_({
      idempotencyKey: "idem-dryrun-001",
      _dryRun: true
    }),
    expected: {
      result: "SUB-00000009",
      sheetDiffSummary: {
        Prospects: {
          addedRows: 0,
          changedCells: 0
        }
      },
      eventTraceAssertions: [],
      sideEffects: {
        email: "no-op",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  "admin.unauthorized-menu": {
    fixtureName: "admin.unauthorized-menu",
    functionName: "dispatchMenuAction",
    payload: "refreshDashboard",
    expected: {
      result: undefined,
      sheetDiffSummary: {
        Referrers: {
          addedRows: 0,
          changedCells: 0
        }
      },
      eventTraceAssertions: [],
      sideEffects: {
        email: "no-op",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  "admin.no-active-client-menu": {
    fixtureName: "admin.no-active-client-menu",
    functionName: "dispatchMenuAction",
    payload: "refreshDashboard",
    expected: {
      result: undefined,
      sheetDiffSummary: {
        Referrers: {
          addedRows: 0,
          changedCells: 0
        }
      },
      eventTraceAssertions: [],
      sideEffects: {
        email: "no-op",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  "admin.paused-menu": {
    fixtureName: "admin.paused-menu",
    functionName: "dispatchMenuAction",
    payload: "sendWelcomeEmails",
    expected: {
      result: undefined,
      sheetDiffSummary: {
        Referrers: {
          addedRows: 0,
          changedCells: 0
        }
      },
      eventTraceAssertions: [],
      sideEffects: {
        email: "no-op",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  "onboarding.full-client-setup": {
    fixtureName: "onboarding.full-client-setup",
    functionName: "masterSetupForClient",
    payload: {},
    expected: {
      result: undefined,
      sheetDiffSummary: {
        "Client Registry": {
          addedRows: 0,
          changedCells: 1
        }
      },
      eventTraceAssertions: [
        {
          source: "DriveApp",
          action: "createFolder"
        },
        {
          source: "SpreadsheetApp",
          action: "create"
        }
      ],
      sideEffects: {
        email: "no-op",
        drive: "create",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  "onboarding.rerun-existing-workspace": {
    fixtureName: "onboarding.rerun-existing-workspace",
    functionName: "masterSetupForClient",
    payload: {},
    repeatCount: 2,
    expected: {
      result: undefined,
      sheetDiffSummary: {
        "Client Registry": {
          addedRows: 0,
          changedCells: 1
        }
      },
      eventTraceAssertions: [
        {
          source: "DriveApp",
          action: "createFolder"
        }
      ],
      sideEffects: {
        email: "no-op",
        drive: "create",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  "onboarding.missing-sheet-recovery": {
    fixtureName: "onboarding.missing-sheet-recovery",
    functionName: "masterSetupForClient",
    payload: {},
    expected: {
      result: undefined,
      sheetDiffSummary: {
        Referrers: {
          addedRows: 0,
          changedCells: 18
        },
        Errors: {
          addedRows: 0,
          changedCells: 6
        }
      },
      eventTraceAssertions: [
        {
          source: "SpreadsheetApp",
          action: "setValues",
          sheetName: "Referrers"
        },
        {
          source: "SpreadsheetApp",
          action: "setValues",
          sheetName: "Errors"
        }
      ],
      sideEffects: {
        email: "no-op",
        drive: "create",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  "email.bulk-welcome-with-partial-failure": {
    fixtureName: "email.bulk-welcome-with-partial-failure",
    functionName: "sendWelcomeEmailsForClient",
    payload: {},
    expected: {
      result: undefined,
      sheetDiffSummary: {
        Referrers: {
          addedRows: 0,
          changedCells: 2
        },
        Errors: {
          addedRows: 1,
          changedCells: 0
        },
        "Job Status": {
          addedRows: 1,
          changedCells: 0
        }
      },
      eventTraceAssertions: [
        {
          source: "GmailApp",
          action: "sendEmail"
        }
      ],
      sideEffects: {
        email: "send",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  "email.template-rendering": {
    fixtureName: "email.template-rendering",
    functionName: "renderTemplate",
    payload: {
      templateCode: "welcome",
      mergeData: {
        referrer_first_name: "Template",
        referrer_full_name: "Template Test",
        referral_link: "https://referrals.example.com/?ref=TTOKEN01"
      }
    },
    expected: {
      result: undefined,
      sheetDiffSummary: {},
      eventTraceAssertions: [],
      sideEffects: {
        email: "no-op",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  "referral.bulk-link-generation": {
    fixtureName: "referral.bulk-link-generation",
    functionName: "generateReferralLinksForClient",
    payload: {},
    expected: {
      result: undefined,
      sheetDiffSummary: {
        Referrers: {
          addedRows: 0,
          changedCells: 15
        },
        "Job Status": {
          addedRows: 1,
          changedCells: 0
        }
      },
      eventTraceAssertions: [
        {
          source: "SpreadsheetApp",
          action: "setValue",
          sheetName: "Referrers"
        }
      ],
      sideEffects: {
        email: "no-op",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  "referral.rerun-single-link-generation": {
    fixtureName: "referral.rerun-single-link-generation",
    functionName: "generateReferralLinksForClient",
    payload: {},
    repeatCount: 2,
    expected: {
      result: undefined,
      sheetDiffSummary: {
        Referrers: {
          addedRows: 0,
          changedCells: 5
        }
      },
      eventTraceAssertions: [
        {
          source: "SpreadsheetApp",
          action: "setValue",
          sheetName: "Referrers"
        }
      ],
      sideEffects: {
        email: "no-op",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  "referral.missing-referrers-sheet": {
    fixtureName: "referral.missing-referrers-sheet",
    functionName: "generateReferralLinksForClient",
    payload: {},
    expected: {
      error: "getLastRow",
      sheetDiffSummary: {},
      eventTraceAssertions: [],
      sideEffects: {
        email: "no-op",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  "submission.follow-up-scheduling": {
    fixtureName: "submission.follow-up-scheduling",
    functionName: "runScheduledFollowUps",
    payload: {},
    expected: {
      result: undefined,
      sheetDiffSummary: {
        "System Log": {
          addedRows: 1,
          changedCells: 0
        }
      },
      eventTraceAssertions: [
        {
          source: "SpreadsheetApp",
          action: "appendRow",
          sheetName: "System Log"
        }
      ],
      sideEffects: {
        email: "no-op",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  "trigger.follow-up-wrapper": {
    fixtureName: "trigger.follow-up-wrapper",
    functionName: "runScheduledFollowUpsTrigger",
    payload: {},
    expected: {
      result: undefined,
      sheetDiffSummary: {
        "System Log": {
          addedRows: 1,
          changedCells: 0
        }
      },
      eventTraceAssertions: [
        {
          source: "SpreadsheetApp",
          action: "appendRow",
          sheetName: "System Log"
        }
      ],
      sideEffects: {
        email: "no-op",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  "submission.multi-property-valid": {
    fixtureName: "submission.multi-property-valid",
    functionName: "doPost",
    payload: buildDoPostPayload_({
      idempotencyKey: "idem-multi-001"
    }),
    expected: {
      result: "SUB-00000003",
      sheetDiffSummary: {
        Prospects: {
          addedRows: 3,
          changedCells: 0
        }
      },
      eventTraceAssertions: [
        {
          source: "SpreadsheetApp",
          action: "setValues",
          sheetName: "Prospects"
        }
      ],
      sideEffects: {
        email: "send",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  "submission.multi-property-hard-duplicate": {
    fixtureName: "submission.multi-property-hard-duplicate",
    functionName: "doPost",
    payload: buildDoPostPayload_({
      idempotencyKey: "idem-dup-001",
      email: "duplicate@example.com"
    }),
    expected: {
      error: "duplicate",
      sheetDiffSummary: {
        Prospects: {
          addedRows: 0,
          changedCells: 0
        }
      },
      eventTraceAssertions: [],
      sideEffects: {
        email: "no-op",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  "submission.idempotency-replay": {
    fixtureName: "submission.idempotency-replay",
    functionName: "doPost",
    repeatCount: 2,
    payload: buildDoPostPayload_({
      idempotencyKey: "idem-replay-001"
    }),
    expected: {
      result: "SUB-00000004",
      sheetDiffSummary: {
        Prospects: {
          addedRows: 3,
          changedCells: 0
        }
      },
      eventTraceAssertions: [],
      sideEffects: {
        email: "send",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  "submission.envelope-invalid-signature": {
    fixtureName: "submission.envelope-invalid-signature",
    functionName: "doPost",
    payload: (function() {
      var envelope = buildDoPostPayload_({
        idempotencyKey: "idem-invalid-signature"
      });
      envelope.signature = "deadbeef";
      return envelope;
    })(),
    expected: {
      error: "unauthorized",
      sheetDiffSummary: {
        Prospects: {
          addedRows: 0,
          changedCells: 0
        }
      },
      eventTraceAssertions: [],
      sideEffects: {
        email: "no-op",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  "submission.envelope-timestamp-skew": {
    fixtureName: "submission.envelope-timestamp-skew",
    functionName: "doPost",
    payload: (function() {
      var envelope = buildDoPostPayload_({
        idempotencyKey: "idem-skew-001"
      });
      envelope.timestamp = "2000-01-01T00:00:00.000Z";
      return envelope;
    })(),
    expected: {
      error: "unauthorized",
      sheetDiffSummary: {
        Prospects: {
          addedRows: 0,
          changedCells: 0
        }
      },
      eventTraceAssertions: [],
      sideEffects: {
        email: "no-op",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  "submission.envelope-replay-nonce": {
    fixtureName: "submission.envelope-replay-nonce",
    functionName: "doPost",
    repeatCount: 2,
    payload: (function() {
      var envelope = buildDoPostPayload_({
        idempotencyKey: "idem-replay-nonce-001"
      });
      envelope.reuseNonce = true;
      return envelope;
    })(),
    expected: {
      error: "unauthorized",
      sheetDiffSummary: {
        Prospects: {
          addedRows: 3,
          changedCells: 0
        }
      },
      eventTraceAssertions: [],
      sideEffects: {
        email: "send",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  "token-index.cache-miss-rebuild": {
    fixtureName: "token-index.cache-miss-rebuild",
    functionName: "doPost",
    payload: buildDoPostPayload_({
      idempotencyKey: "idem-cache-rebuild-001"
    }),
    expected: {
      result: "SUB-00000008",
      sheetDiffSummary: {
        Prospects: {
          addedRows: 3,
          changedCells: 0
        },
        "Token Index": {
          addedRows: 1,
          changedCells: 0
        }
      },
      eventTraceAssertions: [],
      sideEffects: {
        email: "send",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  "token-index.garbage-token-negative-cache": {
    fixtureName: "token-index.garbage-token-negative-cache",
    functionName: "doPost",
    payload: buildDoPostPayload_({
      idempotencyKey: "idem-garbage-001",
      referralToken: "not-a-token!!!"
    }),
    expected: {
      error: "invalid_token",
      sheetDiffSummary: {
        Prospects: {
          addedRows: 0,
          changedCells: 0
        }
      },
      eventTraceAssertions: [],
      sideEffects: {
        email: "no-op",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  "submission.concurrent-lock": {
    fixtureName: "submission.concurrent-lock",
    functionName: "doPost",
    payload: buildDoPostPayload_({
      idempotencyKey: "idem-lock-001"
    }),
    expected: {
      error: "internal",
      sheetDiffSummary: {
        Prospects: {
          addedRows: 0,
          changedCells: 0
        }
      },
      eventTraceAssertions: [],
      sideEffects: {
        email: "no-op",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  "dashboard.multi-property-count": {
    fixtureName: "dashboard.multi-property-count",
    functionName: "refreshDashboardForClient",
    payload: {},
    expected: {
      result: undefined,
      sheetDiffSummary: {
        Referrers: {
          addedRows: 0,
          changedCells: 3
        },
        Dashboard: {
          addedRows: 0,
          changedCells: 3
        }
      },
      eventTraceAssertions: [
        {
          source: "SpreadsheetApp",
          action: "setValue",
          sheetName: "Referrers"
        }
      ],
      sideEffects: {
        email: "no-op",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  "onboarding.share-failures-logged": {
    fixtureName: "onboarding.share-failures-logged",
    functionName: "shareClientWorkbooks_",
    payload: {
      __clientContextOverrides: {
        masterDataId: "missing-master-data-file-id"
      }
    },
    expected: {
      result: undefined,
      sheetDiffSummary: {
        Errors: {
          addedRows: 1,
          changedCells: 0
        }
      },
      eventTraceAssertions: [],
      sideEffects: {
        email: "no-op",
        drive: "create",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  "referral.bulk-link-generation-partial-timeout": {
    fixtureName: "referral.bulk-link-generation-partial-timeout",
    functionName: "generateReferralLinksForClient",
    payload: {},
    expected: {
      result: undefined,
      sheetDiffSummary: {
        "Job Status": {
          addedRows: 1,
          changedCells: 0
        }
      },
      eventTraceAssertions: [
        {
          source: "SpreadsheetApp",
          action: "appendRow",
          sheetName: "Job Status"
        }
      ],
      sideEffects: {
        email: "no-op",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  "qr.bulk-partial-timeout": {
    fixtureName: "qr.bulk-partial-timeout",
    functionName: "generateQRCodesForClient",
    payload: {},
    expected: {
      result: undefined,
      sheetDiffSummary: {
        "Job Status": {
          addedRows: 1,
          changedCells: 0
        }
      },
      eventTraceAssertions: [
        {
          source: "SpreadsheetApp",
          action: "appendRow",
          sheetName: "Job Status"
        }
      ],
      sideEffects: {
        email: "no-op",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  "dashboard.partial-timeout": {
    fixtureName: "dashboard.multi-property-count",
    functionName: "refreshDashboardForClient",
    scriptProperties: { BATCH_TIME_BUDGET_MS: "-1" },
    payload: {},
    expected: {
      result: undefined,
      sheetDiffSummary: {
        "Job Status": {
          addedRows: 1,
          changedCells: 0
        }
      },
      eventTraceAssertions: [
        {
          source: "SpreadsheetApp",
          action: "appendRow",
          sheetName: "Job Status"
        }
      ],
      sideEffects: {
        email: "no-op",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  "email.bulk-welcome-partial-timeout": {
    fixtureName: "email.bulk-welcome-partial-timeout",
    functionName: "sendWelcomeEmailsForClient",
    payload: {},
    expected: {
      result: undefined,
      sheetDiffSummary: {
        "Job Status": {
          addedRows: 1,
          changedCells: 0
        }
      },
      eventTraceAssertions: [
        {
          source: "SpreadsheetApp",
          action: "appendRow",
          sheetName: "Job Status"
        }
      ],
      sideEffects: {
        email: "no-op",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  "setup.ensure-legend-tabs": {
    fixtureName: "setup.ensure-legend-tabs",
    functionName: "ensureLegendTabsForClient",
    payload: {},
    expected: {
      result: undefined,
      sheetDiffSummary: {
        Legend: {
          addedRows: 3,
          changedCells: 0
        }
      },
      eventTraceAssertions: [
        {
          source: "SpreadsheetApp",
          action: "insertSheet",
          sheetName: "Legend"
        }
      ],
      sideEffects: {
        email: "no-op",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  "trigger.multi-client-trigger-dispatch": {
    fixtureName: "trigger.multi-client-trigger-dispatch",
    functionName: "runScheduledFollowUpsTrigger",
    payload: {},
    expected: {
      result: undefined,
      sheetDiffSummary: {
        "System Log": {
          addedRows: 1,
          changedCells: 0
        }
      },
      eventTraceAssertions: [
        {
          source: "SpreadsheetApp",
          action: "appendRow",
          sheetName: "System Log"
        }
      ],
      sideEffects: {
        email: "no-op",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  },
  "sidebar.get-data-with-kpis": {
    fixtureName: "sidebar.get-data-with-kpis",
    functionName: "getSidebarData",
    payload: {},
    expected: {
      result: undefined,
      sheetDiffSummary: {},
      eventTraceAssertions: [],
      sideEffects: {
        email: "no-op",
        drive: "no-op",
        urlFetch: "no-op",
        triggers: "no-op"
      }
    }
  }
};

var TEST_EVENTS_ = [];

function getTestModeFlag_() {
  return String(PropertiesService.getScriptProperties().getProperty(TEST_MODE_PROPERTY_KEY_) || "")
    .trim()
    .toLowerCase();
}

function assertTestMode_() {
  var flag = getTestModeFlag_();
  if (["1", "true", "yes", "on"].indexOf(flag) === -1) {
    throw new Error(
      "TestSupport entrypoints require " + TEST_MODE_PROPERTY_KEY_ + " to be enabled."
    );
  }
  return true;
}

function normalizeTestValue_(value) {
  if (value instanceof Date) {
    return value.toISOString();
  }

  if (Array.isArray(value)) {
    return value.map(function(item) {
      return normalizeTestValue_(item);
    });
  }

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value).map(function(key) {
        return [key, normalizeTestValue_(value[key])];
      })
    );
  }

  if (value === undefined) {
    return null;
  }

  return value;
}

function recordTestEvent_(source, action, sheetName, detail) {
  var event = {
    source: source,
    action: action,
    at: new Date(),
    detail: detail
  };

  if (sheetName) {
    event.sheetName = sheetName;
  }

  TEST_EVENTS_.push(normalizeTestValue_(event));
}

function clearTestEvents_() {
  TEST_EVENTS_.length = 0;
}

function cloneTestValue_(value) {
  return normalizeTestValue_(value);
}

function getFixtureRecord_(fixtureName) {
  var resolvedName = fixtureName || "base-client";
  var fixture = TEST_FIXTURES_[resolvedName];
  if (!fixture) {
    throw new Error("Unknown test fixture: " + resolvedName);
  }
  return {
    name: resolvedName,
    fixture: fixture
  };
}

function getScenarioRecord_(scenarioName) {
  var scenario = TEST_SCENARIOS_[scenarioName];
  if (!scenario) {
    throw new Error("Unknown test scenario: " + scenarioName);
  }
  return scenario;
}

function getCurrentClientContext_() {
  var keys = getScriptPropertyKeys();
  var clientId = getScriptProperty(keys.CLIENT_ID);
  if (clientId) {
    try {
      return getClientContext(clientId);
    } catch (error) {
      // Fall through to registry scan below.
    }
  }

  if (typeof getAllClientRegistryRecords === "function") {
    var records = getAllClientRegistryRecords();
    if (records && records.length > 0) {
      return normalizeClientContext_(records[0]);
    }
  }

  var keys = getScriptPropertyKeys();
  var runtimeClientId = getScriptProperty(keys.CLIENT_ID);
  var runtimeMasterDataId = getScriptProperty(keys.MASTER_DATA_ID);
  if (runtimeClientId && runtimeMasterDataId) {
    return {
      clientId: runtimeClientId,
      clientName: getScriptProperty(keys.CLIENT_NAME) || "",
      lifecycleStatus: "Active",
      primaryFolderId: getScriptProperty(keys.PRIMARY_FOLDER_ID) || "",
      masterDataId: runtimeMasterDataId || "",
      configsId: getScriptProperty(keys.CONFIGS_ID) || "",
      emailSettingsId: getScriptProperty(keys.EMAIL_SETTINGS_ID) || "",
      logsId: getScriptProperty(keys.LOGS_ID) || "",
      adminEmail: "",
      backupAdminEmails: [],
      approvedLibraryVersion: getScriptProperty(keys.APPROVED_LIBRARY_VERSION) || "",
      environment: getScriptProperty(keys.ENVIRONMENT) || "",
      featureFlags: [],
      intakeDomain: "",
      raw: {}
    };
  }

  return null;
}

function exportRelevantScriptProperties_() {
  var keys = getScriptPropertyKeys();
  var propertyNames = [
    TEST_MODE_PROPERTY_KEY_,
    keys.MASTER_REGISTRY_ID,
    keys.ONBOARDING_ROOT_FOLDER_ID,
    keys.ENVIRONMENT,
    keys.APPROVED_LIBRARY_VERSION,
    keys.CLIENT_ID,
    keys.CLIENT_NAME,
    keys.PRIMARY_FOLDER_ID,
    keys.MASTER_DATA_ID,
    keys.CONFIGS_ID,
    keys.EMAIL_SETTINGS_ID,
    keys.LOGS_ID
  ];
  var exported = {};

  propertyNames.forEach(function(name) {
    var value = getScriptProperty(name);
    if (value !== null && value !== undefined && value !== "") {
      exported[name] = value;
    }
  });

  return exported;
}

function clearRangeContent_(sheet, startRow) {
  if (!sheet) {
    return;
  }

  if (startRow && startRow > 1) {
    var lastRow = sheet.getLastRow();
    var maxCols = sheet.getMaxColumns();
    if (lastRow >= startRow && maxCols > 0) {
      sheet.getRange(startRow, 1, lastRow - startRow + 1, maxCols).clearContent();
    }
  } else {
    var range = sheet.getDataRange();
    if (range && typeof range.clearContent === "function") {
      range.clearContent();
    }
  }
}

function setHeaderRow_(sheet, headers) {
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
}

function clearWorkbookSheets_(workbook) {
  workbook.getSheets().forEach(function(sheet) {
    clearRangeContent_(sheet);
  });
}

function seedRegistryWorkbook_(clientContext, fixture) {
  var registryWorkbook = SpreadsheetApp.openById(getScriptProperty(getScriptPropertyKeys().MASTER_REGISTRY_ID));
  var registrySheet = registryWorkbook.getSheetByName(getSheetNames().CLIENT_REGISTRY);
  var tokenIndexSheet = registryWorkbook.getSheetByName(getSheetNames().TOKEN_INDEX);
  var auditSheet = registryWorkbook.getSheetByName(getSheetNames().REGISTRY_AUDIT);

  if (!registrySheet || !auditSheet) {
    throw new Error("Missing registry sheets for TestSupport reset");
  }
  if (!tokenIndexSheet) {
    tokenIndexSheet = registryWorkbook.insertSheet(getSheetNames().TOKEN_INDEX);
  }

  clearRangeContent_(registrySheet, 11);
  clearRangeContent_(tokenIndexSheet, 11);
  clearRangeContent_(auditSheet, 11);
  setHeaderRow_(registrySheet, REGISTRY_HEADERS_);
  setHeaderRow_(tokenIndexSheet, TOKEN_INDEX_HEADERS_);
  setHeaderRow_(auditSheet, REGISTRY_AUDIT_HEADERS_);

  registrySheet.appendRow([
    fixture.client.clientId,
    fixture.client.clientName,
    resolveFixtureAdminEmail_(fixture),
    fixture.client.backupAdminEmails.join("; "),
    clientContext.primaryFolderId,
    fixture.client.environment,
    fixture.client.lifecycleStatus || "Active",
    fixture.client.featureFlags.join("; "),
    fixture.client.approvedLibraryVersion,
    fixture.client.intakeDomain,
    clientContext.masterDataId,
    clientContext.configsId,
    clientContext.emailSettingsId,
    clientContext.logsId,
    new Date("2026-04-08T00:00:00.000Z"),
    new Date("2026-04-08T00:00:00.000Z"),
    "Seeded by TestSupport reset"
  ]);

  recordTestEvent_("TestSupport", "seedRegistry", "Client Registry", {
    clientId: fixture.client.clientId
  });
}

function seedReferrerRows_(sheet, referrers) {
  if (!referrers || referrers.length === 0) {
    return;
  }

  referrers.forEach(function(referrer) {
    var token = String(referrer.referralToken || "VALIDTOKEN1");
    sheet.appendRow([
      referrer.customerId || "CUST-001",
      referrer.firstName || "Ava",
      referrer.lastName || "Stone",
      referrer.email || "ava@example.com",
      referrer.phone || "5551234567",
      referrer.category || "Standard Customers",
      referrer.propertyAddress || "1 Main St",
      token,
      referrer.internalSecureId || "SECURE-001",
      referrer.referralLink || "https://referrals.example.com/?ref=" + token,
      referrer.qrDriveLink || "https://drive.test/file/qr-001",
      referrer.linkGenerated !== undefined ? referrer.linkGenerated : true,
      referrer.qrGenerated !== undefined ? referrer.qrGenerated : true,
      referrer.welcomeEmailSent !== undefined ? referrer.welcomeEmailSent : false,
      referrer.status || "Invited",
      referrer.referralCount !== undefined ? referrer.referralCount : 0,
      referrer.conversionCount !== undefined ? referrer.conversionCount : 0,
      referrer.conversionRate !== undefined ? referrer.conversionRate : 0
    ]);
  });

  recordTestEvent_("TestSupport", "seedReferrers", "Referrers", {
    rows: referrers.length
  });
}

function seedProspectRows_(sheet, prospects) {
  if (!prospects || prospects.length === 0) {
    return;
  }

  prospects.forEach(function(prospect) {
    sheet.appendRow([
      prospect.submissionId || "SUB-00000000",
      prospect.receivedAt ? new Date(String(prospect.receivedAt)) : new Date("2026-04-08T10:00:00.000Z"),
      prospect.referralToken || "VALIDTOKEN1",
      prospect.internalSecureId || "SECURE-001",
      prospect.refCustomerId || "CUST-001",
      prospect.refFirstName || "Ava",
      prospect.refLastName || "Stone",
      prospect.firstName || "Ava",
      prospect.lastName || "Stone",
      prospect.email || "ava@example.com",
      prospect.phone || "5551234567",
      prospect.propertyAddress || "1 Main St",
      prospect.comments || "Need a quote",
      prospect.status || "Submitted",
      prospect.confirmationEmailSent !== undefined ? prospect.confirmationEmailSent : false,
      prospect.followUp1Sent !== undefined ? prospect.followUp1Sent : false,
      prospect.followUp2Sent !== undefined ? prospect.followUp2Sent : false,
      prospect.webhookPosted !== undefined ? prospect.webhookPosted : false,
      prospect.rewardStatus || "None",
      prospect.rewardIssued !== undefined ? prospect.rewardIssued : false,
      prospect.rewardNotificationSent !== undefined ? prospect.rewardNotificationSent : false,
      prospect.duplicateCheckResult || "Clean",
      prospect.suspiciousFlags || "",
      prospect.propertyType || "",
      prospect.propertyIndex !== undefined ? prospect.propertyIndex : "",
      prospect.isPrimaryProtest || "",
      prospect.mailingAddress || "",
      prospect.submitterRole || "",
      prospect.termsAgreedAt || "",
      prospect.idempotencyKey || "",
      prospect.sourceIpHash || "",
      prospect.requestFingerprint || "",
      prospect.selfReportedReferral || ""
    ]);
  });

  recordTestEvent_("TestSupport", "seedProspects", "Prospects", {
    rows: prospects.length
  });
}

function seedClientWorkbooks_(clientContext, fixture) {
  var masterDataWorkbook = SpreadsheetApp.openById(clientContext.masterDataId);
  var configsWorkbook = SpreadsheetApp.openById(clientContext.configsId);
  var emailWorkbook = SpreadsheetApp.openById(clientContext.emailSettingsId);
  var logsWorkbook = SpreadsheetApp.openById(clientContext.logsId);

  clearWorkbookSheets_(masterDataWorkbook);
  clearWorkbookSheets_(configsWorkbook);
  clearWorkbookSheets_(emailWorkbook);
  clearWorkbookSheets_(logsWorkbook);

  seedHeaders_(masterDataWorkbook, configsWorkbook, emailWorkbook, logsWorkbook);
  seedDefaults_(configsWorkbook, emailWorkbook);

  var names = getSheetNames();
  seedReferrerRows_(masterDataWorkbook.getSheetByName(names.REFERRERS), fixture.referrers);
  seedProspectRows_(masterDataWorkbook.getSheetByName(names.PROSPECTS), fixture.prospects);
  applyFixtureSheetRemovals_(clientContext, fixture);

  recordTestEvent_("TestSupport", "seedWorkbooks", null, {
    clientId: clientContext.clientId
  });
}

function getWorkbookIdForFixtureRole_(clientContext, workbookRole) {
  if (workbookRole === "MASTER_DATA") return clientContext.masterDataId;
  if (workbookRole === "CONFIGS") return clientContext.configsId;
  if (workbookRole === "EMAIL_SETTINGS") return clientContext.emailSettingsId;
  if (workbookRole === "LOGS") return clientContext.logsId;
  return "";
}

function applyFixtureSheetRemovals_(clientContext, fixture) {
  if (!fixture || !fixture.removeSheets || fixture.removeSheets.length === 0) {
    return;
  }

  fixture.removeSheets.forEach(function(removal) {
    if (!removal || !removal.workbookRole || !removal.sheetName) {
      return;
    }

    var workbookId = getWorkbookIdForFixtureRole_(clientContext, removal.workbookRole);
    if (!workbookId) {
      return;
    }

    var workbook = SpreadsheetApp.openById(workbookId);
    var sheet = workbook.getSheetByName(removal.sheetName);
    if (!sheet) {
      return;
    }

    workbook.deleteSheet(sheet);
    recordTestEvent_("TestSupport", "removeSheet", removal.sheetName, {
      workbookRole: removal.workbookRole
    });
  });
}

function setRuntimePropertiesForFixture_(clientContext, fixture) {
  assertTestMode_();
  var keys = getScriptPropertyKeys();
  var runtimeProperties = {};
  runtimeProperties[keys.MASTER_REGISTRY_ID] = getScriptProperty(keys.MASTER_REGISTRY_ID) || "";
  runtimeProperties[keys.ONBOARDING_ROOT_FOLDER_ID] = getScriptProperty(keys.ONBOARDING_ROOT_FOLDER_ID) || "";
  runtimeProperties[keys.ENVIRONMENT] = fixture.client.environment || "";
  runtimeProperties[keys.APPROVED_LIBRARY_VERSION] = fixture.client.approvedLibraryVersion || "";
  runtimeProperties[keys.CLIENT_ID] = fixture.client.clientId || "";
  runtimeProperties[keys.CLIENT_NAME] = fixture.client.clientName || "";
  runtimeProperties[keys.PRIMARY_FOLDER_ID] = clientContext.primaryFolderId || "";
  runtimeProperties[keys.MASTER_DATA_ID] = clientContext.masterDataId || "";
  runtimeProperties[keys.CONFIGS_ID] = clientContext.configsId || "";
  runtimeProperties[keys.EMAIL_SETTINGS_ID] = clientContext.emailSettingsId || "";
  runtimeProperties[keys.LOGS_ID] = clientContext.logsId || "";
  Object.keys(fixture.scriptProperties || {}).forEach(function(key) {
    runtimeProperties[key] = fixture.scriptProperties[key];
  });
  setRuntimeIds(runtimeProperties);
}

function clearTestCaches_() {
  var cache = CacheService.getScriptCache();
  var keys = [];

  keys.push(getNonceCacheKey_("scenario-nonce"));
  for (var nonceIndex = 1; nonceIndex <= 5; nonceIndex += 1) {
    keys.push(getNonceCacheKey_("scenario-nonce-" + nonceIndex));
  }

  Object.keys(TEST_SCENARIOS_).forEach(function(name) {
    var scenario = TEST_SCENARIOS_[name];
    if (!scenario || scenario.functionName !== "doPost" || !scenario.payload || typeof scenario.payload !== "object") {
      return;
    }

    var envelopePayload = scenario.payload.payload || {};
    var idempotencyKey = String(envelopePayload.idempotencyKey || "").trim();
    var referralToken = String(envelopePayload.referralToken || "").trim();

    if (idempotencyKey) {
      keys.push(getIdempotencyCacheKey_(idempotencyKey));
    }
    if (referralToken) {
      keys.push(getTokenCacheKey_(referralToken));
      keys.push(getNegativeTokenCacheKey_(referralToken));
    }
  });

  Object.keys(TEST_FIXTURES_).forEach(function(name) {
    var fixture = TEST_FIXTURES_[name];
    (fixture.referrers || []).forEach(function(referrer) {
      var token = String(referrer.referralToken || "").trim();
      if (!token) {
        return;
      }
      keys.push(getTokenCacheKey_(token));
      keys.push(getNegativeTokenCacheKey_(token));
    });
  });

  var uniqueKeys = {};
  keys.forEach(function(key) {
    if (!key) {
      return;
    }
    uniqueKeys[key] = true;
  });

  Object.keys(uniqueKeys).forEach(function(key) {
    cache.remove(key);
  });
}

function resetSandboxToFixture_(fixtureName) {
  assertTestMode_();
  clearTestEvents_();
  clearTestCaches_();

  var fixtureRecord = getFixtureRecord_(fixtureName);
  var clientContext = getCurrentClientContext_();
  if (!clientContext) {
    throw new Error("No client context available for reset");
  }

  var resetContext = {
    clientId: fixtureRecord.fixture.client.clientId,
    clientName: fixtureRecord.fixture.client.clientName,
    lifecycleStatus: fixtureRecord.fixture.client.lifecycleStatus || "Active",
    primaryFolderId: clientContext.primaryFolderId,
    masterDataId: clientContext.masterDataId,
    configsId: clientContext.configsId,
    emailSettingsId: clientContext.emailSettingsId,
    logsId: clientContext.logsId,
    adminEmail: resolveFixtureAdminEmail_(fixtureRecord.fixture),
    backupAdminEmails: fixtureRecord.fixture.client.backupAdminEmails || [],
    approvedLibraryVersion: fixtureRecord.fixture.client.approvedLibraryVersion,
    environment: fixtureRecord.fixture.client.environment,
    featureFlags: fixtureRecord.fixture.client.featureFlags || [],
    intakeDomain: fixtureRecord.fixture.client.intakeDomain,
    raw: {}
  };

  recordTestEvent_("TestSupport", "resetSandbox", null, {
    fixtureName: fixtureRecord.name
  });

  setRuntimePropertiesForFixture_(resetContext, fixtureRecord.fixture);
  if (typeof globalThis.__setTestSessionEmails === "function") {
    globalThis.__setTestSessionEmails(
      String(
        fixtureRecord.fixture.sessionEmail ||
          fixtureRecord.fixture.client.adminEmail ||
          ""
      )
    );
  }
  seedRegistryWorkbook_(resetContext, fixtureRecord.fixture);
  seedClientWorkbooks_(resetContext, fixtureRecord.fixture);

  return {
    fixtureName: fixtureRecord.name,
    clientContext: cloneTestValue_(resetContext),
    scriptProperties: exportRelevantScriptProperties_(),
    workbookState: testExportWorkbookState(),
    eventTrace: testExportEventTrace()
  };
}

function resolveFixtureAdminEmail_(fixture) {
  if (!fixture || !fixture.client) return '';
  if (fixture.useCurrentAdminEmail) {
    return getActiveUserEmail_() || fixture.sessionEmail || fixture.client.adminEmail || '';
  }
  return fixture.client.adminEmail || '';
}

function resolveScenarioPayload_(scenario, payloadJson) {
  if (payloadJson === undefined || payloadJson === null || payloadJson === "") {
    return cloneTestValue_(scenario.payload);
  }

  if (typeof scenario.payload === "string") {
    return typeof payloadJson === "string" ? payloadJson : String(payloadJson || scenario.payload);
  }

  var mergedPayload = cloneTestValue_(scenario.payload || {});
  var overridePayload = payloadJson;
  if (typeof payloadJson === "string") {
    try {
      overridePayload = JSON.parse(payloadJson);
    } catch (error) {
      return mergedPayload;
    }
  }

  if (overridePayload && typeof overridePayload === "object") {
    Object.keys(overridePayload).forEach(function(key) {
      mergedPayload[key] = overridePayload[key];
    });
  }

  return mergedPayload;
}

function normalizeScenarioPayloadForFixture_(payload, fixture) {
  if (!payload || typeof payload !== "object") {
    return payload;
  }

  if (
    fixture &&
    fixture.referrers &&
    fixture.referrers.length > 0 &&
    Object.prototype.hasOwnProperty.call(payload, "Friendly Referral Token")
  ) {
    payload["Friendly Referral Token"] = String(
      fixture.referrers[0].referralToken || payload["Friendly Referral Token"]
    );
  }

  if (
    fixture &&
    fixture.referrers &&
    fixture.referrers.length > 0 &&
    payload.payload &&
    typeof payload.payload === "object" &&
    Object.prototype.hasOwnProperty.call(payload.payload, "referralToken")
  ) {
    payload.payload.referralToken = String(
      fixture.referrers[0].referralToken || payload.payload.referralToken
    );
  }

  return payload;
}

function computeScenarioEnvelopeSignature_(envelope) {
  var signatureBytes = Utilities.computeHmacSha256Signature(
    String(envelope.timestamp || "") + "." + String(envelope.nonce || "") + "." + JSON.stringify(envelope.payload || {}),
    TEST_SIGNING_SECRET_
  );
  return signatureBytes.map(function(byte) {
    var normalized = byte;
    if (normalized < 0) normalized += 256;
    var hex = normalized.toString(16);
    return hex.length === 1 ? "0" + hex : hex;
  }).join("");
}

function buildDoPostEvent_(payload, iteration) {
  var envelope = cloneTestValue_(payload || {});
  if (!envelope.timestamp || envelope.timestamp === "__NOW__") {
    envelope.timestamp = new Date().toISOString();
  }
  if (!envelope.nonce) {
    envelope.nonce = "scenario-nonce";
  }
  if (!envelope.reuseNonce) {
    envelope.nonce = String(envelope.nonce) + "-" + (iteration + 1);
  }
  if (!envelope.signature || envelope.signature === "__AUTO__") {
    envelope.signature = computeScenarioEnvelopeSignature_(envelope);
  }
  return {
    postData: {
      contents: JSON.stringify(envelope)
    }
  };
}

function invokeScenario_(scenario, clientContext, payload, iteration) {
  var fn = globalThis[scenario.functionName];
  if (typeof fn !== "function") {
    throw new Error("Scenario function not found: " + scenario.functionName);
  }

  var scenarioClientContext = clientContext;
  if (
    payload &&
    typeof payload === "object" &&
    payload.__clientContextOverrides &&
    typeof payload.__clientContextOverrides === "object"
  ) {
    scenarioClientContext = cloneTestValue_(clientContext || {});
    Object.keys(payload.__clientContextOverrides).forEach(function(key) {
      scenarioClientContext[key] = payload.__clientContextOverrides[key];
    });
    payload = cloneTestValue_(payload);
    delete payload.__clientContextOverrides;
  }

  if (scenario.functionName === "doPost") {
    var response = fn(buildDoPostEvent_(payload, iteration || 0));
    var content = response && typeof response.getContent === "function"
      ? response.getContent()
      : String(response && response.content || "");
    return JSON.parse(content);
  }

  if (scenario.functionName === "dispatchMenuAction") {
    return fn(typeof payload === "string" ? payload : String(payload || ""));
  }

  // Functions that take only clientContext (no payload)
  var contextOnlyFunctions = [
    "masterSetupForClient",
    "sendWelcomeEmailsForClient",
    "generateReferralLinksForClient",
    "generateQRCodesForClient",
    "runScheduledFollowUps",
    "shareClientWorkbooks_",
    "ensureLegendTabsForClient",
    "getSidebarData"
  ];
  if (contextOnlyFunctions.indexOf(scenario.functionName) !== -1) {
    return fn(scenarioClientContext);
  }

  if (/Trigger$/.test(scenario.functionName)) {
    return fn();
  }

  // renderTemplate takes (clientContext, templateCode, mergeData)
  if (scenario.functionName === "renderTemplate") {
    var tplPayload = payload || {};
    return fn(scenarioClientContext, tplPayload.templateCode || tplPayload["templateCode"], tplPayload.mergeData || tplPayload["mergeData"] || {});
  }

  return fn(scenarioClientContext, payload);
}

function testResetSandbox(fixtureName) {
  return resetSandboxToFixture_(fixtureName || "base-client");
}

function testRunScenario(scenarioName, payloadJson) {
  assertTestMode_();

  var scenario = getScenarioRecord_(scenarioName);
  var resetReport = resetSandboxToFixture_(scenario.fixtureName);
  var clientContext = getCurrentClientContext_() || resetReport.clientContext;
  var payload = resolveScenarioPayload_(scenario, payloadJson);
  payload = normalizeScenarioPayloadForFixture_(payload, TEST_FIXTURES_[scenario.fixtureName]);
  var beforeState = testExportWorkbookState();
  clearTestEvents_();

  var result;
  var error;
  try {
    var repeatCount = Math.max(1, Number(scenario.repeatCount || 1));
    for (var iteration = 0; iteration < repeatCount; iteration += 1) {
      result = invokeScenario_(scenario, clientContext, payload, iteration);
    }
  } catch (thrown) {
    error = thrown;
  }

  if (error) {
    recordTestEvent_("TestSupport", "scenarioError", null, {
      scenarioName: scenarioName,
      message: error.message || String(error)
    });
  } else {
    recordTestEvent_("TestSupport", "scenarioResult", null, {
      scenarioName: scenarioName,
      result: result
    });
  }

  var afterState = testExportWorkbookState();
  TEST_EVENTS_ = buildDiffEventsFromWorkbookStates_(beforeState, afterState);

  return {
    scenarioName: scenarioName,
    functionName: scenario.functionName,
    payload: payload,
    clientContext: cloneTestValue_(clientContext),
    ok: !error,
    result: cloneTestValue_(result),
    error: error
      ? {
          name: error.name || "Error",
          message: error.message || String(error),
          stack: error.stack || ""
        }
      : null,
    workbookState: afterState,
    eventTrace: testExportEventTrace()
  };
}

function buildSheetSnapshot_(sheet) {
  var rawValues = sheet.getDataRange().getValues();
  var values = cloneTestValue_(rawValues);
  var headerRow = rawValues[0] || [];
  var widestRowLength = rawValues.reduce(function(max, row) {
    return Math.max(max, row.length);
  }, headerRow.length);
  var headers = [];
  for (var index = 0; index < widestRowLength; index += 1) {
    var value = headerRow[index];
    headers.push(typeof value === "string" && value.length > 0 ? value : "Column " + (index + 1));
  }
  var rows = values.slice(1).map(function(row) {
    var entry = {};
    headers.forEach(function(header, headerIndex) {
      entry[header] = row[headerIndex] !== undefined ? row[headerIndex] : null;
    });
    return entry;
  });
  var headerBackgrounds = [];
  if (sheet.getLastColumn() > 0 && typeof sheet.getRange === "function") {
    try {
      headerBackgrounds = cloneTestValue_(sheet.getRange(1, 1, 1, sheet.getLastColumn()).getBackgrounds()[0] || []);
    } catch (error) {}
  }
  var protections = [];
  if (typeof sheet.getProtections === "function" && SpreadsheetApp.ProtectionType) {
    try {
      protections = cloneTestValue_(
        (sheet.getProtections(SpreadsheetApp.ProtectionType.RANGE) || []).map(function(protection) {
          return {
            rangeA1: protection.getRange().getA1Notation(),
            description: protection.getDescription ? protection.getDescription() : "",
            warningOnly: protection.getWarningOnly ? protection.getWarningOnly() : false
          };
        })
      );
    } catch (error) {}
  }
  return {
    headers: headers,
    rows: rows,
    values: values,
    headerBackgrounds: headerBackgrounds,
    protections: protections
  };
}

function buildDiffEventsFromWorkbookStates_(beforeState, afterState) {
  var events = [];
  var capturedAt = new Date();
  var workbookIds = {};

  Object.keys(beforeState.workbooks || {}).forEach(function(workbookId) {
    workbookIds[workbookId] = true;
  });
  Object.keys(afterState.workbooks || {}).forEach(function(workbookId) {
    workbookIds[workbookId] = true;
  });

  Object.keys(workbookIds).forEach(function(workbookId) {
    var beforeWorkbook = (beforeState.workbooks || {})[workbookId] || { sheets: {} };
    var afterWorkbook = (afterState.workbooks || {})[workbookId] || { sheets: {} };
    var sheetNames = {};

    Object.keys(beforeWorkbook.sheets || {}).forEach(function(sheetName) {
      sheetNames[sheetName] = true;
    });
    Object.keys(afterWorkbook.sheets || {}).forEach(function(sheetName) {
      sheetNames[sheetName] = true;
    });

    Object.keys(sheetNames).forEach(function(sheetName) {
      var beforeSheet = (beforeWorkbook.sheets || {})[sheetName] || { values: [] };
      var afterSheet = (afterWorkbook.sheets || {})[sheetName] || { values: [] };
      var beforeValues = beforeSheet.values || [];
      var afterValues = afterSheet.values || [];
      var beforeRows = Math.max(beforeValues.length - 1, 0);
      var afterRows = Math.max(afterValues.length - 1, 0);
      var addedRows = Math.max(afterRows - beforeRows, 0);

      for (var addedIndex = 0; addedIndex < addedRows; addedIndex += 1) {
        events.push({
          source: "SpreadsheetApp",
          action: "appendRow",
          sheetName: sheetName,
          at: capturedAt
        });
      }

      var comparableRows = Math.max(Math.min(beforeValues.length, afterValues.length), 1);
      var changedCells = 0;
      for (var rowIndex = 0; rowIndex < comparableRows; rowIndex += 1) {
        var beforeRow = beforeValues[rowIndex] || [];
        var afterRow = afterValues[rowIndex] || [];
        var comparableCols = Math.max(beforeRow.length, afterRow.length);
        for (var colIndex = 0; colIndex < comparableCols; colIndex += 1) {
          var beforeValue = beforeRow[colIndex];
          var afterValue = afterRow[colIndex];
          if (normalizeTestValue_(beforeValue) !== normalizeTestValue_(afterValue)) {
            changedCells += 1;
          }
        }
      }

      if (changedCells > 0) {
        events.push({
          source: "SpreadsheetApp",
          action: changedCells === 1 ? "setValue" : "setValues",
          sheetName: sheetName,
          at: capturedAt,
          detail: {
            changedCells: changedCells
          }
        });
      }
    });
  });

  return normalizeTestValue_(events);
}

function testExportWorkbookState() {
  assertTestMode_();

  var clientContext = getCurrentClientContext_();
  if (!clientContext) {
    throw new Error("No client context available for export");
  }

  var workbookIds = [
    getScriptProperty(getScriptPropertyKeys().MASTER_REGISTRY_ID),
    clientContext.masterDataId,
    clientContext.configsId,
    clientContext.emailSettingsId,
    clientContext.logsId
  ].filter(function(value, index, arr) {
    return value && arr.indexOf(value) === index;
  });

  var workbooks = {};
  workbookIds.forEach(function(workbookId) {
    try {
      var workbook = SpreadsheetApp.openById(workbookId);
      var sheets = {};
      workbook.getSheets().forEach(function(sheet) {
        sheets[sheet.getName()] = buildSheetSnapshot_(sheet);
      });
      workbooks[workbookId] = {
        sheets: sheets
      };
    } catch (error) {
      workbooks[workbookId] = {
        error: {
          name: error.name || "Error",
          message: error.message || String(error),
          stack: error.stack || ""
        }
      };
    }
  });

  return {
    clientContext: cloneTestValue_(clientContext),
    scriptProperties: exportRelevantScriptProperties_(),
    workbooks: workbooks
  };
}

function testExportEventTrace() {
  assertTestMode_();

  var clientContext = getCurrentClientContext_();
  if (!clientContext) {
    throw new Error("No client context available for export");
  }

  return {
    clientContext: cloneTestValue_(clientContext),
    scriptProperties: exportRelevantScriptProperties_(),
    events: cloneTestValue_(TEST_EVENTS_)
  };
}

function ensureRegistrySheetWithHeaders_(spreadsheet, sheetName, headers) {
  var sheet = spreadsheet.getSheetByName(sheetName);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(sheetName);
  }
  clearRangeContent_(sheet);
  setHeaderRow_(sheet, headers);
  return sheet;
}

function getOrCreateSandboxOnboardingRoot_() {
  var keys = getScriptPropertyKeys();
  var configuredId = getScriptProperty(keys.ONBOARDING_ROOT_FOLDER_ID);

  if (configuredId) {
    try {
      return DriveApp.getFolderById(configuredId);
    } catch (error) {}
  }

  var folder = DriveApp.createFolder("Sendly Sandbox Onboarding Root");
  setScriptProperty(keys.ONBOARDING_ROOT_FOLDER_ID, folder.getId());
  return folder;
}

function testBootstrapFourWorkbookSandboxClient(options) {
  assertTestMode_();

  options = options || {};
  var keys = getScriptPropertyKeys();
  var clientId = String(options.clientId || "client-0408");
  var clientName = String(options.clientName || "Sample Realty");
  var adminEmail = String(options.adminEmail || "admin@example.com");
  var backupAdminEmails = options.backupAdminEmails || ["backup@example.com"];
  var environment = String(options.environment || "sandbox");
  var featureFlags = options.featureFlags || ["submissions", "referrals", "admin"];
  var approvedLibraryVersion = String(options.approvedLibraryVersion || "1.0.0");
  var intakeDomain = String(options.intakeDomain || "intake.example.com");
  var onboardingRoot = getOrCreateSandboxOnboardingRoot_();
  var onboardingRootId = onboardingRoot.getId();
  var workspaceName =
    String(options.workspaceName || ("Sendly - " + sanitizeWorkspaceName_(clientName) + " - " + sanitizeWorkspaceName_(clientId)));
  var workspaceFolder = findOrCreateFolder_(onboardingRoot, workspaceName);

  var masterData = createOrVerifyWorkbook_(workspaceFolder, "Sendly - Master Data", [
    getSheetNames().REFERRERS,
    getSheetNames().PROSPECTS
  ]);
  var configs = createOrVerifyWorkbook_(workspaceFolder, "Sendly - Configs", [
    getSheetNames().CONFIG,
    getSheetNames().LOOKUP_LISTS,
    getSheetNames().DASHBOARD
  ]);
  var emailSettings = createOrVerifyWorkbook_(workspaceFolder, "Sendly - Email Settings", [
    getSheetNames().TEMPLATES,
    getSheetNames().MERGE_VARIABLES,
    getSheetNames().BRAND_SETTINGS
  ]);
  var logs = createOrVerifyWorkbook_(workspaceFolder, "Sendly - Logs", [
    getSheetNames().SYSTEM_LOG,
    getSheetNames().ERRORS,
    getSheetNames().TRIGGER_AUDIT,
    getSheetNames().JOB_STATUS
  ]);

  seedHeaders_(masterData, configs, emailSettings, logs);
  seedDefaults_(configs, emailSettings);

  var registrySpreadsheet = getMasterRegistrySpreadsheet();
  var registrySheet = ensureRegistrySheetWithHeaders_(
    registrySpreadsheet,
    getSheetNames().CLIENT_REGISTRY,
    REGISTRY_HEADERS_
  );
  ensureRegistrySheetWithHeaders_(
    registrySpreadsheet,
    getSheetNames().TOKEN_INDEX,
    TOKEN_INDEX_HEADERS_
  );
  ensureRegistrySheetWithHeaders_(
    registrySpreadsheet,
    getSheetNames().REGISTRY_AUDIT,
    REGISTRY_AUDIT_HEADERS_
  );

  registrySheet.appendRow([
    clientId,
    clientName,
    adminEmail,
    stringifySemicolonList_(backupAdminEmails),
    workspaceFolder.getId(),
    environment,
    "Active",
    stringifySemicolonList_(featureFlags),
    approvedLibraryVersion,
    intakeDomain,
    masterData.getId(),
    configs.getId(),
    emailSettings.getId(),
    logs.getId(),
    new Date(),
    new Date(),
    "Bootstrapped by TestSupport"
  ]);

  setRuntimeIds({
    MASTER_REGISTRY_ID: getScriptProperty(keys.MASTER_REGISTRY_ID) || "",
    ONBOARDING_ROOT_FOLDER_ID: onboardingRootId,
    ENVIRONMENT: environment,
    APPROVED_LIBRARY_VERSION: approvedLibraryVersion,
    CLIENT_ID: clientId,
    CLIENT_NAME: clientName,
    PRIMARY_FOLDER_ID: workspaceFolder.getId(),
    MASTER_DATA_ID: masterData.getId(),
    CONFIGS_ID: configs.getId(),
    EMAIL_SETTINGS_ID: emailSettings.getId(),
    LOGS_ID: logs.getId()
  });

  return {
    clientId: clientId,
    clientName: clientName,
    primaryFolderId: workspaceFolder.getId(),
    masterDataId: masterData.getId(),
    configsId: configs.getId(),
    emailSettingsId: emailSettings.getId(),
    logsId: logs.getId(),
    adminEmail: adminEmail,
    backupAdminEmails: backupAdminEmails,
    environment: environment,
    featureFlags: featureFlags,
    approvedLibraryVersion: approvedLibraryVersion,
    intakeDomain: intakeDomain
  };
}

function testBootstrapFourWorkbookSandboxClientSafe(options) {
  assertTestMode_();
  try {
    return {
      ok: true,
      result: testBootstrapFourWorkbookSandboxClient(options)
    };
  } catch (error) {
    return {
      ok: false,
      name: error && error.name || "Error",
      message: error && error.message || String(error),
      stack: error && error.stack || ""
    };
  }
}

/**
 * Returns the current value of SENDLY_SIGNING_SECRET in GAS script properties.
 * Useful for diagnosing signing failures in live E2E tests.
 */
function testGetSigningSecret() {
  var props = PropertiesService.getScriptProperties();
  return props.getProperty('SENDLY_SIGNING_SECRET') || null;
}

/**
 * One-shot live E2E sandbox setup:
 *   1. Sets SENDLY_SIGNING_SECRET=<signingSecret> in script properties
 *   2. Ensures TOKEN1234 exists in the Referrers sheet of the active client
 *   3. Ensures the Token Index is up to date
 *
 * @param {string} signingSecret - The HMAC secret the Next.js web app uses (default: "test-secret")
 * @returns {{ ok: boolean, signingSecretSet: boolean, tokenSeeded: boolean, tokenIndexRebuild: boolean }}
 */
function testSetupLiveE2eSandbox(signingSecret) {
  var secret = signingSecret || 'test-secret';

  // ── 1. Set signing secret script property ─────────────────────────────
  var props = PropertiesService.getScriptProperties();
  props.setProperty('SENDLY_SIGNING_SECRET', secret);
  var secretVerify = props.getProperty('SENDLY_SIGNING_SECRET');
  var signingSecretSet = secretVerify === secret;

  // ── 2. Seed TOKEN1234 into Referrers of every active client ───────────
  var tokenSeeded = false;
  try {
    var activeClients = getActiveClientsFromRegistry();
    activeClients.forEach(function(clientContext) {
      var refs = getReferrersSheet(clientContext);
      if (!refs) return;
      var headers = getHeaderMap(refs);
      var tokenCol = headers['Friendly Referral Token'];
      if (!tokenCol) return; // No token column

      // Check if TOKEN1234 already exists
      var data = refs.getDataRange().getValues();
      var exists = false;
      for (var i = 1; i < data.length; i++) {
        if (String(data[i][tokenCol - 1] || '').toUpperCase() === 'TOKEN1234') {
          exists = true;
          break;
        }
      }

      if (!exists) {
        // Append a minimal referrer row with TOKEN1234
        var row = [];
        var colCount = refs.getLastColumn();
        for (var c = 0; c < colCount; c++) row.push('');

        // Fill known columns
        var hMap = {
          'Customer ID':               'CUST-E2E-001',
          'First Name':                'Integration',
          'Last Name':                 'Test',
          'Email':                     'e2e@example.com',
          'Friendly Referral Token':   'TOKEN1234',
          'Internal Secure ID':        'SECURE-E2E-001',
          'Referral Link':             'https://intake.example.com/?ref=TOKEN1234',
          'Link Generated':            true,
          'Status':                    'Active',
          'Category':                  'Standard Customers',
          'Property Address':          '1 E2E Test Blvd'
        };

        Object.keys(hMap).forEach(function(hName) {
          var col = headers[hName];
          if (col) row[col - 1] = hMap[hName];
        });

        refs.appendRow(row);
        tokenSeeded = true;
        console.log('Seeded TOKEN1234 into Referrers for client: ' + clientContext.clientId);
      } else {
        tokenSeeded = true; // already present
        console.log('TOKEN1234 already present in Referrers for client: ' + clientContext.clientId);
      }

      // Also add to token index if missing
      indexReferralTokenForClient('TOKEN1234', clientContext);
    });
  } catch (e) {
    console.error('Error seeding token:', e && e.message || e);
  }

  // ── 3. Rebuild token index ─────────────────────────────────────────────
  var tokenIndexRebuild = false;
  try {
    rebuildTokenIndexCache_();
    tokenIndexRebuild = true;
  } catch (e2) {
    console.error('Token index rebuild error:', e2 && e2.message || e2);
  }

  return {
    ok: signingSecretSet,
    signingSecretSet: signingSecretSet,
    signingSecretValue: secretVerify,
    tokenSeeded: tokenSeeded,
    tokenIndexRebuild: tokenIndexRebuild
  };
}

function testSetScriptProperty(key, value) {
  PropertiesService.getScriptProperties().setProperty(key, value);
  return { ok: true, key: key, value: value };
}

function testRunTrigger(funcName) {
  switch (funcName) {
    case 'resumeReferralLinksTrigger': resumeReferralLinksTrigger(); break;
    case 'resumeQRCodesTrigger': resumeQRCodesTrigger(); break;
    case 'resumeWelcomeEmailsTrigger': resumeWelcomeEmailsTrigger(); break;
    case 'runScheduledFollowUpsTrigger': runScheduledFollowUpsTrigger(); break;
    default: return { ok: false, error: 'Unknown trigger' };
  }
  return { ok: true, trigger: funcName };
}

/**
 * Returns the array produced by getInstalledTriggerInfo().
 * Used by test-trigger-info-sidebar.mjs to assert schedule metadata is correct.
 */
function testGetTriggerInfo() {
  return getInstalledTriggerInfo();
}

/**
 * Reads all RESUME_ROW_* bookmark properties for a given clientId.
 * Returns an object: { sendWelcomeEmails: <string|null>, generateReferralLinks: <string|null>, generateQRCodes: <string|null> }
 */
function testGetResumeBookmarks(clientId) {
  var props = PropertiesService.getScriptProperties();
  return {
    sendWelcomeEmails:      props.getProperty('RESUME_ROW_sendWelcomeEmails_'      + clientId),
    generateReferralLinks:  props.getProperty('RESUME_ROW_generateReferralLinks_'  + clientId),
    generateQRCodes:        props.getProperty('RESUME_ROW_generateQRCodes_'        + clientId)
  };
}

/**
 * Clears all RESUME_ROW_* bookmark properties for a given clientId.
 * Call this at the start of bookmark-related tests to ensure a clean slate.
 */
function testClearResumeBookmarks(clientId) {
  var props = PropertiesService.getScriptProperties();
  props.deleteProperty('RESUME_ROW_sendWelcomeEmails_'      + clientId);
  props.deleteProperty('RESUME_ROW_generateReferralLinks_'  + clientId);
  props.deleteProperty('RESUME_ROW_generateQRCodes_'        + clientId);
  return { ok: true, clientId: clientId };
}

