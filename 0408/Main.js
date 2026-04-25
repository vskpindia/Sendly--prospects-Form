function onOpen() {
  var ui = SpreadsheetApp.getUi();
  var clientOps = ui.createMenu('Client Operations')
    .addItem('Generate Referral Links', 'generateReferralLinks')
    .addItem('Generate QR Codes', 'generateQRCodes')
    .addItem('Send Welcome Emails', 'sendWelcomeEmails')
    .addItem('Run All', 'runAll')
    .addSeparator()
    .addItem('Refresh Dashboard', 'refreshDashboard');

  ui.createMenu('Sendly Engine')
    .addItem('Onboard New Client', 'showOnboardDialog')
    .addItem('Install Triggers', 'installTriggersForCurrentClient')
    .addItem('Redeploy Client Shim', 'redeployClientShim')
    .addSeparator()
    .addSubMenu(clientOps)
    .addSeparator()
    .addItem('Verify Setup', 'verifyCurrentClientSetup')
    .addItem('Show Live Dashboard', 'showSidebar')
    .addToUi();
}

var MENU_DISPATCH = {
  generateReferralLinks: generateReferralLinksForClient,
  generateQRCodes: generateQRCodesForClient,
  sendWelcomeEmails: sendWelcomeEmailsForClient,
  refreshDashboard: refreshDashboardForClient,
  runAll: runAllForClient_
};

function generateReferralLinks() { dispatchMenuAction('generateReferralLinks'); }
function generateQRCodes() { dispatchMenuAction('generateQRCodes'); }
function sendWelcomeEmails() { dispatchMenuAction('sendWelcomeEmails'); }
function refreshDashboard() { dispatchMenuAction('refreshDashboard'); }
function runAll() { dispatchMenuAction('runAll'); }

function showUiAlertIfAvailable_(message) {
  try {
    return SpreadsheetApp.getUi().alert(message);
  } catch (error) {
    try {
      console.log('UI alert skipped: ' + message);
    } catch (loggingError) {
      // Logging failures must never mask the original workflow.
    }
    return null;
  }
}

function dispatchMenuAction(action) {
  var clientId = PropertiesService.getScriptProperties().getProperty('CLIENT_ID');
  if (!clientId) {
    showUiAlertIfAvailable_('No active client. Run "Onboard New Client" first.');
    return;
  }
  // ADD THIS — validate current user is an allowed admin
  var currentEmail = '';
  try {
    currentEmail = Session.getActiveUser().getEmail() || Session.getEffectiveUser().getEmail();
    if (!currentEmail) {
      showUiAlertIfAvailable_('Cannot verify your identity. Please re-authorize the script.');
      return;
    }
    validateAdminEmail(clientId, currentEmail);
  } catch (e) {
    try {
      logRegistryAudit('ACCESS_DENIED', currentEmail, clientId, '', action, 'Unauthorized menu action attempt');
    } catch (auditError) {
      // Audit failures must never mask the access denied response.
    }
    showUiAlertIfAvailable_('Access denied: your email is not authorised for client ' + clientId + '. Detected: ' + currentEmail);
    return;
  }

  var lifecycleRecord = getClientRegistryRecord(clientId);
  var lifecycleStatus = String(lifecycleRecord && lifecycleRecord.lifecycleStatus || '');
  try {
    validateClientLifecycleState(clientId, ['Active']);
  } catch (error) {
    try {
      logRegistryAudit(
        'MENU_BLOCKED',
        currentEmail,
        clientId,
        lifecycleStatus,
        action,
        'Lifecycle state blocked menu action'
      );
    } catch (auditError) {
      // Audit failures must never mask the lifecycle guard.
    }
    showUiAlertIfAvailable_(
      'Menu action blocked for client ' + clientId + ': lifecycle status is ' + lifecycleStatus + '.'
    );
    return;
  }

  try {
    logRegistryAudit('MENU_ACTION', currentEmail, clientId, '', action, 'Admin invoked menu action');
  } catch (auditError) {
    // Audit failures must never block a legitimate menu action.
  }

  var clientContext = getClientContext(clientId);
  var func = MENU_DISPATCH[action];
  if (func && typeof func === 'function') {
    func(clientContext);
  } else {
    showUiAlertIfAvailable_('Function not ready: ' + action);
  }
}

function showOnboardDialog() {
  var ui = SpreadsheetApp.getUi();
  var result = ui.prompt('Onboard Client', 'Client ID:', ui.ButtonSet.OK_CANCEL);
  if (result.getSelectedButton() == ui.Button.OK) {
    var clientId = result.getResponseText();
    var nameResult = ui.prompt('Client Name:', ui.ButtonSet.OK_CANCEL);
    if (nameResult.getSelectedButton() == ui.Button.OK) {
      onboardClient(clientId, nameResult.getResponseText());
    }
  }
}

function verifyCurrentClientSetup() {
  var clientId = PropertiesService.getScriptProperties().getProperty('CLIENT_ID');
  if (!clientId) return SpreadsheetApp.getUi().alert('No client context');
  verifySetupForClient_(clientId);
}

function redeployClientShim() {
  var clientId = PropertiesService.getScriptProperties().getProperty('CLIENT_ID');
  if (!clientId) {
    SpreadsheetApp.getUi().alert('No active client. Run "Onboard New Client" first.');
    return;
  }
  var clientContext;
  try {
    clientContext = getClientContext(clientId);
  } catch (e) {
    SpreadsheetApp.getUi().alert('Could not load client context for: ' + clientId);
    return;
  }
  if (!clientContext.masterDataId) {
    SpreadsheetApp.getUi().alert('Client has no Master Data workbook ID. Cannot redeploy shim.');
    return;
  }
  try {
    deployClientShim_(clientContext.masterDataId, clientId);
    SpreadsheetApp.getUi().alert(
      '✅ Shim redeployed for ' + clientId + '.\n\n' +
      'Note: a new bound script was created. If a duplicate "Sendly" menu appears, ' +
      'go to Extensions → Apps Script on the client\'s sheet and delete the old project.'
    );
  } catch (e) {
    SpreadsheetApp.getUi().alert('❌ Shim redeployment failed: ' + String(e && e.message || e));
  }
}

function showSidebar() {
  var html = HtmlService.createHtmlOutputFromFile('Sidebar')
    .setTitle('Sendly Engine')
    .setWidth(280);
  SpreadsheetApp.getUi().showSidebar(html);
}

function getSidebarData(clientIdParam) {
  var clientId = clientIdParam || PropertiesService.getScriptProperties().getProperty('CLIENT_ID');
  if (!clientId) return { job: null, kpis: null };

  var clientContext;
  try {
    clientContext = getClientContext(clientId);
  } catch (e) {
    return { job: null, kpis: null };
  }

  var job = null;
  try {
    job = getCurrentJobStatus(clientContext);
  } catch (e) {
    // Non-fatal — sidebar still shows kpis even if job status unavailable.
  }

  var totalReferrers = 0;
  var activeLinks = 0;
  var emailsSent = 0;
  var totalProspects = 0;

  try {
    var referrersSheet = getReferrersSheet(clientContext);
    var refData = referrersSheet.getDataRange().getValues();
    if (refData.length > 1) {
      var refHeaders = getHeaderMap(referrersSheet);
      var linkGenCol = (refHeaders['Link Generated'] || 0) - 1;
      var emailSentCol = (refHeaders['Welcome Email Sent'] || 0) - 1;
      var dataRows = refData.slice(1);
      totalReferrers = dataRows.length;
      if (linkGenCol >= 0) {
        activeLinks = dataRows.filter(function(r) { return r[linkGenCol] === true; }).length;
      }
      if (emailSentCol >= 0) {
        emailsSent = dataRows.filter(function(r) { return r[emailSentCol] === true; }).length;
      }
    }
  } catch (e) {
    // Non-fatal — return zeros for referrer kpis.
  }

  try {
    var prospectsSheet = getProspectsSheet(clientContext);
    var proData = prospectsSheet.getDataRange().getValues();
    totalProspects = Math.max(proData.length - 1, 0);
  } catch (e) {
    // Non-fatal — return zero for prospect count.
  }

  var triggers = [];
  try {
    triggers = getInstalledTriggerInfo();
  } catch (e) {
    // Non-fatal — sidebar still shows job/kpis even if trigger info unavailable.
  }

  return {
    job: job,
    kpis: {
      totalReferrers: totalReferrers,
      activeLinks: activeLinks,
      totalProspects: totalProspects,
      emailsSent: emailsSent
    },
    triggers: triggers
  };
}

