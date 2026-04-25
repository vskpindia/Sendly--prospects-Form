function generateFriendlyReferralToken(clientContext) {
  var len = Number(getConfigValue(clientContext, 'Token Length') || 12);
  var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var uuid = Utilities.getUuid().replace(/-/g, '');
  var token = '';
  for (var i = 0; i < uuid.length && token.length < len; i++) {
    var idx = parseInt(uuid.substr(i * 2, 2), 16) % chars.length;
    token += chars.charAt(idx);
  }
  return token.slice(0, len);
}

function generateInternalSecureId() {
  return Utilities.getUuid();
}

function buildReferralUrl(clientContext, token) {
  return String(getConfigValue(clientContext, 'Base URL') || '').replace(/\/$/, '') + '/?ref=' + encodeURIComponent(token);
}

function tokenExistsForClient(clientContext, token) {
  return !!getReferrerByToken(clientContext, token);
}

function generateReferralLinksForClient(clientContext) {
  return executeWithClientConcurrencyLock_(clientContext.clientId, 'generateReferralLinks', function() {
    clientContext = requireWorkbookIds(clientContext);  // FIRST — enrich context

    var sheet = getReferrersSheet(clientContext);        // SECOND — get sheet
    var lastRow = sheet.getLastRow() - 1;               // THIRD — compute row count
    var jobId = startJob(clientContext, 'Generate Referral Links', lastRow); // FOURTH — start job

    var start = new Date();
    var headers = getHeaderMap(sheet);
    var batchSize = Number(getConfigValue(clientContext, 'Batch Size') || 500);
    var budgetMs = getBatchTimeBudgetMs_();
    var processed = 0;
    var skipped = 0;
    var partial = false;
    var partialRow = 0;

    // ── Row-level resume bookmark ─────────────────────────────────────────
    var bookmarkKey = 'RESUME_ROW_generateReferralLinks_' + clientContext.clientId;
    var props = PropertiesService.getScriptProperties();
    var resumeFrom = parseInt(props.getProperty(bookmarkKey) || '2', 10);
    if (isNaN(resumeFrom) || resumeFrom < 2) resumeFrom = 2;

    try {
      for (var i = resumeFrom; i <= lastRow + 1 && processed + skipped < batchSize; i++) {
        if (new Date() - start > budgetMs) {
          partial = true;
          partialRow = i;
          props.setProperty(bookmarkKey, String(partialRow));
          updateJobProgress(clientContext, jobId, processed, skipped, 0, 'Partial — timed out at row ' + i);
          break;
        }
        var hasLink = sheet.getRange(i, headers['Link Generated']).getValue() === true;
        if (hasLink) { skipped++; continue; }

        var token = generateFriendlyReferralToken(clientContext);
        var attempts = 0;
        while (tokenExistsForClient(clientContext, token) && attempts < 5) {
          token = generateFriendlyReferralToken(clientContext);
          attempts++;
        }
        if (tokenExistsForClient(clientContext, token)) {
          logError(clientContext, { scriptName: 'generateReferralLinksForClient', rowNumber: i, reason: 'Token collision after 5 retries' });
          skipped++;
          continue;
        }

        sheet.getRange(i, headers['Friendly Referral Token']).setValue(token);
        sheet.getRange(i, headers['Internal Secure ID']).setValue(generateInternalSecureId());
        sheet.getRange(i, headers['Referral Link']).setValue(buildReferralUrl(clientContext, token));
        sheet.getRange(i, headers['Link Generated']).setValue(true);
        sheet.getRange(i, headers['Status']).setValue('Invited');
        indexReferralTokenForClient(token, clientContext);
        processed++;

        if (processed % 10 === 0) {
          updateJobProgress(clientContext, jobId, processed, skipped, 0, 'Processing row ' + i + ' of ' + (lastRow + 1));
        }
      }
      if (partial) {
        completeJob(clientContext, jobId, processed, skipped, 0,
          'Partial — timed out at row ' + partialRow + '. Processed: ' + processed + '. Re-run to resume.',
          'Partial');
        logSystemEvent(clientContext, { scriptName: 'generateReferralLinksForClient', status: 'Partial', rowsProcessed: processed, rowsSkipped: skipped, notes: 'Timed out at row ' + partialRow });
      } else {
        // Fully complete — clear the bookmark
        props.deleteProperty(bookmarkKey);
        completeJob(clientContext, jobId, processed, skipped, 0, 'Referral links generated. Processed: ' + processed);
        logSystemEvent(clientContext, {
          scriptName: 'generateReferralLinksForClient',
          status: 'Success',
          rowsProcessed: processed,
          rowsSkipped: skipped,
          notes: resumeFrom > 2 ? 'Resumed from row ' + resumeFrom : undefined
        });
      }
    } catch(e) {
      failJob(clientContext, jobId, processed, skipped, 1, e.toString());
      logError(clientContext, { scriptName: 'generateReferralLinksForClient', reason: e.toString() });
    }

    return { processed: processed, skipped: skipped };
  });
}
