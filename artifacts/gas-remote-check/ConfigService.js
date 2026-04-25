function getConfigValue(clientContext, key) {
  var sheet = getConfigSheet(clientContext);
  var headers = getHeaderMap(sheet);
  var col = headers[key];
  if (!col) return '';
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return '';
  return sheet.getRange(2, col).getValue();
}

function setConfigValue(clientContext, key, value) {
  var sheet = getConfigSheet(clientContext);
  var headers = getHeaderMap(sheet);
  var col = headers[key];
  if (!col) throw new Error('Config key not found: ' + key);
  sheet.getRange(2, col).setValue(value);
}

function renderTemplate(clientContext, templateCode, mergeData) {
  var sheet = getTemplatesSheet(clientContext);
  var headers = getHeaderMap(sheet);
  var row = findRowByKey(sheet, 'Template Code', templateCode);
  if (row === -1) throw new Error('Template not found: ' + templateCode);

  var enabled = sheet.getRange(row, headers['Enabled']).getValue();
  if (enabled === false || String(enabled).toLowerCase() === 'false') {
    throw new Error('Template is disabled: ' + templateCode);
  }

  var subject = sheet.getRange(row, headers['Subject']).getValue() || '';
  var preheader = sheet.getRange(row, headers['Preheader']).getValue() || '';
  var htmlBody = sheet.getRange(row, headers['HTML Body']).getValue() || '';

  // Add company_name from Brand Settings automatically
  var brandSettings = getBrandSettings(clientContext);
  mergeData = mergeData || {};
  mergeData['company_name'] = mergeData['company_name'] || brandSettings['Company Name'] || '';

  // Apply all merge variables
  [subject, preheader, htmlBody].forEach(function(_, idx) {});
  Object.keys(mergeData).forEach(function(key) {
    var regex = new RegExp('{{' + key + '}}', 'g');
    subject = subject.replace(regex, mergeData[key] || '');
    preheader = preheader.replace(regex, mergeData[key] || '');
    htmlBody = htmlBody.replace(regex, mergeData[key] || '');
  });

  return { subject: subject, preheader: preheader, htmlBody: htmlBody };
}

function getBrandSettings(clientContext) {
  var sheet = getBrandSettingsSheet(clientContext);
  var headers = getHeaderMap(sheet);
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return {};
  var result = {};
  Object.keys(headers).forEach(function(key) {
    result[key] = sheet.getRange(2, headers[key]).getValue();
  });
  return result;
}
