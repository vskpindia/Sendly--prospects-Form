function logSystemEvent(clientContext, event) {
  var sheet = getSystemLogSheet(clientContext);
  var logId = Utilities.getUuid().slice(0, 8);
  sheet.appendRow([
    logId,
    new Date(),
    event.scriptName || 'Unknown',
    event.status || 'Info',
    event.rowsProcessed || '',
    event.rowsSkipped || '',
    event.errors || '',
    event.completionTime || '',
    event.notes || event.reason || ''
  ]);
}

function logError(clientContext, error) {
  var sheet = getErrorsSheet(clientContext);
  sheet.appendRow([
    new Date(),
    error.scriptName || 'Unknown',
    error.rowNumber || '',
    error.customerId || '',
    error.reason || error.toString(),
    error.payload || ''   // Col F — Payload
  ]);
}

function logSecurityEvent(clientContext, event) {
  logError(clientContext, {
    scriptName: 'Security',
    rowNumber: '',
    customerId: '',
    reason: event.reason || 'Security event logged',
    payload: sanitizeInput(event.payload || '')
  });
}

function backupSystemLog(clientContext) {
  var sheet = getSystemLogSheet(clientContext);
  var data = sheet.getDataRange().getValues();
  var backupName = 'System Log Backup - ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
  var backupBlob = Utilities.newBlob(JSON.stringify(data), 'application/json', backupName + '.json');
  var logsWorkbook = getWorkbookByRole(clientContext, getWorkbookRoles().LOGS);
  DriveApp.getFolderById(clientContext.logsFolderId || clientContext.primaryFolderId).createFile(backupBlob);
  logSystemEvent(clientContext, { scriptName: 'backupSystemLog', status: 'Success', notes: backupName });
}

function runScheduledFollowUps(clientContext) {
  // Stub for Phase 2 - safe no-op
  logSystemEvent(clientContext, { scriptName: 'runScheduledFollowUps', status: 'Skipped', notes: 'Phase 2 feature' });
}

function calculateSummaryMetrics(clientContext) {
  var referrersSheet = getReferrersSheet(clientContext);
  var prospectsSheet = getProspectsSheet(clientContext);
  var headersR = getHeaderMap(referrersSheet);
  var headersP = getHeaderMap(prospectsSheet);

  var totalReferrers = referrersSheet.getLastRow() - 1;
  var activeLinks = referrersSheet.getRange(2, 1, totalReferrers, 1).getValues().filter(row => row[headersR['Referral Link'] - 1]).length;
  var totalProspects = prospectsSheet.getLastRow() - 1;

  return {
    totalReferrers: totalReferrers,
    activeLinks: activeLinks,
    totalProspects: totalProspects,
    conversionRate: totalProspects > 0 ? (activeLinks / totalProspects * 100).toFixed(1) + '%' : '0%'
  };
}


function refreshDashboardForClient(clientContext) {
  var start = new Date();
  var referrersSheet = getReferrersSheet(clientContext);
  var prospectsSheet = getProspectsSheet(clientContext);
  var refHeaders = getHeaderMap(referrersSheet);
  var proHeaders = getHeaderMap(prospectsSheet);
  var refData = referrersSheet.getDataRange().getValues();
  var proData = prospectsSheet.getDataRange().getValues();
  var totalRows = refData.length - 1;
  var budgetMs = getBatchTimeBudgetMs_();
  var processed = 0;
  var skipped = 0;
  var errors = 0;
  var partial = false;
  var partialRow = 0;

  // Start job tracking
  var jobId = startJob(clientContext, 'Refresh Dashboard', totalRows);

  var refCountCol = refHeaders['Referral Count'];
  var convCountCol = refHeaders['Conversion Count'];
  var convRateCol = refHeaders['Conversion Rate'];
  var batchUpdates = [];

  try {
    for (var i = 1; i < refData.length; i++) {

      // Time guard
      if (new Date() - start > budgetMs) {
        partial = true;
        partialRow = i + 1;
        updateJobProgress(clientContext, jobId, processed, skipped, errors, 'Partial — timed out at row ' + partialRow);
        break;
      }

      var custId = String(refData[i][refHeaders['Customer ID'] - 1] || '');
      if (!custId) { 
        skipped++; 
        batchUpdates.push(['', '', '']);
        continue; 
      }
      
      var referralSubmissionIds = new Set();
      var conversionSubmissionIds = new Set();
      for (var j = 1; j < proData.length; j++) {
        if (String(proData[j][proHeaders['Ref Customer ID'] - 1]) === custId) {
          var submissionId = String(proData[j][proHeaders['Submission ID'] - 1] || '');
          if (submissionId) {
            referralSubmissionIds.add(submissionId);
            if (String(proData[j][proHeaders['Status'] - 1]) === 'Won') {
              conversionSubmissionIds.add(submissionId);
            }
          }
        }
      }
      var referralCount = referralSubmissionIds.size;
      var conversionCount = conversionSubmissionIds.size;
      var conversionRate = referralCount > 0 ? (conversionCount / referralCount) : 0;
      batchUpdates.push([referralCount, conversionCount, conversionRate]);
      processed++;

      // Update progress every 10 rows
      if ((processed + skipped) % 10 === 0) {
        updateJobProgress(clientContext, jobId, processed, skipped, errors, 'Processing row ' + (i + 1) + ' of ' + (totalRows + 1));
      }
    }

    // Flush batch updates to the sheet if the columns exist and are contiguous
    if (batchUpdates.length > 0 && refCountCol && convCountCol && convRateCol && (convCountCol === refCountCol + 1) && (convRateCol === convCountCol + 1)) {
      referrersSheet.getRange(2, refCountCol, batchUpdates.length, 3).setValues(batchUpdates);
    } else {
      for(var k = 0; k < batchUpdates.length; k++) {
        var rowNum = k + 2;
        if (batchUpdates[k][0] !== '') {
          if (refCountCol) referrersSheet.getRange(rowNum, refCountCol).setValue(batchUpdates[k][0]);
          if (convCountCol) referrersSheet.getRange(rowNum, convCountCol).setValue(batchUpdates[k][1]);
          if (convRateCol) referrersSheet.getRange(rowNum, convRateCol).setValue(batchUpdates[k][2]);
        }
      }
    }

    // KPI metrics
    var totalReferrers = refData.length - 1;
    var activeLinks = refData.slice(1).filter(function(r) {
      return r[refHeaders['Link Generated'] - 1] === true;
    }).length;
    var now = new Date();
    var firstOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    var submissionIdsThisMonth = new Set();
    proData.slice(1).forEach(function(r) {
      var ts = r[proHeaders['Timestamp'] - 1];
      var submissionId = String(r[proHeaders['Submission ID'] - 1] || '');
      if (submissionId && ts && new Date(ts) >= firstOfMonth) {
        submissionIdsThisMonth.add(submissionId);
      }
    });
    var submissionsThisMonth = submissionIdsThisMonth.size;

    var dashboardSheet = getWorkbookByRole(clientContext, getWorkbookRoles().CONFIGS)
      .getSheetByName(getSheetNames().DASHBOARD);
    dashboardSheet.getRange('C2').setValue(totalReferrers);
    dashboardSheet.getRange('C3').setValue(activeLinks);
    dashboardSheet.getRange('C4').setValue(submissionsThisMonth);

    if (partial) {
      completeJob(clientContext, jobId, processed, skipped, errors,
        'Partial — timed out at row ' + partialRow + '. Processed: ' + processed + '. Re-run to resume.',
        'Partial');
      logSystemEvent(clientContext, {
        scriptName: 'refreshDashboardForClient',
        status: 'Partial',
        notes: 'Timeout guard triggered at row ' + partialRow + '. Dashboard partially refreshed.'
      });
    } else {
      completeJob(clientContext, jobId, processed, skipped, errors, 'Dashboard refreshed. Processed: ' + processed);
      logSystemEvent(clientContext, {
        scriptName: 'refreshDashboardForClient',
        status: 'Success',
        notes: 'Dashboard refreshed. Referrers: ' + totalReferrers + ', Active Links: ' + activeLinks
      });
    }
  } catch(e) {
    failJob(clientContext, jobId, processed, skipped, errors + 1, e.toString());
    logError(clientContext, { scriptName: 'refreshDashboardForClient', reason: e.toString() });
  }
}

function sendWelcomeEmailsForClient(clientContext) {
  return executeWithClientConcurrencyLock_(clientContext.clientId, 'sendWelcomeEmails', function() {
    var start = new Date();
    var sheet = getReferrersSheet(clientContext);
    var data = sheet.getDataRange().getValues();
    var headers = getHeaderMap(sheet);
    var sent = 0;
    var skipped = 0;
    var errors = 0;
    var quotaExhausted = false;
    var partial = false;
    var partialRow = 0;
    var totalRows = data.length - 1;
    var budgetMs = getBatchTimeBudgetMs_();

    // ── Row-level resume bookmark ─────────────────────────────────────────
    var bookmarkKey = 'RESUME_ROW_sendWelcomeEmails_' + clientContext.clientId;
    var props = PropertiesService.getScriptProperties();
    var resumeFrom = parseInt(props.getProperty(bookmarkKey) || '1', 10);
    if (isNaN(resumeFrom) || resumeFrom < 1) resumeFrom = 1;

    // Start job tracking
    var jobId = startJob(clientContext, 'Send Welcome Emails', totalRows);

    try {
      for (var i = resumeFrom; i < data.length; i++) {
        if (new Date() - start > budgetMs) {
          partial = true;
          partialRow = i;
          // Save bookmark so next run skips to this row
          props.setProperty(bookmarkKey, String(partialRow));
          updateJobProgress(clientContext, jobId, sent, skipped, errors, 'Partial — timed out at row ' + partialRow + '. Will resume on next run.');
          break;
        }
        var isSent = data[i][headers['Welcome Email Sent'] - 1] === true;
        var hasError = String(data[i][headers['Status'] - 1]) === 'Error';
        if (isSent || hasError) {
          skipped++;
          continue;
        }
        if (MailApp.getRemainingDailyQuota() < 1) {
          quotaExhausted = true;
          props.setProperty(bookmarkKey, String(i));
          updateJobProgress(clientContext, jobId, sent, skipped, errors, 'Quota exhausted at row ' + (i + 1) + '. Daily trigger will resume tomorrow.');
          break;
        }
        var customerId = data[i][headers['Customer ID'] - 1];
        if (sendWelcomeEmailForClient(clientContext, customerId)) {
          sent++;
        } else {
          errors++;
          skipped++;
        }
        // Update progress every 5 emails
        if ((sent + skipped) % 5 === 0) {
          updateJobProgress(clientContext, jobId, sent, skipped, errors, 'Sending email ' + (sent + skipped) + ' of ' + totalRows);
        }
      }

      var finalStatus = 'Complete';
      var finalNotes = 'All welcome emails processed. Sent: ' + sent;
      if (partial) {
        finalStatus = 'Partial';
        finalNotes = 'Partial — timed out at row ' + partialRow + '. Sent: ' + sent + '. Re-run to resume.';
      } else if (quotaExhausted) {
        finalStatus = 'Partial';
        finalNotes = 'Partial — quota exhausted. Resuming tomorrow.';
      } else {
        // Fully complete — clear the bookmark
        props.deleteProperty(bookmarkKey);
      }
      completeJob(clientContext, jobId, sent, skipped, errors, finalNotes, finalStatus);
      logSystemEvent(clientContext, {
        scriptName: 'sendWelcomeEmailsForClient',
        status: finalStatus === 'Complete' ? 'Success' : 'Partial',
        rowsProcessed: sent,
        rowsSkipped: skipped,
        notes: 'Sent: ' + sent + ', Skipped: ' + skipped + ', Errors: ' + errors +
               (resumeFrom > 1 ? ' (resumed from row ' + resumeFrom + ')' : '')
      });
    } catch(e) {
      failJob(clientContext, jobId, sent, skipped, errors + 1, e.toString());
      logError(clientContext, { scriptName: 'sendWelcomeEmailsForClient', reason: e.toString() });
    }

    return { processed: sent, skipped: skipped };
  });
}
