// ─── Per-client trigger property helpers ────────────────────────────────────

var TRIGGER_CLIENT_ID_PREFIX_ = 'TRIGGER_CLIENT_ID_';

function setTriggerClientId_(clientId) {
  PropertiesService.getScriptProperties()
    .setProperty(TRIGGER_CLIENT_ID_PREFIX_ + clientId, clientId);
}

function deleteLegacyTriggerClientId_() {
  try {
    PropertiesService.getScriptProperties().deleteProperty('TRIGGER_CLIENT_ID');
  } catch (e) {
    // Non-fatal — best-effort cleanup of the old single-client key.
  }
}

function getRegisteredTriggerClientIds_() {
  var props = PropertiesService.getScriptProperties().getProperties();
  var ids = [];
  Object.keys(props).forEach(function(key) {
    if (key.indexOf(TRIGGER_CLIENT_ID_PREFIX_) === 0) {
      var id = props[key];
      if (id) ids.push(id);
    }
  });
  return ids;
}

// ─── Multi-client worker runner ──────────────────────────────────────────────

function runForAllActiveClients_(workerFn, funcName) {
  var records = [];
  try {
    records = getActiveClientsFromRegistry();
  } catch (e) {
    try {
      logSystemEvent({ clientId: 'GLOBAL', clientName: 'Global' }, {
        scriptName: funcName || 'triggerDispatch',
        status: 'Error',
        notes: 'Failed to load active clients from registry: ' + String(e && e.message || e)
      });
    } catch (innerE) {}
    return;
  }

  records.forEach(function(record) {
    try {
      var ctx = getClientContext(record.clientId);
      workerFn(ctx);
    } catch (e) {
      try {
        logError(
          { clientId: record.clientId, clientName: record.clientName || record.clientId, logsId: record.logsId },
          {
            scriptName: funcName || 'triggerDispatch',
            reason: 'Trigger dispatch failed for client ' + record.clientId + ': ' + String(e && e.message || e)
          }
        );
      } catch (innerE) {}
    }
  });
}

// ─── Trigger installation ────────────────────────────────────────────────────

function installApprovedTriggers(clientContext) {
  deleteManagedTriggers();

  // Write per-client property key (replaces the old single global TRIGGER_CLIENT_ID)
  setTriggerClientId_(clientContext.clientId);
  deleteLegacyTriggerClientId_();

  // Resume pending referral link generation daily at 6am
  ScriptApp.newTrigger('resumeReferralLinksTrigger')
    .timeBased().everyDays(1).atHour(6).create();

  // Resume pending QR code generation daily at 7am
  ScriptApp.newTrigger('resumeQRCodesTrigger')
    .timeBased().everyDays(1).atHour(7).create();

  // Resume pending welcome emails daily at 8am
  ScriptApp.newTrigger('resumeWelcomeEmailsTrigger')
    .timeBased().everyDays(1).atHour(8).create();

  // Weekly log backup
  ScriptApp.newTrigger('backupSystemLogTrigger')
    .timeBased().everyWeeks(1).create();

  // Daily follow-ups at 9am
  ScriptApp.newTrigger('runScheduledFollowUpsTrigger')
    .timeBased().everyDays(1).atHour(9).create();

  // Daily Token Index rebuild at 3am
  ScriptApp.newTrigger('rebuildTokenIndexTrigger')
    .timeBased().everyDays(1).atHour(3).create();

  logSystemEvent(clientContext, {
    scriptName: 'installApprovedTriggers',
    status: 'Success',
    notes: '6 triggers installed: resumeReferralLinks(6am), resumeQRCodes(7am), resumeWelcomeEmails(8am), followUps(9am), logBackup(weekly), rebuildTokenIndex(3am)'
  });

  try {
    logRegistryAudit(
      'TRIGGERS_INSTALLED',
      (clientContext && clientContext.adminEmail) || getActiveUserEmail_(),
      (clientContext && clientContext.clientId) || '',
      '',
      '6 triggers',
      'Approved triggers installed for client'
    );
  } catch (auditError) {
    // Audit failures must never break trigger installation.
  }
}

function deleteManagedTriggers() {
  var triggers = ScriptApp.getProjectTriggers();
  triggers.forEach(function(trigger) {
    if (trigger.getHandlerFunction().indexOf('Trigger') !== -1) {
      ScriptApp.deleteTrigger(trigger);
    }
  });
}

// ─── Trigger handlers — all iterate every active client ───────────────────

function resumeReferralLinksTrigger() {
  runForAllActiveClients_(function(ctx) {
    generateReferralLinksForClient(ctx);
  }, 'resumeReferralLinksTrigger');
}

function resumeQRCodesTrigger() {
  runForAllActiveClients_(function(ctx) {
    generateQRCodesForClient(ctx);
  }, 'resumeQRCodesTrigger');
}

function resumeWelcomeEmailsTrigger() {
  runForAllActiveClients_(function(ctx) {
    sendWelcomeEmailsForClient(ctx);
  }, 'resumeWelcomeEmailsTrigger');
}

function backupSystemLogTrigger() {
  runForAllActiveClients_(function(ctx) {
    backupSystemLog(ctx);
  }, 'backupSystemLogTrigger');
}

function runScheduledFollowUpsTrigger() {
  runForAllActiveClients_(function(ctx) {
    runScheduledFollowUps(ctx);
  }, 'runScheduledFollowUpsTrigger');
}

function rebuildTokenIndexTrigger() {
  // rebuildTokenIndexCache_ is global (not per-client) but reads from all
  // active clients' Referrers sheets, so one call is sufficient.
  var ids = getRegisteredTriggerClientIds_();
  if (!ids.length) return;
  try {
    rebuildTokenIndexCache_();
  } catch (e) {
    try {
      logSystemEvent({ clientId: 'GLOBAL', clientName: 'Global' }, {
        scriptName: 'rebuildTokenIndexTrigger',
        status: 'Error',
        notes: 'rebuildTokenIndexCache_ failed: ' + String(e && e.message || e)
      });
    } catch (innerE) {}
  }
}