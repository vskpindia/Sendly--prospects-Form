function getWorkbookByRole(clientContext, workbookRole) {
  requireClientContext(clientContext);
  var roles = getWorkbookRoles();
  var workbookId = '';
  if (workbookRole === roles.MASTER_DATA) workbookId = clientContext.masterDataId;
  if (workbookRole === roles.CONFIGS) workbookId = clientContext.configsId;
  if (workbookRole === roles.EMAIL_SETTINGS) workbookId = clientContext.emailSettingsId;
  if (workbookRole === roles.LOGS) workbookId = clientContext.logsId;
  if (!workbookId) throw new Error('Missing workbook ID for role ' + workbookRole + ' and client ' + clientContext.clientId);
  return SpreadsheetApp.openById(workbookId);
}

function getReferrersSheet(clientContext) {
  return getWorkbookByRole(clientContext, getWorkbookRoles().MASTER_DATA).getSheetByName(getSheetNames().REFERRERS);
}

function getProspectsSheet(clientContext) {
  return getWorkbookByRole(clientContext, getWorkbookRoles().MASTER_DATA).getSheetByName(getSheetNames().PROSPECTS);
}

function getConfigSheet(clientContext) {
  return getWorkbookByRole(clientContext, getWorkbookRoles().CONFIGS).getSheetByName(getSheetNames().CONFIG);
}

function getTemplatesSheet(clientContext) {
  return getWorkbookByRole(clientContext, getWorkbookRoles().EMAIL_SETTINGS).getSheetByName(getSheetNames().TEMPLATES);
}

function getSystemLogSheet(clientContext) {
  return getWorkbookByRole(clientContext, getWorkbookRoles().LOGS).getSheetByName(getSheetNames().SYSTEM_LOG);
}

function getErrorsSheet(clientContext) {
  return getWorkbookByRole(clientContext, getWorkbookRoles().LOGS).getSheetByName(getSheetNames().ERRORS);
}

function getTriggerAuditSheet(clientContext) {
  return getWorkbookByRole(clientContext, getWorkbookRoles().LOGS).getSheetByName(getSheetNames().TRIGGER_AUDIT);
}

function getHeaderMap(sheet) {
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var map = {};
  headers.forEach(function(h, idx) { if (h) map[String(h).trim()] = idx + 1; });
  return map;
}

function findRowByKey(sheet, headerName, value) {
  var headers = getHeaderMap(sheet);
  var col = headers[headerName];
  if (!col) return -1;
  var values = sheet.getDataRange().getValues();
  for (var i = 1; i < values.length; i++) {
    if (String(values[i][col - 1]) === String(value)) return i + 1;
  }
  return -1;
}

function findAllRowsByKey(sheet, headerName, value) {
  var headers = getHeaderMap(sheet);
  var col = headers[headerName];
  if (!col) return [];
  var values = sheet.getDataRange().getValues();
  var matches = [];
  for (var i = 1; i < values.length; i++) {
    if (String(values[i][col - 1]) === String(value)) matches.push(i + 1);
  }
  return matches;
}

function mapRowToObject_(headers, row) {
  var obj = {};
  headers.forEach(function(h, i) { obj[h] = row[i]; });
  return obj;
}

function mapRowToObjectByColumnOrder(headers, row) {
  var obj = {};
  for (var col = 1; col <= Object.keys(headers).length; col++) {
    var headerName = Object.keys(headers).find(name => headers[name] === col);
    if (headerName) obj[headerName] = row[col - 1];
  }
  return obj;
}

function getBrandSettingsSheet(clientContext) {
  return getWorkbookByRole(clientContext, getWorkbookRoles().EMAIL_SETTINGS)
    .getSheetByName(getSheetNames().BRAND_SETTINGS);
}

function getMergeVariablesSheet(clientContext) {
  return getWorkbookByRole(clientContext, getWorkbookRoles().EMAIL_SETTINGS)
    .getSheetByName(getSheetNames().MERGE_VARIABLES);
}

function getLookupListsSheet(clientContext) {
  return getWorkbookByRole(clientContext, getWorkbookRoles().CONFIGS)
    .getSheetByName(getSheetNames().LOOKUP_LISTS);
}
function getJobStatusSheet(clientContext) {
  return getWorkbookByRole(clientContext, getWorkbookRoles().LOGS)
    .getSheetByName(getSheetNames().JOB_STATUS);
}
