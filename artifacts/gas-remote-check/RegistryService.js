function getMasterRegistrySpreadsheet() {
  var registryId = getScriptProperty('MASTER_REGISTRY_ID');
  if (!registryId) throw new Error('MASTER_REGISTRY_ID is not configured');
  return SpreadsheetApp.openById(registryId);
}

function getClientRegistrySheet() {
  var sheet = getMasterRegistrySpreadsheet().getSheetByName(getSheetNames().CLIENT_REGISTRY);
  if (!sheet) throw new Error('Client Registry sheet not found');
  return sheet;
}

function getRegistryAuditSheet() {
  var sheet = getMasterRegistrySpreadsheet().getSheetByName(getSheetNames().REGISTRY_AUDIT);
  if (!sheet) throw new Error('Registry Audit sheet not found');
  return sheet;
}

function getTokenIndexHeaders_() {
  return ['Friendly Referral Token', 'Client ID', 'Master Data ID'];
}

function getTokenIndexSheet() {
  var spreadsheet = getMasterRegistrySpreadsheet();
  var sheet = spreadsheet.getSheetByName(getSheetNames().TOKEN_INDEX);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(getSheetNames().TOKEN_INDEX);
  }
  if (sheet.getLastRow() === 0 || sheet.getLastColumn() === 0) {
    sheet.getRange(1, 1, 1, 3).setValues([getTokenIndexHeaders_()]);
  }
  return sheet;
}

function getTokenLookupCache_() {
  return CacheService.getScriptCache();
}

function getTokenCacheKey_(token) {
  return 'sendly:token-index:' + String(token || '').trim().toUpperCase();
}

function getNegativeTokenCacheKey_(token) {
  return getTokenCacheKey_(token) + ':negative';
}

function isReferralTokenFormat_(token) {
  return /^[A-Z0-9]{8,16}$/.test(String(token || '').trim().toUpperCase());
}

function findTokenIndexEntry_(token) {
  var normalizedToken = String(token || '').trim().toUpperCase();
  if (!normalizedToken) return null;
  var sheet = getTokenIndexSheet();
  var row = findRowByKey(sheet, 'Friendly Referral Token', normalizedToken);
  if (row === -1) return null;
  var values = sheet.getRange(row, 1, 1, 3).getValues()[0];
  return {
    token: values[0],
    clientId: values[1],
    masterDataId: values[2]
  };
}

function cacheTokenIndexEntry_(entry) {
  if (!entry || !entry.token || !entry.clientId) return;
  getTokenLookupCache_().put(
    getTokenCacheKey_(entry.token),
    JSON.stringify({
      clientId: entry.clientId,
      masterDataId: entry.masterDataId || ''
    }),
    600
  );
}

function negativeCacheTokenLookup_(token) {
  getTokenLookupCache_().put(getNegativeTokenCacheKey_(token), '1', 60);
}

function indexReferralTokenForClient(token, clientContext) {
  var normalizedToken = String(token || '').trim().toUpperCase();
  if (!normalizedToken || !clientContext || !clientContext.clientId || !clientContext.masterDataId) {
    return false;
  }

  var sheet = getTokenIndexSheet();
  if (findRowByKey(sheet, 'Friendly Referral Token', normalizedToken) === -1) {
    sheet.appendRow([normalizedToken, clientContext.clientId, clientContext.masterDataId]);
  }

  cacheTokenIndexEntry_({
    token: normalizedToken,
    clientId: clientContext.clientId,
    masterDataId: clientContext.masterDataId
  });
  return true;
}

function rebuildTokenIndexCache_() {
  var sheet = getTokenIndexSheet();
  var rows = [getTokenIndexHeaders_()];

  getActiveClientContexts().forEach(function(clientContext) {
    var referrersSheet = getReferrersSheet(clientContext);
    if (!referrersSheet) return;
    var headers = getHeaderMap(referrersSheet);
    var values = referrersSheet.getDataRange().getValues();

    for (var i = 1; i < values.length; i++) {
      var token = String(values[i][headers['Friendly Referral Token'] - 1] || '').trim().toUpperCase();
      if (!token) continue;
      rows.push([token, clientContext.clientId, clientContext.masterDataId]);
      cacheTokenIndexEntry_({
        token: token,
        clientId: clientContext.clientId,
        masterDataId: clientContext.masterDataId
      });
    }
  });

  sheet.getDataRange().clearContent();
  sheet.getRange(1, 1, rows.length, 3).setValues(rows);
  return rows.length - 1;
}

function resolveClientContextByReferralToken(token) {
  var normalizedToken = String(token || '').trim().toUpperCase();
  if (!normalizedToken) return null;

  var cache = getTokenLookupCache_();
  var cached = cache.get(getTokenCacheKey_(normalizedToken));
  if (cached) {
    try {
      var parsed = JSON.parse(cached);
      if (parsed && parsed.clientId) {
        return getClientContext(parsed.clientId);
      }
    } catch (error) {
      // Fall through to sheet-backed lookup on cache corruption.
    }
  }

  if (!isReferralTokenFormat_(normalizedToken)) {
    negativeCacheTokenLookup_(normalizedToken);
    return null;
  }

  if (cache.get(getNegativeTokenCacheKey_(normalizedToken))) {
    return null;
  }

  var entry = findTokenIndexEntry_(normalizedToken);
  if (!entry) {
    rebuildTokenIndexCache_();
    entry = findTokenIndexEntry_(normalizedToken);
  }

  if (!entry || !entry.clientId) {
    negativeCacheTokenLookup_(normalizedToken);
    return null;
  }

  cacheTokenIndexEntry_(entry);
  return getClientContext(entry.clientId);
}

function getClientRegistryRecord(clientId) {
  var records = getAllClientRegistryRecords();
  return records.find(function(r) { return r.clientId === clientId; }) || null;
}

function findClientByFolderId(folderId) {
  var records = getAllClientRegistryRecords();
  return records.find(function(r) { return r.primaryFolderId === folderId; }) || null;
}

function getAllClientRegistryRecords() {
  var sheet = getClientRegistrySheet();
  var values = sheet.getDataRange().getValues();
  var cols = getColumnMaps().CLIENT_REGISTRY;
  return values.slice(1).filter(function(row) { return row[cols.CLIENT_ID - 1]; }).map(function(row) {
    return {
      clientId: row[cols.CLIENT_ID - 1],
      clientName: row[cols.CLIENT_NAME - 1],
      primaryAdminEmail: row[cols.PRIMARY_ADMIN_EMAIL - 1],
      backupAdminEmails: parseSemicolonList_(row[cols.BACKUP_ADMIN_EMAILS - 1]),
      primaryFolderId: row[cols.PRIMARY_FOLDER_ID - 1],
      environment: row[cols.ENVIRONMENT - 1],
      lifecycleStatus: row[cols.LIFECYCLE_STATUS - 1],
      featureFlags: parseSemicolonList_(row[cols.FEATURE_FLAGS - 1]),
      approvedLibraryVersion: row[cols.APPROVED_LIBRARY_VERSION - 1],
      intakeDomain: row[cols.INTAKE_DOMAIN - 1],
      masterDataId: row[cols.MASTER_DATA_ID - 1],
      configsId: row[cols.CONFIGS_ID - 1],
      emailSettingsId: row[cols.EMAIL_SETTINGS_ID - 1],
      logsId: row[cols.LOGS_ID - 1],
      setupDate: row[cols.SETUP_DATE - 1],
      lastActivity: row[cols.LAST_ACTIVITY - 1],
      notes: row[cols.NOTES - 1]
    };
  });
}

function registerClient(record) {
  var sheet = getClientRegistrySheet();
  var lifecycleStatus = record.lifecycleStatus || 'Draft';
  sheet.appendRow([
    record.clientId || '',
    record.clientName || '',
    record.primaryAdminEmail || '',
    stringifySemicolonList_(record.backupAdminEmails),
    record.primaryFolderId || '',
    record.environment || 'DEV',
    lifecycleStatus,
    stringifySemicolonList_(record.featureFlags),
    record.approvedLibraryVersion || '',
    record.intakeDomain || '',
    record.masterDataId || '',
    record.configsId || '',
    record.emailSettingsId || '',
    record.logsId || '',
    record.setupDate || '',
    record.lastActivity || '',
    record.notes || ''
  ]);
  try {
    logRegistryAudit(
      'CLIENT_REGISTERED',
      record.primaryAdminEmail || getActiveUserEmail_(),
      record.clientId || '',
      '',
      lifecycleStatus,
      'New client registered: ' + (record.clientName || record.clientId || '')
    );
  } catch (auditError) {
    // Audit failures must never break client registration.
  }
}

function updateClientRegistryRecord(clientId, updates) {
  var sheet = getClientRegistrySheet();
  var values = sheet.getDataRange().getValues();
  var cols = getColumnMaps().CLIENT_REGISTRY;
  for (var i = 1; i < values.length; i++) {
    if (values[i][cols.CLIENT_ID - 1] === clientId) {
      var previousLifecycleStatus = values[i][cols.LIFECYCLE_STATUS - 1];
      applyRegistryUpdatesToRow_(sheet, i + 1, cols, updates);
      if (
        updates &&
        updates.lifecycleStatus !== undefined &&
        String(updates.lifecycleStatus) !== String(previousLifecycleStatus)
      ) {
        try {
          logRegistryAudit(
            'LIFECYCLE_CHANGE',
            getActiveUserEmail_(),
            clientId,
            String(previousLifecycleStatus || ''),
            String(updates.lifecycleStatus || ''),
            'Lifecycle status updated'
          );
        } catch (auditError) {
          // Audit failures must never break a registry update.
        }
      }
      return true;
    }
  }
  return false;
}

function getActiveUserEmail_() {
  try {
    return (Session.getActiveUser().getEmail() || Session.getEffectiveUser().getEmail() || '');
  } catch (error) {
    return '';
  }
}

function validateClientLifecycleState(clientId, allowedStates) {
  var record = getClientRegistryRecord(clientId);
  if (!record) throw new Error('Client not found in registry: ' + clientId);
  if (allowedStates.indexOf(record.lifecycleStatus) === -1) {
    throw new Error('Lifecycle state not allowed: ' + record.lifecycleStatus);
  }
  return true;
}

function validateAdminEmail(clientId, email) {
  var record = getClientRegistryRecord(clientId);
  if (!record) throw new Error('Client not found in registry: ' + clientId);
  var allowlist = [record.primaryAdminEmail].concat(record.backupAdminEmails || []).filter(Boolean);
  var normalized = String(email || '').trim().toLowerCase();
  if (allowlist.map(function(e) { return String(e).trim().toLowerCase(); }).indexOf(normalized) === -1) {
    throw new Error('Admin email is not allowlisted: ' + email);
  }
  return true;
}

function validateApprovedVersion(clientId, version) {
  var record = getClientRegistryRecord(clientId);
  if (!record) throw new Error('Client not found in registry: ' + clientId);
  if (String(record.approvedLibraryVersion || '') !== String(version || '')) {
    throw new Error('Library version mismatch. Expected ' + record.approvedLibraryVersion + ', got ' + version);
  }
  return true;
}

function getAllowedFeatureFlags(clientId) {
  var record = getClientRegistryRecord(clientId);
  if (!record) throw new Error('Client not found in registry: ' + clientId);
  return record.featureFlags || [];
}

function logRegistryAudit(eventType, adminEmail, clientId, oldValue, newValue, notes) {
  getRegistryAuditSheet().appendRow([
    new Date(),
    clientId || '',
    eventType || '',
    adminEmail || '',
    oldValue || '',
    newValue || '',
    notes || ''
  ]);
}

function parseSemicolonList_(value) {
  return String(value || '').split(';').map(function(v) { return v.trim(); }).filter(Boolean);
}

function stringifySemicolonList_(list) {
  return (list || []).filter(Boolean).join('; ');
}

function applyRegistryUpdatesToRow_(sheet, rowIndex, cols, updates) {
  if (updates.clientName !== undefined) sheet.getRange(rowIndex, cols.CLIENT_NAME).setValue(updates.clientName);
  if (updates.primaryAdminEmail !== undefined) sheet.getRange(rowIndex, cols.PRIMARY_ADMIN_EMAIL).setValue(updates.primaryAdminEmail);
  if (updates.backupAdminEmails !== undefined) sheet.getRange(rowIndex, cols.BACKUP_ADMIN_EMAILS).setValue(stringifySemicolonList_(updates.backupAdminEmails));
  if (updates.primaryFolderId !== undefined) sheet.getRange(rowIndex, cols.PRIMARY_FOLDER_ID).setValue(updates.primaryFolderId);
  if (updates.environment !== undefined) sheet.getRange(rowIndex, cols.ENVIRONMENT).setValue(updates.environment);
  if (updates.lifecycleStatus !== undefined) sheet.getRange(rowIndex, cols.LIFECYCLE_STATUS).setValue(updates.lifecycleStatus);
  if (updates.featureFlags !== undefined) sheet.getRange(rowIndex, cols.FEATURE_FLAGS).setValue(stringifySemicolonList_(updates.featureFlags));
  if (updates.approvedLibraryVersion !== undefined) sheet.getRange(rowIndex, cols.APPROVED_LIBRARY_VERSION).setValue(updates.approvedLibraryVersion);
  if (updates.intakeDomain !== undefined) sheet.getRange(rowIndex, cols.INTAKE_DOMAIN).setValue(updates.intakeDomain);
  if (updates.masterDataId !== undefined) sheet.getRange(rowIndex, cols.MASTER_DATA_ID).setValue(updates.masterDataId);
  if (updates.configsId !== undefined) sheet.getRange(rowIndex, cols.CONFIGS_ID).setValue(updates.configsId);
  if (updates.emailSettingsId !== undefined) sheet.getRange(rowIndex, cols.EMAIL_SETTINGS_ID).setValue(updates.emailSettingsId);
  if (updates.logsId !== undefined) sheet.getRange(rowIndex, cols.LOGS_ID).setValue(updates.logsId);
  if (updates.setupDate !== undefined) sheet.getRange(rowIndex, cols.SETUP_DATE).setValue(updates.setupDate);
  if (updates.lastActivity !== undefined) sheet.getRange(rowIndex, cols.LAST_ACTIVITY).setValue(updates.lastActivity);
  if (updates.notes !== undefined) sheet.getRange(rowIndex, cols.NOTES).setValue(updates.notes);
}

function getActiveClientsFromRegistry() {
  return getAllClientRegistryRecords().filter(function(record) {
    return record.lifecycleStatus === 'Active';
  });
}
