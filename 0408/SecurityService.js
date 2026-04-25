function validateExecutionContext(options) {
  options = options || {};
  var clientId = options.clientId;
  var folderId = options.folderId;
  var email = options.adminEmail || Session.getActiveUser().getEmail();
  var version = options.version || getRequiredProperty(getScriptPropertyKeys().APPROVED_LIBRARY_VERSION);
  var allowedStates = options.allowedStates || ['Active'];
  validateFolderMatch(clientId, folderId);
  validateClientLifecycleState(clientId, allowedStates);
  validateAdminEmail(clientId, email);
  validateApprovedVersion(clientId, version);
  return true;
}

function validateFolderMatch(clientId, folderId) {
  var record = getClientRegistryRecord(clientId);
  if (!record) throw new Error('Client not found in registry: ' + clientId);
  if (String(record.primaryFolderId) !== String(folderId)) throw new Error('Folder ID mismatch for client: ' + clientId);
  return true;
}

function validateFeatureFlag(clientId, flag) {
  var enabled = getAllowedFeatureFlags(clientId);
  if (enabled.indexOf(flag) === -1) throw new Error('Feature flag is not enabled: ' + flag);
  return true;
}

function sanitizeInput(value) {
  var text = String(value == null ? '' : value).trim();
  if (/^[=+\-@]/.test(text)) return "'" + text;
  return text;
}

function sanitizeSubmission(payload) {
  var result = {};
  Object.keys(payload || {}).forEach(function(key) {
    result[key] = typeof payload[key] === 'string' ? sanitizeInput(payload[key]) : payload[key];
  });
  return result;
}

function checkDuplicateProspectForClient(clientContext, payload) {
  var sheet = getProspectsSheet(clientContext);
  var result = 'Clean';
  if (payload['Prospect Email'] && findRowByKey(sheet, 'Prospect Email', payload['Prospect Email']) !== -1) result = 'Hard Duplicate';
  if (payload['Prospect Phone'] && findRowByKey(sheet, 'Prospect Phone', payload['Prospect Phone']) !== -1) result = 'Hard Duplicate';
  if (payload['Property Address'] && result === 'Clean' && findRowByKey(sheet, 'Property Address', payload['Property Address']) !== -1) result = 'Soft Flag';
  return result;
}

function checkThrottleWindowForClient(clientContext, email) {
  var sheet = getProspectsSheet(clientContext);
  var headers = getHeaderMap(sheet);
  var tsCol = headers['Timestamp'];
  var emailCol = headers['Prospect Email'];
  if (!tsCol || !emailCol) return true;
  var windowMs = Number(getConfigValue(clientContext, 'Throttle Hours') || 24) * 3600000;
  var now = new Date().getTime();
  var values = sheet.getDataRange().getValues();
  for (var i = 1; i < values.length; i++) {
    if (String(values[i][emailCol - 1]) === String(email) && (now - new Date(values[i][tsCol - 1]).getTime()) < windowMs) return false;
  }
  return true;
}

function rejectInvalidTokenAttempt(clientContext, token) {
  logSecurityEvent(clientContext, {
    timestamp: new Date(),
    scriptName: 'Security',
    reason: 'Invalid referral token attempt',
    payload: sanitizeInput(token)
  });
  throw new Error('Invalid referral token');
}


function getJobStatusSheet(clientContext) {
  return getWorkbookByRole(clientContext, getWorkbookRoles().LOGS)
    .getSheetByName(getSheetNames().JOB_STATUS);
}