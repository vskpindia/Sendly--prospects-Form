function getReferrerById(clientContext, customerId) {
  var sheet = getReferrersSheet(clientContext);
  var headers = getHeaderMap(sheet);
  var row = findRowByKey(sheet, 'Customer ID', customerId);
  if (row === -1) return null;
  var data = sheet.getRange(row, 1, 1, sheet.getLastColumn()).getValues()[0];
  return mapRowToObjectByColumnOrder(headers, data);
}

function getReferrerByToken(clientContext, token) {
  var sheet = getReferrersSheet(clientContext);
  var headers = getHeaderMap(sheet);
  var row = findRowByKey(sheet, 'Friendly Referral Token', token);
  if (row === -1) return null;
  var data = sheet.getRange(row, 1, 1, sheet.getLastColumn()).getValues()[0];
  return mapRowToObjectByColumnOrder(headers, data);
}

function advanceReferrerLifecycleStatus(clientContext, customerId, targetStatus) {
  var sheet = getReferrersSheet(clientContext);
  var headers = getHeaderMap(sheet);
  var row = findRowByKey(sheet, 'Customer ID', customerId);
  if (row === -1) return false;

  var statusCol = headers['Status'];
  if (!statusCol) return false;

  var lifecycleStatuses = getReferralLifecycleStatuses();
  var currentStatus = String(sheet.getRange(row, statusCol).getValue() || '');
  var currentIndex = lifecycleStatuses.indexOf(currentStatus);
  var targetIndex = lifecycleStatuses.indexOf(String(targetStatus || ''));

  if (targetIndex === -1) return false;
  if (currentIndex !== -1 && currentIndex >= targetIndex) return false;

  sheet.getRange(row, statusCol).setValue(targetStatus);
  return true;
}
