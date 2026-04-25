function provisionClientWorkspaceForClient(clientId, clientName) {
  var start = new Date();
  var keys = getScriptPropertyKeys();
  var onboardingRootId = getRequiredProperty(keys.ONBOARDING_ROOT_FOLDER_ID);
  var onboardingRoot = DriveApp.getFolderById(onboardingRootId);
  var workspaceName = 'Sendly - ' + sanitizeWorkspaceName_(clientName) + ' - ' + sanitizeWorkspaceName_(clientId);
  var workspaceFolder = findOrCreateFolder_(onboardingRoot, workspaceName);
  var workspaceFolderId = workspaceFolder.getId();

  var updated = updateClientRegistryRecord(clientId, {
    clientName: clientName,
    primaryFolderId: workspaceFolderId,
    lifecycleStatus: 'Setup In Progress',
    lastActivity: new Date(),
    notes: 'Workspace provisioned under onboarding root'
  });
  if (!updated) throw new Error('Client must exist in registry before provisioning: ' + clientId);

  var clientContext = getClientContext(clientId);
  //logSystemEvent(clientContext, { scriptName: 'provisionClientWorkspaceForClient', status: 'Success', completionTime: Math.round((new Date() - start) / 1000), notes: 'Workspace ready at folder ' + workspaceFolderId });
  return clientContext;
}

function onboardClient(clientId, clientName) {
  var clientContext = provisionClientWorkspaceForClient(clientId, clientName);
  return masterSetupForClient(clientContext);
}

function masterSetupForClient(clientContext) {
  var start = new Date();
  clientContext = requireClientWorkspace(clientContext);
  validateExecutionContext({ clientId: clientContext.clientId, folderId: clientContext.primaryFolderId, allowedStates: ['Setup In Progress', 'Ready for Onboarding', 'Active'], adminEmail: clientContext.adminEmail || Session.getActiveUser().getEmail() });
  //logSystemEvent(clientContext, { scriptName: 'masterSetupForClient', status: 'Started', notes: 'Setup started for ' + clientContext.clientName });

  var primaryFolder = DriveApp.getFolderById(clientContext.primaryFolderId);
  getCustomerCategories().forEach(function(cat) { findOrCreateFolder_(primaryFolder, 'QR - ' + cat); });

  var masterData = createOrVerifyWorkbook_(primaryFolder, 'Sendly - Master Data', [getSheetNames().REFERRERS, getSheetNames().PROSPECTS]);
  var configs = createOrVerifyWorkbook_(primaryFolder, 'Sendly - Configs', [getSheetNames().CONFIG, getSheetNames().LOOKUP_LISTS, getSheetNames().DASHBOARD]);
  var emailSettings = createOrVerifyWorkbook_(primaryFolder, 'Sendly - Email Settings', [getSheetNames().TEMPLATES, getSheetNames().MERGE_VARIABLES, getSheetNames().BRAND_SETTINGS]);
  var logs = createOrVerifyWorkbook_(primaryFolder, 'Sendly - Logs', [
  getSheetNames().SYSTEM_LOG,
  getSheetNames().ERRORS,
  getSheetNames().TRIGGER_AUDIT,
  getSheetNames().JOB_STATUS    // ADD THIS
]);

  seedHeaders_(masterData, configs, emailSettings, logs);
  seedDefaults_(configs, emailSettings);
  applyWorkbookOwnershipStandards_(masterData);
  applyWorkbookOwnershipStandards_(configs);
  applyWorkbookOwnershipStandards_(emailSettings);
  applyWorkbookOwnershipStandards_(logs);

  // Ensure Legend tabs exist in all 4 workbooks (idempotent).
  seedLegendSheet_(masterData);
  seedLegendSheet_(configs);
  seedLegendSheet_(emailSettings);
  seedLegendSheet_(logs);

  updateClientRegistryRecord(clientContext.clientId, {
    lifecycleStatus: 'Ready for Onboarding',
    masterDataId: masterData.getId(),
    configsId: configs.getId(),
    emailSettingsId: emailSettings.getId(),
    logsId: logs.getId(),
    setupDate: new Date(),
    lastActivity: new Date(),
    notes: 'Setup completed successfully'
  });

  var readyContext = getClientContext(clientContext.clientId);
  shareClientWorkbooks_(readyContext);
  try {
    deployClientShim_(masterData.getId(), clientContext.clientId);
  } catch (shimError) {
    logError(readyContext, { scriptName: 'deployClientShim_', reason: 'Failed to deploy client shim: ' + String(shimError) });
  }
  logSystemEvent(readyContext, { scriptName: 'masterSetupForClient', status: 'Success', completionTime: Math.round((new Date() - start) / 1000), notes: 'Setup completed for ' + clientContext.clientName });
// AFTER
  verifySetupForClient_(clientContext.clientId);

  // Auto-promote to Active so menu actions (which require Active) can run
  // immediately after onboarding without an operator hand-edit in the Registry.
  // updateClientRegistryRecord emits a LIFECYCLE_CHANGE audit row automatically.
  updateClientRegistryRecord(clientContext.clientId, {
    lifecycleStatus: 'Active',
    lastActivity: new Date()
  });

  // Set this as the active client so menu actions run against the correct client
  PropertiesService.getScriptProperties().setProperty('CLIENT_ID', clientContext.clientId);

  try {
    logRegistryAudit(
      'SETUP_COMPLETE',
      clientContext.adminEmail || getActiveUserEmail_(),
      clientContext.clientId,
      '',
      'Active',
      'Full client setup completed for ' + clientContext.clientName
    );
  } catch (auditError) {
    // Audit failures must never break setup.
  }

  var activeContext = getClientContext(clientContext.clientId);

  try {
    SpreadsheetApp.getUi().alert('✅ Client ' + clientContext.clientId + ' (' + clientContext.clientName + ') is now active and ready.');
  } catch (error) {}

  return activeContext;
}

function verifySetupForClient_(clientId) {
  var clientContext = getClientContext(clientId);
  ['primaryFolderId', 'masterDataId', 'configsId', 'emailSettingsId', 'logsId'].forEach(function(key) {
    if (!clientContext[key]) throw new Error('Setup verification failed for ' + clientId + ': missing ' + key);
  });
  //logSystemEvent(clientContext, { scriptName: 'verifySetupForClient', status: 'Success', notes: 'All client runtime IDs verified' });
}

function createOrVerifyWorkbook_(folder, expectedName, requiredSheets) {
  var files = folder.getFilesByName(expectedName);
  var file = files.hasNext() ? files.next() : null;
  var ss = file ? SpreadsheetApp.open(file) : SpreadsheetApp.create(expectedName);
  if (!file) moveFileToFolder_(DriveApp.getFileById(ss.getId()), folder);
  requiredSheets.forEach(function(name) { if (!ss.getSheetByName(name)) ss.insertSheet(name); });
  return ss;
}

function findOrCreateFolder_(parentFolder, folderName) {
  var folders = parentFolder.getFoldersByName(folderName); // Only ONE argument here
  return folders.hasNext() ? folders.next() : parentFolder.createFolder(folderName);
}

function moveFileToFolder_(file, folder) {
  try { folder.addFile(file); } catch (e) {}
  var parents = file.getParents();
  while (parents.hasNext()) {
    var parent = parents.next();
    if (parent.getId() !== folder.getId()) {
      try { parent.removeFile(file); } catch (e) {}
    }
  }
  return true;
}

function sanitizeWorkspaceName_(value) {
  return String(value || '').replace(/[\\\/:*?\"<>|#%&{$!\'@+=`]/g, ' ').replace(/\\s+/g, ' ').trim();
}

function seedHeaders_(masterData, configs, emailSettings, logs) {

  // Referrers - 18 columns per schema
  masterData.getSheetByName('Referrers').getRange(1, 1, 1, 18).setValues([[
    'Customer ID', 'First Name', 'Last Name', 'Email', 'Phone', 'Category',
    'Property Address', 'Friendly Referral Token', 'Internal Secure ID', 'Referral Link',
    'QR Drive Link', 'Link Generated', 'QR Generated', 'Welcome Email Sent',
    'Status', 'Referral Count', 'Conversion Count', 'Conversion Rate'
  ]]);

  // Prospects - 33 columns per schema
  masterData.getSheetByName('Prospects').getRange(1, 1, 1, 33).setValues([[
    'Submission ID', 'Timestamp', 'Friendly Referral Token', 'Internal Secure ID',
    'Ref Customer ID', 'Ref First Name', 'Ref Last Name', 'Prospect First Name',
    'Prospect Last Name', 'Prospect Email', 'Prospect Phone', 'Property Address',
    'Comments', 'Status', 'Confirmation Email Sent', 'Follow-Up 1 Sent',
    'Follow-Up 2 Sent', 'Webhook Posted', 'Reward Status', 'Reward Issued',
    'Reward Notification Sent', 'Duplicate Check Result', 'Suspicious Flags',
    'Property Type', 'Property Index', 'Is Primary Protest', 'Mailing Address',
    'Submitter Role', 'Terms Agreed At', 'Idempotency Key', 'Source IP Hash',
    'Request Fingerprint', 'Self-Reported Referral'
  ]]);

  // Config - single header row (KEY, VALUE, NOTES stays same)
  configs.getSheetByName('Config').getRange(1, 1, 1, 13).setValues([[
  'Base URL', 'Batch Size', 'Token Length', 'Throttle Hours', 'QR Image Size',
  'Environment', 'Follow-Up Enabled', 'Follow-Up 1 Days', 'Follow-Up 1 Subject',
  'Follow-Up 1 Body', 'Follow-Up 2 Days', 'Follow-Up 2 Subject', 'Follow-Up 2 Body'
]]);

  // Dashboard
   configs.getSheetByName('Dashboard').getRange(1, 1, 1, 3).setValues([['Section', 'Metric', 'Formula']]);


  // Templates - 7 columns per schema
  emailSettings.getSheetByName('Templates').getRange(1, 1, 1, 7).setValues([[
    'Template Code', 'Subject', 'Preheader', 'HTML Body', 'Enabled', 'Audience', 'Trigger Event'
  ]]);

  // Merge Variables
  emailSettings.getSheetByName('Merge Variables').getRange(1, 1, 1, 3).setValues([['Variable', 'Description', 'Example']]);

  // Brand Settings
  emailSettings.getSheetByName('Brand Settings').getRange(1, 1, 1, 9).setValues([[
    'Company Name', 'From Email', 'Reply-To', 'Phone', 'Website', 'Logo URL',
    'Social Facebook', 'Social Instagram', 'Social Nextdoor'
  ]]);

  // System Log
  logs.getSheetByName('System Log').getRange(1, 1, 1, 9).setValues([[
    'Log ID', 'Timestamp', 'Script Name', 'Status', 'Rows Processed', 'Rows Skipped',
    'Errors', 'Completion Time', 'Notes'
  ]]);

  // Errors - 6 columns per schema (added Payload)
  logs.getSheetByName('Errors').getRange(1, 1, 1, 6).setValues([[
    'Timestamp', 'Script Name', 'Row Number', 'Customer ID', 'Reason', 'Payload'
  ]]);

  // Trigger Audit - 7 columns per schema
  logs.getSheetByName('Trigger Audit').getRange(1, 1, 1, 7).setValues([[
    'Trigger ID', 'Timestamp', 'Trigger Type', 'Client ID', 'Status', 'Rows Processed', 'Notes'
  ]]);

  // Job Status sheet in Logs workbook
  logs.getSheetByName('Job Status').getRange(1, 1, 1, 10).setValues([[
    'Job ID', 'Job Type', 'Status', 'Total Rows', 
    'Processed Rows', 'Skipped Rows', 'Errors', 
    'Started At', 'Updated At', 'Notes'
  ]]);

}

function seedDefaults_(configs, emailSettings) {

  // Config sheet — column-based, row 1 = headers, row 2 = values
  configs.getSheetByName('Config').getRange(2, 1, 1, 13).setValues([[
    '',           // A - Base URL (client fills in)
    500,          // B - Batch Size
    12,           // C - Token Length
    24,           // D - Throttle Hours
    300,          // E - QR Image Size
    'DEV',        // F - Environment
    true,         // G - Follow-Up Enabled
    3,            // H - Follow-Up 1 Days
    '',           // I - Follow-Up 1 Subject
    '',           // J - Follow-Up 1 Body
    7,            // K - Follow-Up 2 Days
    '',           // L - Follow-Up 2 Subject
    ''            // M - Follow-Up 2 Body
  ]]);

  // Lookup Lists sheet
  configs.getSheetByName('Lookup Lists').getRange(1, 1, 1, 2).setValues([['List', 'Values']]);
  configs.getSheetByName('Lookup Lists').getRange(2, 1, 5, 2).setValues([
    ['Referral Lifecycle Status', 'Invited, Link Clicked, Lead Submitted, Qualified, Converted, Lost'],
    ['Customer Category', 'Standard Customers, Realtor Partners, Strategic Partners, Uncategorized'],
    ['Prospect Status', 'Submitted, Throttled, Confirmed, Qualified, Won, Lost, Closed'],
    ['Reward Status', 'None, Pending, Issued, Redeemed'],
    ['Duplicate Result', 'Clean, Hard Duplicate, Soft Flag']
  ]);

  // Dashboard sheet — seed structure with sections and metrics
  // Dashboard sheet — labels only, values written by refreshDashboardForClient
configs.getSheetByName('Dashboard').getRange(2, 1, 11, 3).setValues([
  ['KPIs',        'Total Referrers',       ''],
  ['',            'Active Links',          ''],
  ['',            'Submissions This Month',''],
  ['',            '',                      ''],
  ['Leaderboard', 'Customer ID',           ''],
  ['',            'Referrer Name',         ''],
  ['',            'Total Referrals',       ''],
  ['',            'Won',                   ''],
  ['',            'In Progress',           ''],
  ['',            'Lost',                  ''],
  ['',            'Conversion Rate',       '']
]);

  // Templates sheet — 4 default templates
  emailSettings.getSheetByName('Templates').getRange(2, 1, 4, 7).setValues([
    ['welcome', 'Welcome to Our Referral Program, {{referrer_first_name}}!', 'Your referral link is ready to share.',
     '<h2>Hi {{referrer_first_name}},</h2><p>Welcome to the {{company_name}} referral program!</p><p>Your unique referral link: <a href="{{referral_link}}">{{referral_link}}</a></p><p>Thank you,<br>{{company_name}} Team</p>',
     true, 'referrer', 'link_generated'],
    ['confirmation', 'We received your referral submission!', 'Thank you for submitting a referral.',
     '<h2>Hi {{prospect_first_name}},</h2><p>Thank you! We received your submission (ID: {{submission_id}}) for {{property_address}}.</p><p>We will be in touch soon.<br>{{company_name}} Team</p>',
     true, 'prospect', 'submission_confirmed'],
    ['followup1', 'Following up on your referral', 'Just checking in on your referral.',
     '<h2>Hi {{referrer_first_name}},</h2><p>Have you had a chance to share your referral link? <a href="{{referral_link}}">{{referral_link}}</a></p><p>{{company_name}} Team</p>',
     true, 'referrer', 'followup1'],
    ['followup2', 'Still here to help — your referral link', 'Your referral link is still active.',
     '<h2>Hi {{referrer_first_name}},</h2><p>Your referral link is still active: <a href="{{referral_link}}">{{referral_link}}</a></p><p>{{company_name}} Team</p>',
     true, 'referrer', 'followup2']
  ]);

  // Merge Variables sheet
  emailSettings.getSheetByName('Merge Variables').getRange(2, 1, 9, 3).setValues([
    ['{{company_name}}', 'Client company name', 'Acme Realty'],
    ['{{referrer_first_name}}', 'Referrer first name', 'John'],
    ['{{referrer_full_name}}', 'Referrer full name', 'John Smith'],
    ['{{prospect_first_name}}', 'Prospect first name', 'Jane'],
    ['{{prospect_full_name}}', 'Prospect full name', 'Jane Doe'],
    ['{{referral_link}}', 'Unique referral link', 'https://referrals.acme.com/?ref=ABC123'],
    ['{{qr_image_url}}', 'QR Drive link', 'https://drive.google.com/...'],
    ['{{submission_id}}', 'Prospect submission ID', 'SUB-001'],
    ['{{property_address}}', 'Prospect property', '123 Main St']
  ]);

  // Brand Settings placeholder row
  emailSettings.getSheetByName('Brand Settings').getRange(2, 1, 1, 9).setValues([[
    '', '', '', '', '', '', '', '', ''
  ]]);
}

function getOwnershipColors_() {
  return {
    editable: '#ffffff',
    system: '#d9eaf7',
    derived: '#e6e6e6'
  };
}

function getWorkbookOwnershipSpecs_() {
  return {
    Referrers: [
      'editable', 'editable', 'editable', 'editable', 'editable', 'editable', 'editable',
      'system', 'system', 'system', 'system', 'system', 'system', 'system',
      'editable',
      'derived', 'derived', 'derived'
    ],
    Prospects: [
      'system', 'system', 'system', 'system', 'system', 'system', 'system',
      'system', 'system', 'system', 'system', 'system', 'system',
      'editable',
      'system', 'system', 'system', 'system',
      'editable',
      'system', 'system',
      'derived', 'derived',
      'system', 'system', 'system', 'system', 'system', 'system', 'system', 'system', 'system', 'system'
    ],
    Config: [
      'editable', 'editable', 'editable', 'editable', 'editable', 'editable', 'editable',
      'editable', 'editable', 'editable', 'editable', 'editable', 'editable'
    ],
    'Lookup Lists': ['editable', 'editable'],
    Dashboard: ['derived', 'derived', 'derived'],
    Templates: ['editable', 'editable', 'editable', 'editable', 'editable', 'editable', 'editable'],
    'Merge Variables': ['derived', 'derived', 'derived'],
    'Brand Settings': [
      'editable', 'editable', 'editable', 'editable', 'editable',
      'editable', 'editable', 'editable', 'editable'
    ],
    'System Log': ['system', 'system', 'system', 'system', 'system', 'system', 'system', 'system', 'system'],
    Errors: ['system', 'system', 'system', 'system', 'system', 'system'],
    'Trigger Audit': ['system', 'system', 'system', 'system', 'system', 'system', 'system'],
    'Job Status': ['system', 'system', 'system', 'system', 'system', 'system', 'system', 'system', 'system', 'system']
  };
}

function applyWorkbookOwnershipStandards_(workbook) {
  var specs = getWorkbookOwnershipSpecs_();
  Object.keys(specs).forEach(function(sheetName) {
    var sheet = workbook.getSheetByName(sheetName);
    if (!sheet) return;
    applySheetOwnershipStandards_(sheet, specs[sheetName]);
  });
  seedLegendSheet_(workbook);
}

function applySheetOwnershipStandards_(sheet, ownership) {
  if (!sheet || !ownership || !ownership.length) return;

  var colors = getOwnershipColors_();
  sheet.getRange(1, 1, 1, ownership.length).setBackgrounds([
    ownership.map(function(type) {
      return colors[type] || colors.editable;
    })
  ]);

  clearOwnershipProtections_(sheet);

  var startCol = null;
  var currentType = null;
  for (var index = 0; index <= ownership.length; index++) {
    var type = ownership[index] || null;
    if (type === currentType) continue;

    if (startCol !== null && currentType && currentType !== 'editable') {
      protectOwnedColumns_(sheet, startCol, index - startCol + 1, currentType);
    }

    startCol = type && type !== 'editable' ? index + 1 : null;
    currentType = type;
  }
}

function protectOwnedColumns_(sheet, startCol, numCols, ownershipType) {
  if (!sheet || !startCol || !numCols) return;
  var rowCount = 999;
  if (typeof sheet.getMaxRows === 'function') {
    rowCount = Math.max(sheet.getMaxRows() - 1, 1);
  }
  var protection = sheet.getRange(2, startCol, rowCount, numCols).protect();
  if (protection.setDescription) {
    protection.setDescription('Sendly ownership:' + ownershipType);
  }
  if (protection.setWarningOnly) {
    protection.setWarningOnly(false);
  }
}

function clearOwnershipProtections_(sheet) {
  if (!sheet || !sheet.getProtections || !SpreadsheetApp.ProtectionType) return;
  var protections = sheet.getProtections(SpreadsheetApp.ProtectionType.RANGE) || [];
  protections.forEach(function(protection) {
    var description = protection.getDescription ? String(protection.getDescription() || '') : '';
    if (description.indexOf('Sendly ownership:') === 0 && protection.remove) {
      protection.remove();
    }
  });
}

function seedLegendSheet_(workbook) {
  var sheetName = getSheetNames().LEGEND;
  var colors = getOwnershipColors_();
  var legend = workbook.getSheetByName(sheetName);
  if (!legend) {
    legend = workbook.insertSheet(sheetName);
  }

  legend.getDataRange().clearContent();
  legend.getRange(1, 1, 1, 3).setValues([[
    'Meaning', 'Color', 'Notes'
  ]]);
  legend.getRange(2, 1, 3, 3).setValues([
    ['Editable', colors.editable, 'Client/admin-managed input columns'],
    ['System Managed', colors.system, 'Protected columns populated by Sendly'],
    ['Derived', colors.derived, 'Protected reporting or calculated columns']
  ]);
  legend.getRange(2, 2, 3, 1).setBackgrounds([
    [colors.editable],
    [colors.system],
    [colors.derived]
  ]);
}

/**
 * Idempotently ensures that the Legend tab exists (with the three ownership-
 * colour rows) in all four client workbooks.  Safe to call multiple times.
 * Can be invoked as a standalone menu action or live scenario to repair a
 * sandbox that was bootstrapped without running masterSetupForClient.
 */
function ensureLegendTabsForClient(clientContext) {
  var workbookIds = [
    clientContext.masterDataId,
    clientContext.configsId,
    clientContext.emailSettingsId,
    clientContext.logsId
  ];
  workbookIds.forEach(function(workbookId) {
    if (!workbookId) return;
    try {
      var workbook = SpreadsheetApp.openById(workbookId);
      seedLegendSheet_(workbook);
    } catch (e) {
      // Non-fatal — log and continue for remaining workbooks.
      try {
        logError(clientContext, {
          scriptName: 'ensureLegendTabsForClient',
          reason: 'Failed to seed Legend tab for workbook ' + workbookId + ': ' + String(e && e.message || e)
        });
      } catch (innerE) {}
    }
  });
}

function shareClientWorkbooks_(clientContext) {
  var adminEmails = [clientContext.adminEmail]
    .concat(clientContext.backupAdminEmails || [])
    .filter(function(email) { return email && String(email).trim(); })
    .map(function(email) { return String(email).trim(); });

  if (!adminEmails.length) return;

  // Per-workbook sharing roles (Decision 15a + Shim Update):
  // Master Data = Editor, Configs = Editor, Email Settings = Editor, Logs = Not shared
  var shareMap = [
    { id: clientContext.masterDataId, role: 'editor', label: 'Master Data' },
    { id: clientContext.configsId, role: 'editor', label: 'Configs' },
    { id: clientContext.emailSettingsId, role: 'editor', label: 'Email Settings' }
    // Logs workbook is intentionally NOT shared
  ];

  shareMap.forEach(function(entry) {
    adminEmails.forEach(function(email) {
      try {
        var file = DriveApp.getFileById(entry.id);
        if (entry.role === 'viewer') {
          file.addViewer(email);
        } else {
          file.addEditor(email);
        }
      } catch (error) {
        logError(clientContext, {
          scriptName: 'shareClientWorkbooks_',
          reason: 'Failed to share ' + entry.label + ' (' + entry.role + ') with ' + email + ': ' + String(error && error.message || error)
        });
      }
    });
  });
}

function normalizeAppsScriptWebAppUrl_(value) {
  var url = String(value || '').trim();
  if (!url) return '';
  if (/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/(?:exec|dev)(?:[?#].*)?$/i.test(url)) {
    return url;
  }
  return '';
}

function resolveEngineWebAppUrl_() {
  var keys = getScriptPropertyKeys();
  var configuredUrl = String(getScriptProperty(keys.SENDLY_APPS_SCRIPT_URL) || '').trim();
  if (configuredUrl) {
    var normalizedConfiguredUrl = normalizeAppsScriptWebAppUrl_(configuredUrl);
    if (normalizedConfiguredUrl) return normalizedConfiguredUrl;
    throw new Error(
      'Invalid SENDLY_APPS_SCRIPT_URL script property. Expected a deployed Apps Script web app /exec URL, received: ' +
      configuredUrl
    );
  }

  var discoveredUrl = '';
  try {
    var service = ScriptApp.getService ? ScriptApp.getService() : null;
    discoveredUrl = service && service.getUrl ? String(service.getUrl() || '').trim() : '';
  } catch (error) {
    discoveredUrl = '';
  }

  var normalizedDiscoveredUrl = normalizeAppsScriptWebAppUrl_(discoveredUrl);
  if (normalizedDiscoveredUrl) return normalizedDiscoveredUrl;

  throw new Error(
    'Missing deployed Sendly web app URL. Set script property SENDLY_APPS_SCRIPT_URL to the deployed Apps Script /exec URL before provisioning client shims.'
  );
}

function deployClientShim_(masterDataWorkbookId, clientId) {
  var secret = getSigningSecret_();
  var apiToken = computeDoGetToken_(clientId, secret);
  var webAppUrl = resolveEngineWebAppUrl_();

  var shimCode = getClientShimCode_()
    .replace('{{ENGINE_URL}}', webAppUrl)
    .replace('{{CLIENT_ID}}', clientId)
    .replace('{{API_TOKEN}}', apiToken);

  var token = ScriptApp.getOAuthToken();

  // 1. Create bound script project
  var createResp = UrlFetchApp.fetch('https://script.googleapis.com/v1/projects', {
    method: 'post',
    headers: { 'Authorization': 'Bearer ' + token },
    contentType: 'application/json',
    payload: JSON.stringify({ title: 'Sendly Client Menu', parentId: masterDataWorkbookId })
  });
  var project = JSON.parse(createResp.getContentText());

  // 2. Push shim files
  UrlFetchApp.fetch('https://script.googleapis.com/v1/projects/' + project.scriptId + '/content', {
    method: 'put',
    headers: { 'Authorization': 'Bearer ' + token },
    contentType: 'application/json',
    payload: JSON.stringify({
      files: [
        { name: 'Code', type: 'SERVER_JS', source: shimCode },
        { name: 'Sidebar', type: 'HTML', source: getClientShimSidebar_() },
        { name: 'appsscript', type: 'JSON', source: getClientShimManifest_() }
      ]
    })
  });
}

function generateClientShimBundle(clientId) {
  var secret = getSigningSecret_();
  var apiToken = computeDoGetToken_(clientId, secret);
  var webAppUrl = resolveEngineWebAppUrl_();

  var shimCode = getClientShimCode_()
    .replace('{{ENGINE_URL}}', webAppUrl)
    .replace('{{CLIENT_ID}}', clientId)
    .replace('{{API_TOKEN}}', apiToken);
    
  console.log('=== CLIENT SHIM BUNDLE FOR ' + clientId + ' ===\n' +
              '// Copy the following code into Code.gs of the bound script:\n\n' +
              shimCode + '\n\n' +
              '// You will also need to copy Sidebar.html from 0408/client-shim/Sidebar.html\n' +
              '// and update appsscript.json similarly.');
}

function getClientShimCode_() {
  return [
    "// ─── Client Configuration (set during provisioning) ────────────────",
    "var ENGINE_URL  = '{{ENGINE_URL}}';",
    "var CLIENT_ID   = '{{CLIENT_ID}}';",
    "var API_TOKEN   = '{{API_TOKEN}}';",
    "",
    "// ─── Menu ──────────────────────────────────────────────────────────",
    "function onOpen() {",
    "  SpreadsheetApp.getUi().createMenu('Sendly')",
    "    .addItem('Run All (Links → QR → Emails)', 'runAll')",
    "    .addSeparator()",
    "    .addItem('Generate Referral Links', 'generateLinks')",
    "    .addItem('Generate QR Codes', 'generateQR')",
    "    .addItem('Send Welcome Emails', 'sendWelcome')",
    "    .addItem('Refresh Dashboard', 'refreshDashboard')",
    "    .addSeparator()",
    "    .addItem('Dashboard', 'showDashboard')",
    "    .addToUi();",
    "}",
    "",
    "function getEngineUrl_() {",
    "  var url = String(ENGINE_URL || '').trim();",
    "  if (!/^https:\\/\\/script\\.google\\.com\\/macros\\/s\\/[A-Za-z0-9_-]+\\/(exec|dev)(?:[?#].*)?$/.test(url)) {",
    "    throw new Error('ENGINE_URL is not a deployed Apps Script web app URL. Update SENDLY_APPS_SCRIPT_URL and redeploy the client shim.');",
    "  }",
    "  return url;",
    "}",
    "",
    "// ─── Engine Proxy ──────────────────────────────────────────────────",
    "function callEngine_(action) {",
    "  var response;",
    "  try {",
    "    response = UrlFetchApp.fetch(getEngineUrl_(), {",
    "      method: 'post',",
    "      contentType: 'application/json',",
    "      payload: JSON.stringify({",
    "        payload: {",
    "          type: 'client-api',",
    "          clientId: CLIENT_ID,",
    "          token: API_TOKEN,",
    "          action: action",
    "        }",
    "      })",
    "    });",
    "  } catch (e) {",
    "    SpreadsheetApp.getUi().alert('❌ Network Error: ' + e.toString());",
    "    return { ok: false };",
    "  }",
    "  var result = JSON.parse(response.getContentText());",
    "  if (result.needsGmailAuth && result.authUrl) {",
    "    var authUrl = result.authUrl;",
    "    var html = HtmlService.createHtmlOutput(",
    "      '<!DOCTYPE html><html><head><meta charset=\"UTF-8\">'",
    "      + '<style>'",
    "      + 'body{font-family:Arial,sans-serif;text-align:center;padding:24px 20px;margin:0;background:#fff;}'",
    "      + 'h3{color:#333;margin:0 0 10px;font-size:15px;}'",
    "      + 'p{color:#666;font-size:12px;line-height:1.5;margin:6px 0;}'",
    "      + '.btn{display:inline-block;margin:14px 0 10px;padding:10px 22px;background:#4285f4;'",
    "      + 'color:#fff;text-decoration:none;border-radius:4px;font-size:13px;font-weight:bold;}'",
    "      + '</style></head><body>'",
    "      + '<h3>&#128231; Gmail Authorization Required</h3>'",
    "      + '<p>To send emails from your Gmail account,<br>Sendly needs your permission.</p>'",
    "      + '<a class=\"btn\" href=\"' + authUrl + '\" target=\"_blank\">Authorize Gmail &rarr;</a>'",
    "      + '<p style=\"color:#999;font-size:11px;\">After authorizing, return here and<br>click the menu item again.</p>'",
    "      + '</body></html>'",
    "    ).setWidth(380).setHeight(220);",
    "    SpreadsheetApp.getUi().showModalDialog(html, '📧 Gmail Authorization Required');",
    "    return result;",
    "  }",
    "  if (result.ok) {",
    "    SpreadsheetApp.getUi().alert('✅ ' + (result.message || 'Done'));",
    "  } else {",
    "    SpreadsheetApp.getUi().alert('❌ ' + (result.error || 'An error occurred'));",
    "  }",
    "  return result;",
    "}",
    "",
    "function runAll()           { callEngine_('runAll'); }",
    "function generateLinks()    { callEngine_('generateLinks'); }",
    "function generateQR()       { callEngine_('generateQR'); }",
    "function sendWelcome()      { callEngine_('sendWelcome'); }",
    "function refreshDashboard() { callEngine_('refreshDashboard'); }",
    "",
    "// ─── Sidebar ───────────────────────────────────────────────────────",
    "function showDashboard() {",
    "  var html = HtmlService.createHtmlOutputFromFile('Sidebar')",
    "    .setTitle('Sendly Dashboard').setWidth(280);",
    "  SpreadsheetApp.getUi().showSidebar(html);",
    "}",
    "",
    "function getSidebarData() {",
    "  var response = UrlFetchApp.fetch(getEngineUrl_(), {",
    "    method: 'post',",
    "    contentType: 'application/json',",
    "    payload: JSON.stringify({",
    "      payload: {",
    "        type: 'client-api',",
    "        clientId: CLIENT_ID,",
    "        token: API_TOKEN,",
    "        action: 'getSidebarData'",
    "      }",
    "    })",
    "  });",
    "  return JSON.parse(response.getContentText()).result || { job: null, kpis: null };",
    "}"
  ].join('\n');
}

function getClientShimSidebar_() {
  // Return the contents of Sidebar.html with branded header
  var html = HtmlService.createHtmlOutputFromFile('Sidebar').getContent();
  // We cannot read client-shim/Sidebar.html easily from a string during runtime unless we compiled it in.
  // Instead, since the engine UI sidebar code is very similar, we can reuse it, 
  // but it expects engine's getSidebarData payload. 
  // Oh, wait, we provide the sidebar content directly as a string or read from engine's Sidebar if identical.
  // We'll read the engine's Sidebar.html for now and just replace the header if we want, or leave as is.
  var content = HtmlService.createHtmlOutputFromFile('Sidebar').getContent();
  // Modify it dynamically: in the JS, replace 'Sending Engine' with the data.clientName
  content = content.replace('<h2>Sendly Engine</h2>', '<h2 id="client-name-hdr">Sendly Engine</h2>');
  content = content.replace('renderKpis(data.kpis);', 'renderKpis(data.kpis); if(data.clientName) document.getElementById("client-name-hdr").innerText=data.clientName;');
  return content;
}

function getClientShimManifest_() {
  return JSON.stringify({
    "timeZone": "America/New_York",
    "dependencies": {},
    "exceptionLogging": "STACKDRIVER",
    "runtimeVersion": "V8",
    "oauthScopes": [
      "https://www.googleapis.com/auth/script.container.ui",
      "https://www.googleapis.com/auth/script.external_request"
    ]
  }, null, 2);
}
