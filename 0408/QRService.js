function generateQRCodesForClient(clientContext) {
  return executeWithClientConcurrencyLock_(clientContext.clientId, 'generateQRCodes', function() {
    var start = new Date();
    clientContext = requireWorkbookIds(clientContext);
    var sheet = getReferrersSheet(clientContext);
    var data = sheet.getDataRange().getValues();
    var headers = getHeaderMap(sheet);
    var batchSize = Number(getConfigValue(clientContext, 'Batch Size') || 500);
    var budgetMs = getBatchTimeBudgetMs_();
    var processed = 0;
    var skipped = 0;
    var errors = 0;
    var partial = false;
    var partialRow = 0;
    var totalRows = data.length - 1;

    // ── Row-level resume bookmark ─────────────────────────────────────────
    var bookmarkKey = 'RESUME_ROW_generateQRCodes_' + clientContext.clientId;
    var props = PropertiesService.getScriptProperties();
    var resumeFrom = parseInt(props.getProperty(bookmarkKey) || '1', 10);
    if (isNaN(resumeFrom) || resumeFrom < 1) resumeFrom = 1;

    // Start job tracking
    var jobId = startJob(clientContext, 'Generate QR Codes', totalRows);

    try {
      for (var i = resumeFrom; i < data.length && processed < batchSize; i++) {
        if (new Date() - start > budgetMs) {
          partial = true;
          partialRow = i;
          props.setProperty(bookmarkKey, String(partialRow));
          updateJobProgress(clientContext, jobId, processed, skipped, errors, 'Partial — timed out at row ' + partialRow);
          break;
        }
        var hasLink = !!data[i][headers['Referral Link'] - 1];
        var hasQr = !!data[i][headers['QR Drive Link'] - 1];
        if (!hasLink || hasQr) { skipped++; continue; }
        var customerId = data[i][headers['Customer ID'] - 1];
        var referralUrl = data[i][headers['Referral Link'] - 1];
        var category = data[i][headers['Category'] - 1] || 'Uncategorized';
        try {
          var driveUrl = generateQRCodeForReferrer(clientContext, customerId, referralUrl, category);
          sheet.getRange(i + 1, headers['QR Drive Link']).setValue(driveUrl);
          sheet.getRange(i + 1, headers['QR Generated']).setValue(true);
          processed++;
        } catch(qrError) {
          errors++;
          skipped++;
        }
        // Update progress every 5 rows
        if ((processed + skipped) % 5 === 0) {
          updateJobProgress(clientContext, jobId, processed, skipped, errors, 'Processing row ' + (i + 1) + ' of ' + (totalRows + 1));
        }
      }
      if (partial) {
        completeJob(clientContext, jobId, processed, skipped, errors,
          'Partial — timed out at row ' + partialRow + '. Processed: ' + processed + '. Re-run to resume.',
          'Partial');
        logSystemEvent(clientContext, { scriptName: 'generateQRCodesForClient', status: 'Partial', rowsProcessed: processed, rowsSkipped: skipped, notes: 'Timed out at row ' + partialRow });
      } else {
        // Fully complete — clear the bookmark
        props.deleteProperty(bookmarkKey);
        completeJob(clientContext, jobId, processed, skipped, errors, 'QR codes generated. Processed: ' + processed);
        logSystemEvent(clientContext, {
          scriptName: 'generateQRCodesForClient',
          status: 'Success',
          rowsProcessed: processed,
          rowsSkipped: skipped,
          notes: resumeFrom > 1 ? 'Resumed from row ' + resumeFrom : undefined
        });
      }
    } catch(e) {
      failJob(clientContext, jobId, processed, skipped, errors + 1, e.toString());
      logError(clientContext, { scriptName: 'generateQRCodesForClient', reason: e.toString() });
    }
    return { processed: processed, skipped: skipped };
  });
}

function generateQRCodeForReferrer(clientContext, customerId, referralUrl, category) {
  var size = Number(getConfigValue(clientContext, 'QR Image Size') || 300);
  var qrUrl = 'https://api.qrserver.com/v1/create-qr-code/?size=' + size + 'x' + size + '&data=' + encodeURIComponent(referralUrl);

  try {
    var response = UrlFetchApp.fetch(qrUrl);
    var contentType = response.getHeaders()['Content-Type'] || '';
    if (contentType.indexOf('image') === -1) {
      throw new Error('QR API returned non-image response: ' + contentType);
    }
    var blob = response.getBlob().setName(customerId + '_referral_qr.png');
    var qrFolder = getCategoryQRFolder(clientContext, category);
    var file = qrFolder.createFile(blob);
    logSystemEvent(clientContext, { scriptName: 'generateQRCodeForReferrer', status: 'Success', notes: 'QR generated for ' + customerId });
    return file.getUrl();

  } catch (primaryError) {
    try {
      var qrUrlFallback = 'https://quickchart.io/qr?size=' + size + '&text=' + encodeURIComponent(referralUrl);
      var responseFallback = UrlFetchApp.fetch(qrUrlFallback);
      var contentTypeFallback = responseFallback.getHeaders()['Content-Type'] || '';
      if (contentTypeFallback.indexOf('image') === -1) {
        throw new Error('Fallback QR API returned non-image response: ' + contentTypeFallback);
      }
      var blobFallback = responseFallback.getBlob().setName(customerId + '_referral_qr_fallback.png');
      var qrFolderFallback = getCategoryQRFolder(clientContext, category);
      var fileFallback = qrFolderFallback.createFile(blobFallback);
      logSystemEvent(clientContext, { scriptName: 'generateQRCodeForReferrer', status: 'Fallback Success', notes: 'QR fallback used for ' + customerId });
      return fileFallback.getUrl();

    } catch (fallbackError) {
      logError(clientContext, {
        scriptName: 'generateQRCodeForReferrer',
        customerId: customerId,
        reason: primaryError.toString() + '; fallback: ' + fallbackError.toString(),
        payload: referralUrl
      });
      throw new Error('Both QR APIs failed for ' + customerId);
    }
  }
}

function getCategoryQRFolder(clientContext, category) {
  var categoryName = 'QR - ' + String(category || 'Uncategorized').trim();
  var primaryFolder = DriveApp.getFolderById(clientContext.primaryFolderId);
  var folders = primaryFolder.getFoldersByName(categoryName);
  if (folders.hasNext()) return folders.next();
  return primaryFolder.createFolder(categoryName);
}
