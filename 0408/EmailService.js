function checkGmailQuota_(clientContext) {
  var mockQuotaStr = PropertiesService.getScriptProperties().getProperty('MOCK_GMAIL_QUOTA');
  var quota = (mockQuotaStr !== null) ? parseInt(mockQuotaStr, 10) : MailApp.getRemainingDailyQuota();

  if (quota < 50) {
    logSystemEvent(clientContext, {
      scriptName: 'emailQuotaCheck',
      status: 'Warning',
      notes: 'Low quota warning: ' + quota + ' emails remaining today'
    });
  }
  if (quota < 1) {
    logSystemEvent(clientContext, {
      scriptName: 'emailQuotaCheck',
      status: 'Error',
      notes: 'Email quota exhausted. No emails can be sent today.'
    });
    return false;
  }
  return true;
}

function dispatchEmail(to, subject, htmlBody) {
  GmailApp.sendEmail(to, subject || '', 'HTML email required', { htmlBody: htmlBody || '' });
}

function buildEmailPayload(clientContext, templateCode, mergeData) {
  return renderTemplate(clientContext, templateCode, mergeData || {});
}

 function sendWelcomeEmailForClient(clientContext, customerId) {
  var ref = getReferrerById(clientContext, customerId);
  if (!ref || ref['Welcome Email Sent'] === true) return false;
  if (!checkGmailQuota_(clientContext)) return false;

  var brandSettings = getBrandSettings(clientContext);
  var payload = buildEmailPayload(clientContext, 'welcome', {
    referrer_first_name: ref['First Name'],
    referrer_full_name: ref['First Name'] + ' ' + ref['Last Name'],
    referral_link: ref['Referral Link'],
    qr_image_url: ref['QR Drive Link'],
    company_name: brandSettings['Company Name'] || ''
  });

  // Build full HTML body (preheader hidden div + main body)
  var htmlBody = payload.htmlBody || '';
  if (payload.preheader) {
    htmlBody = '<div style="display:none;max-height:0;overflow:hidden;">' + payload.preheader + '</div>' + htmlBody;
  }

  try {
    if (PropertiesService.getScriptProperties().getProperty('MOCK_GMAIL_CRASH') === '1') {
      throw new Error("Synthetic GmailApp crash for testing purposes.");
    }

    var accessToken = getGmailAccessToken_(clientContext.clientId);
    if (accessToken) {
      // ── Send via Gmail API as the client's Gmail account ──
      sendEmailWithGmailApi_(
        ref['Email'],
        payload.subject,
        htmlBody,
        brandSettings['Reply-To'] || '',
        accessToken
      );
    } else {
      // ── Fallback: send via engine's GmailApp (engine's address) ──
      var options = { htmlBody: htmlBody };
      if (brandSettings['From Email']) options.from    = brandSettings['From Email'];
      if (brandSettings['Reply-To'])  options.replyTo = brandSettings['Reply-To'];
      GmailApp.sendEmail(ref['Email'], payload.subject, 'HTML email required', options);
    }
    markWelcomeEmailSent(clientContext, customerId);
    logSystemEvent(clientContext, { scriptName: 'sendWelcomeEmailForClient', status: 'Success', notes: 'Welcome sent to ' + customerId });
    return true;
  } catch (e) {
    // HALT INFINITE LOOP: Mark Status as Error (leaves the sent checkbox blank as requested)
    markWelcomeEmailError(clientContext, customerId);
    logError(clientContext, { scriptName: 'sendWelcomeEmailForClient', customerId: customerId, reason: e.toString(), payload: customerId });
    return false;
  }
}

function sendProspectConfirmationForClient(clientContext, submissionId) {
  var p = getProspectBySubmissionId(clientContext, submissionId);
  if (!p || p['Confirmation Email Sent'] === true) return false;
  if (!checkGmailQuota_(clientContext)) return false;
  var payload = buildEmailPayload(clientContext, 'confirmation', {
    prospect_first_name: p['Prospect First Name'],
    prospect_full_name: p['Prospect First Name'] + ' ' + p['Prospect Last Name'],
    submission_id: p['Submission ID'],
    property_address: p['Property Address']
  });
  try {
    var accessToken = getGmailAccessToken_(clientContext.clientId);
    if (accessToken) {
      // ── Send via Gmail API as the client's Gmail account ──
      sendEmailWithGmailApi_(
        p['Prospect Email'],
        payload.subject,
        payload.htmlBody,
        '',
        accessToken
      );
    } else {
      // ── Fallback: send via engine's GmailApp (engine's address) ──
      dispatchEmail(p['Prospect Email'], payload.subject, payload.htmlBody);
    }
    markConfirmationEmailSent(clientContext, submissionId);
    logSystemEvent(clientContext, { scriptName: 'sendProspectConfirmationForClient', status: 'Success', notes: 'Confirmation sent for ' + submissionId });
    return true;
  } catch (e) {
    // HALT INFINITE LOOP: Mark Status as Error
    markConfirmationEmailError(clientContext, submissionId);
    logError(clientContext, { scriptName: 'sendProspectConfirmationForClient', customerId: submissionId, reason: e.toString() });
    return false;
  }
}
