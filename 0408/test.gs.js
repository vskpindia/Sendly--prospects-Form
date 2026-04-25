function testForceRefreshDashboard() {
  var clientId = PropertiesService.getScriptProperties().getProperty('CLIENT_ID');
  var ctx = getClientContext(clientId);
  refreshDashboardForClient(ctx);
  return {ok: true};
}

function injectTestSandboxData() {
  var clientId = PropertiesService.getScriptProperties().getProperty('CLIENT_ID');
  if (!clientId) return { error: "No active client ID set in script properties." };
  var ctx = getClientContext(clientId);
  
  var refSheet = getReferrersSheet(ctx);
  var refRow = [
    'TST-99', 'Test', 'User', 'test@test.com', '1234567890', 'Realtor Partners',
    '', 'TOK-123', 'SEC-99', 'http://ref.link',
    'http://qr.link', true, true, true,
    'Active', '', '', ''
  ];
  refSheet.appendRow(refRow);
  
  var proSheet = getProspectsSheet(ctx);
  var proRow = [
    'SUB-TST-1', new Date(), 'TOK-123', 'SEC-99',
    'TST-99', 'Test', 'User', 'Lead1', 'Prospect',
    'lead1@test.com', '0987654321', '123 Fake St',
    '', 'Won', false, false, false, false,
    'None', false, false, 'Clean', '', 'Primary',
    1, '', '', '', '', '', '', '', ''
  ];
  var proRow2 = [
    'SUB-TST-2', new Date(), 'TOK-123', 'SEC-99',
    'TST-99', 'Test', 'User', 'Lead2', 'Prospect',
    'lead2@test.com', '0987654321', '456 Fake St',
    '', 'Lost', false, false, false, false,
    'None', false, false, 'Clean', '', 'Primary',
    1, '', '', '', '', '', '', '', ''
  ];
  while (proRow.length < 33) proRow.push('');
  while (proRow2.length < 33) proRow2.push('');
  
  proSheet.appendRow(proRow);
  proSheet.appendRow(proRow2);
  
  return {ok: true};
}

function verifyTestSandboxData() {
  var clientId = PropertiesService.getScriptProperties().getProperty('CLIENT_ID');
  var ctx = getClientContext(clientId);
  var refSheet = getReferrersSheet(ctx);
  var refHeaders = getHeaderMap(refSheet);
  var row = findRowByKey(refSheet, 'Customer ID', 'TST-99');
  if (row === -1) return { error: "TST-99 not found" };
  
  var data = refSheet.getRange(row, 1, 1, refSheet.getLastColumn()).getValues()[0];
  
  return {
    refCount: data[refHeaders['Referral Count'] - 1],
    convCount: data[refHeaders['Conversion Count'] - 1],
    convRate: data[refHeaders['Conversion Rate'] - 1]
  };
}
