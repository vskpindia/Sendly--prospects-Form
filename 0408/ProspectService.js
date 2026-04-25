function getProspectBySubmissionId(clientContext, submissionId) {
  var sheet = getProspectsSheet(clientContext);
  var headers = getHeaderMap(sheet);
  var row = findRowByKey(sheet, 'Submission ID', submissionId);
  if (row === -1) return null;
  var data = sheet.getRange(row, 1, 1, sheet.getLastColumn()).getValues()[0];
  return mapRowToObjectByColumnOrder(headers, data);
}

function markWelcomeEmailSent(clientContext, customerId) {
  var sheet = getReferrersSheet(clientContext);
  var headers = getHeaderMap(sheet);
  var row = findRowByKey(sheet, 'Customer ID', customerId);
  if (row !== -1) sheet.getRange(row, headers['Welcome Email Sent']).setValue(true);
}

function markConfirmationEmailSent(clientContext, submissionId) {
  var sheet = getProspectsSheet(clientContext);
  var headers = getHeaderMap(sheet);
  var rows = findAllRowsByKey(sheet, 'Submission ID', submissionId);
  rows.forEach(function(row) {
    sheet.getRange(row, headers['Confirmation Email Sent']).setValue(true);
  });
}

function markWelcomeEmailError(clientContext, customerId) {
  var sheet = getReferrersSheet(clientContext);
  var headers = getHeaderMap(sheet);
  var row = findRowByKey(sheet, 'Customer ID', customerId);
  if (row !== -1) sheet.getRange(row, headers['Status']).setValue('Error');
}

function markConfirmationEmailError(clientContext, submissionId) {
  var sheet = getProspectsSheet(clientContext);
  var headers = getHeaderMap(sheet);
  var rows = findAllRowsByKey(sheet, 'Submission ID', submissionId);
  rows.forEach(function(row) {
    sheet.getRange(row, headers['Status']).setValue('Error');
  });
}

function splitProspectName_(name) {
  var tokens = String(name || '').trim().split(/\s+/).filter(function(token) {
    return token;
  });
  return {
    firstName: tokens[0] || '',
    lastName: tokens.slice(1).join(' ')
  };
}

function normalizeSubmissionPayload_(payload) {
  var nameParts = splitProspectName_(payload.name);
  var normalized = sanitizeSubmission({
    'Friendly Referral Token': payload.referralToken || '',
    'Prospect First Name': nameParts.firstName,
    'Prospect Last Name': nameParts.lastName,
    'Prospect Email': payload.email || '',
    'Prospect Phone': payload.phone || '',
    'Property Address': payload.propertyAddress || '',
    'Comments': payload.comments || '',
    'Mailing Address': payload.mailingAddress || '',
    'Submitter Role': payload.submitterRole || '',
    'Terms Agreed At': payload.termsAgreedAt || '',
    'Idempotency Key': payload.idempotencyKey || '',
    'Source IP Hash': payload.sourceIpHash || '',
    'Request Fingerprint': payload.requestFingerprint || '',
    'Self-Reported Referral': payload.selfReportedReferral || '',
    'Is Primary Protest': payload.isPrimaryPropertyProtest || ''
  });

  normalized.additionalProperties = (payload.additionalProperties || []).map(function(address) {
    return sanitizeInput(address);
  });
  return normalized;
}

function buildSubmissionPropertyRows_(normalizedPayload, providedProperties) {
  var properties = Array.isArray(providedProperties) && providedProperties.length
    ? providedProperties
    : [normalizedPayload['Property Address']].concat(normalizedPayload.additionalProperties || []);
  var cleaned = properties
    .map(function(address) { return sanitizeInput(address); })
    .filter(function(address) { return !isBlank(address); });

  if (cleaned.length === 0 && !isBlank(normalizedPayload['Property Address'])) {
    cleaned.push(normalizedPayload['Property Address']);
  }

  return cleaned;
}

function registerProspectWithProperties(clientContext, payload, properties) {
  var normalizedPayload = normalizeSubmissionPayload_(payload || {});
  validateProspectSubmission(normalizedPayload);

  var referralToken = normalizedPayload['Friendly Referral Token'];
  if (referralToken) {
    var tokenExists = tokenExistsForClient(clientContext, referralToken);
    if (!tokenExists) {
      rejectInvalidTokenAttempt(clientContext, referralToken);
      return { ok: false, code: 'invalid_token' };
    }
  }

  var prospectEmail = String(normalizedPayload['Prospect Email'] || '').toLowerCase().trim();
  if (!checkThrottleWindowForClient(clientContext, prospectEmail)) {
    return { ok: false, code: 'throttled' };
  }

  var duplicateResult = checkDuplicateProspectForClient(clientContext, normalizedPayload);
  if (duplicateResult === 'Hard Duplicate') {
    return { ok: false, code: 'duplicate' };
  }

  var refCustomerId = '';
  var refFirstName = '';
  var refLastName = '';
  var refSecureId = '';
  if (referralToken) {
    var referrer = getReferrerByToken(clientContext, referralToken);
    if (referrer) {
      refCustomerId = referrer['Customer ID'] || '';
      refFirstName = referrer['First Name'] || '';
      refLastName = referrer['Last Name'] || '';
      refSecureId = referrer['Internal Secure ID'] || '';
    }
  }

  var submissionId = 'SUB-' + Utilities.getUuid().slice(0, 8).toUpperCase();
  var sheet = getProspectsSheet(clientContext);
  var propertyRows = buildSubmissionPropertyRows_(normalizedPayload, properties);
  var timestamp = new Date();
  var rows = propertyRows.map(function(propertyAddress, index) {
    return [
      submissionId,
      timestamp,
      referralToken || '',
      refSecureId,
      refCustomerId,
      refFirstName,
      refLastName,
      normalizedPayload['Prospect First Name'] || '',
      normalizedPayload['Prospect Last Name'] || '',
      prospectEmail,
      normalizedPayload['Prospect Phone'] || '',
      propertyAddress,
      normalizedPayload['Comments'] || '',
      'Submitted',
      false,
      false,
      false,
      false,
      'None',
      false,
      false,
      duplicateResult,
      '',
      index === 0 ? 'Primary' : 'Additional',
      index + 1,
      index === 0 ? (normalizedPayload['Is Primary Protest'] || '') : '',
      normalizedPayload['Mailing Address'] || '',
      normalizedPayload['Submitter Role'] || '',
      normalizedPayload['Terms Agreed At'] || '',
      normalizedPayload['Idempotency Key'] || '',
      normalizedPayload['Source IP Hash'] || '',
      normalizedPayload['Request Fingerprint'] || '',
      normalizedPayload['Self-Reported Referral'] || ''
    ];
  });

  if (!rows.length) {
    return { ok: false, code: 'internal' };
  }

  sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
  if (refCustomerId) {
    advanceReferrerLifecycleStatus(clientContext, refCustomerId, 'Lead Submitted');
  }
  return {
    ok: true,
    submissionId: submissionId,
    replayed: false
  };
}

function registerProspect(clientContext, payload) {
  // FIX 1 — Sanitize all input first
  payload = sanitizeSubmission(payload);

  // FIX 2 — Validate required fields and formats
  validateProspectSubmission(payload);

  // FIX 3 — Validate token if provided
  if (payload['Friendly Referral Token']) {
    var tokenExists = tokenExistsForClient(clientContext, payload['Friendly Referral Token']);
    if (!tokenExists) {
      rejectInvalidTokenAttempt(clientContext, payload['Friendly Referral Token']);
      return null; // rejectInvalidTokenAttempt throws, but return as safety net
    }
  }

  // FIX 4 — Check throttle window
  var prospectEmail = String(payload['Prospect Email'] || '').toLowerCase().trim();
  if (!checkThrottleWindowForClient(clientContext, prospectEmail)) {
    var sheet = getProspectsSheet(clientContext);
    var submissionId = 'SUB-' + Utilities.getUuid().slice(0, 8).toUpperCase();
    sheet.appendRow([
      submissionId, new Date(),
      payload['Friendly Referral Token'] || '', '', '', '', '',
      payload['Prospect First Name'] || '', payload['Prospect Last Name'] || '',
      prospectEmail, payload['Prospect Phone'] || '',
      payload['Property Address'] || '', payload['Comments'] || '',
      'Throttled',  // Status = Throttled
      false, false, false, false, 'None', false, false, '', ''
    ]);
    return submissionId;
  }

  var sheet = getProspectsSheet(clientContext);
  var headers = getHeaderMap(sheet);
  var submissionId = 'SUB-' + Utilities.getUuid().slice(0, 8).toUpperCase();

  // Lookup referrer details from token
  var referrersSheet = getReferrersSheet(clientContext);
  var refHeaders = getHeaderMap(referrersSheet);
  var refRow = findRowByKey(referrersSheet, 'Friendly Referral Token', payload['Friendly Referral Token'] || '');
  var refCustomerId = '', refFirstName = '', refLastName = '', refSecureId = '';
  if (refRow !== -1) {
    var refData = referrersSheet.getRange(refRow, 1, 1, referrersSheet.getLastColumn()).getValues()[0];
    refCustomerId = refData[refHeaders['Customer ID'] - 1];
    refFirstName  = refData[refHeaders['First Name'] - 1];
    refLastName   = refData[refHeaders['Last Name'] - 1];
    refSecureId   = refData[refHeaders['Internal Secure ID'] - 1];
  }

  // Duplicate check
  var duplicateResult = checkDuplicateProspectForClient(clientContext, payload);

  // Write all 23 columns
  var row = [
    submissionId,                                    // A - Submission ID
    new Date(),                                      // B - Timestamp
    payload['Friendly Referral Token'] || '',        // C - Friendly Referral Token
    refSecureId,                                     // D - Internal Secure ID
    refCustomerId,                                   // E - Ref Customer ID
    refFirstName,                                    // F - Ref First Name
    refLastName,                                     // G - Ref Last Name
    payload['Prospect First Name'] || '',            // H - Prospect First Name
    payload['Prospect Last Name'] || '',             // I - Prospect Last Name
    String(payload['Prospect Email'] || '').toLowerCase().trim(), // J - Prospect Email
    payload['Prospect Phone'] || '',                 // K - Prospect Phone
    payload['Property Address'] || '',               // L - Property Address
    payload['Comments'] || '',                       // M - Comments
    'Submitted',                                     // N - Status
    false,                                           // O - Confirmation Email Sent
    false,                                           // P - Follow-Up 1 Sent
    false,                                           // Q - Follow-Up 2 Sent
    false,                                           // R - Webhook Posted
    'None',                                          // S - Reward Status
    false,                                           // T - Reward Issued
    false,                                           // U - Reward Notification Sent
    duplicateResult,                                 // V - Duplicate Check Result
    ''                                               // W - Suspicious Flags
  ];
  sheet.appendRow(row);
  if (refCustomerId) {
    advanceReferrerLifecycleStatus(clientContext, refCustomerId, 'Lead Submitted');
  }
  return submissionId;
}
