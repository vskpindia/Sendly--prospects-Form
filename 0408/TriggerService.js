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

  // No active clients, or failed to fetch
  if (!records || records.length === 0) return;

  var stateKey = 'TRIGGER_STATE_' + (funcName || 'default');
  var props = PropertiesService.getScriptProperties();
  var startIndex = parseInt(props.getProperty(stateKey), 10) || 0;
  if (startIndex >= records.length) startIndex = 0;

  var startMs = new Date().getTime();
  var mockMaxStr = props.getProperty('MOCK_MAX_MS');
  var maxMs = mockMaxStr ? parseInt(mockMaxStr, 10) : 300000; // 5 minutes max per trigger execution multi-tenant

  var idx = startIndex;
  var processedClientCount = 0;

  while (processedClientCount < records.length) {
    if (new Date().getTime() - startMs > maxMs) {
      // PREEMPTIVE EXIT: Save current index so next run resumes seamlessly
      props.setProperty(stateKey, idx.toString());
      try {
        console.warn("Multi-tenant trigger elapsed " + maxMs + "ms cap. Saved resume state at index " + idx + " for " + stateKey);
      } catch (e) {}
      return;
    }

    var record = records[idx];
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

    idx++;
    if (idx >= records.length) {
      idx = 0; // Wrap around
    }
    processedClientCount++;
  }

  // Loop finished safely for all records
  props.deleteProperty(stateKey);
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

// ─── Trigger schedule metadata ─────────────────────────────────────────────

var TRIGGER_SCHEDULE_MAP_ = {
  rebuildTokenIndexTrigger:    { label: 'Rebuild Token Index', schedule: 'Daily @ 3 AM', icon: 'key'    },
  resumeReferralLinksTrigger:  { label: 'Referral Links',      schedule: 'Daily @ 6 AM', icon: 'link'   },
  resumeQRCodesTrigger:        { label: 'QR Codes',            schedule: 'Daily @ 7 AM', icon: 'qr'     },
  resumeWelcomeEmailsTrigger:  { label: 'Welcome Emails',      schedule: 'Daily @ 8 AM', icon: 'email'  },
  runScheduledFollowUpsTrigger:{ label: 'Follow-Ups',          schedule: 'Daily @ 9 AM', icon: 'bell'   },
  backupSystemLogTrigger:      { label: 'Log Backup',          schedule: 'Weekly',       icon: 'backup' }
};

/**
 * Returns an array describing each managed trigger — its label, schedule, whether
 * it is currently installed, and its handler function name.
 * Safe to call from getSidebarData(); never throws.
 */
function getInstalledTriggerInfo() {
  var installedHandlers = {};
  try {
    ScriptApp.getProjectTriggers().forEach(function(t) {
      installedHandlers[t.getHandlerFunction()] = true;
    });
  } catch (e) {
    // In test-mode ScriptApp may not be fully available — return stubs only.
  }

  return Object.keys(TRIGGER_SCHEDULE_MAP_).map(function(handlerName) {
    var meta = TRIGGER_SCHEDULE_MAP_[handlerName];
    return {
      handler:   handlerName,
      label:     meta.label,
      schedule:  meta.schedule,
      icon:      meta.icon,
      installed: !!installedHandlers[handlerName]
    };
  });
}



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