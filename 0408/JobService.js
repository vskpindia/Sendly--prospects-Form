function startJob(clientContext, jobType, totalRows) {
  var sheet = getJobStatusSheet(clientContext);
  // Auto-create if missing
  if (!sheet) {
    var wb = SpreadsheetApp.openById(clientContext.logsId);
    sheet = wb.insertSheet('Job Status');
    sheet.appendRow(['Job ID', 'Job Type', 'Status', 'Total Rows', 'Processed Rows', 'Skipped Rows', 'Errors', 'Started At', 'Updated At', 'Notes']);
  }
  var jobId = 'JOB-' + Utilities.getUuid().slice(0, 8).toUpperCase();
  var now = new Date();
  sheet.appendRow([
    jobId,        // A - Job ID
    jobType,      // B - Job Type
    'Running',    // C - Status
    totalRows,    // D - Total Rows
    0,            // E - Processed Rows
    0,            // F - Skipped Rows
    0,            // G - Errors
    now,          // H - Started At
    now,          // I - Updated At
    'Job started' // J - Notes
  ]);
  PropertiesService.getScriptProperties().setProperty('CURRENT_JOB_ID', jobId);
  return jobId;
}

function updateJobProgress(clientContext, jobId, processed, skipped, errors, notes) {
  var sheet = getJobStatusSheet(clientContext);
  var row = findRowByKey(sheet, 'Job ID', jobId);
  if (row === -1) return;
  var headers = getHeaderMap(sheet);
  sheet.getRange(row, headers['Processed Rows']).setValue(processed);
  sheet.getRange(row, headers['Skipped Rows']).setValue(skipped);
  sheet.getRange(row, headers['Errors']).setValue(errors || 0);
  sheet.getRange(row, headers['Updated At']).setValue(new Date());
  sheet.getRange(row, headers['Notes']).setValue(notes || '');
}

function completeJob(clientContext, jobId, processed, skipped, errors, notes, status) {
  var sheet = getJobStatusSheet(clientContext);
  var row = findRowByKey(sheet, 'Job ID', jobId);
  if (row === -1) return;
  var headers = getHeaderMap(sheet);
  sheet.getRange(row, headers['Status']).setValue(status || 'Complete');
  sheet.getRange(row, headers['Processed Rows']).setValue(processed);
  sheet.getRange(row, headers['Skipped Rows']).setValue(skipped);
  sheet.getRange(row, headers['Errors']).setValue(errors || 0);
  sheet.getRange(row, headers['Updated At']).setValue(new Date());
  sheet.getRange(row, headers['Notes']).setValue(notes || 'Job completed successfully');
  PropertiesService.getScriptProperties().deleteProperty('CURRENT_JOB_ID');
}

function failJob(clientContext, jobId, processed, skipped, errors, reason) {
  var sheet = getJobStatusSheet(clientContext);
  var row = findRowByKey(sheet, 'Job ID', jobId);
  if (row === -1) return;
  var headers = getHeaderMap(sheet);
  sheet.getRange(row, headers['Status']).setValue('Error');
  sheet.getRange(row, headers['Processed Rows']).setValue(processed);
  sheet.getRange(row, headers['Skipped Rows']).setValue(skipped);
  sheet.getRange(row, headers['Errors']).setValue(errors || 0);
  sheet.getRange(row, headers['Updated At']).setValue(new Date());
  sheet.getRange(row, headers['Notes']).setValue(reason || 'Job failed');
  PropertiesService.getScriptProperties().deleteProperty('CURRENT_JOB_ID');
}

function getCurrentJobStatus(clientContext) {
  var sheet = getJobStatusSheet(clientContext);
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;
  var headers = getHeaderMap(sheet);
  var data = sheet.getRange(lastRow, 1, 1, sheet.getLastColumn()).getValues()[0];
  return {
    jobId:         data[headers['Job ID'] - 1],
    jobType:       data[headers['Job Type'] - 1],
    status:        data[headers['Status'] - 1],
    totalRows:     data[headers['Total Rows'] - 1],
    processedRows: data[headers['Processed Rows'] - 1],
    skippedRows:   data[headers['Skipped Rows'] - 1],
    errors:        data[headers['Errors'] - 1],
    startedAt:     data[headers['Started At'] - 1],
    updatedAt:     data[headers['Updated At'] - 1],
    notes:         data[headers['Notes'] - 1]
  };
}