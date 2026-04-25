function myFunction() {}

function jsonResponse_(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPostError_(code, message) {
  return {
    ok: false,
    code: code,
    error: message
  };
}

function getSigningSecret_() {
  var secret = getRequiredProperty('SENDLY_SIGNING_SECRET');
  if (secret === 'sendly-phase-c-test-secret') {
    var env = getScriptProperty('ENVIRONMENT') || '';
    if (env !== 'sandbox') {
      throw new Error('Refusing to use test signing secret in non-sandbox environment');
    }
  }
  return secret;
}

function computeDoGetToken_(clientId, secret) {
  return normalizeHexBytes_(
    Utilities.computeHmacSha256Signature('doget:' + String(clientId || ''), secret)
  );
}

function getRequestCache_() {
  return CacheService.getScriptCache();
}

function getNonceCacheKey_(nonce) {
  return 'sendly:nonce:' + String(nonce || '').trim();
}

function getIdempotencyCacheKey_(idempotencyKey) {
  return 'sendly:idempotency:' + String(idempotencyKey || '').trim();
}

function normalizeHexBytes_(bytes) {
  return (bytes || []).map(function(byte) {
    var normalized = byte;
    if (normalized < 0) normalized += 256;
    var hex = normalized.toString(16);
    return hex.length === 1 ? '0' + hex : hex;
  }).join('');
}

function computeEnvelopeSignature_(timestamp, nonce, payload, secret) {
  var signedPayload = String(timestamp || '') + '.' + String(nonce || '') + '.' + JSON.stringify(payload || {});
  return normalizeHexBytes_(Utilities.computeHmacSha256Signature(signedPayload, secret));
}

function constantTimeEquals_(left, right) {
  var a = String(left || '');
  var b = String(right || '');
  var mismatch = a.length === b.length ? 0 : 1;
  var maxLength = Math.max(a.length, b.length);
  for (var i = 0; i < maxLength; i++) {
    mismatch |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return mismatch === 0;
}

function parseDoPostEnvelope_(e) {
  if (!e || !e.postData || !e.postData.contents) {
    throw new Error('Missing request body');
  }

  var envelope = JSON.parse(e.postData.contents);
  if (!envelope || typeof envelope !== 'object' || !envelope.payload) {
    throw new Error('Invalid request body');
  }
  return envelope;
}

function verifyEnvelopeTimestamp_(timestamp) {
  var submittedAt = new Date(timestamp);
  if (isNaN(submittedAt.getTime())) {
    return false;
  }

  return Math.abs(new Date().getTime() - submittedAt.getTime()) <= 300000;
}

function verifySignedEnvelope_(envelope) {
  if (!verifyEnvelopeTimestamp_(envelope.timestamp)) {
    throw doPostError_('unauthorized', 'Timestamp outside allowed skew');
  }

  var cache = getRequestCache_();
  if (cache.get(getNonceCacheKey_(envelope.nonce))) {
    throw doPostError_('unauthorized', 'Nonce has already been used');
  }

  var expectedSignature = computeEnvelopeSignature_(
    envelope.timestamp,
    envelope.nonce,
    envelope.payload,
    getSigningSecret_()
  );
  if (!constantTimeEquals_(expectedSignature, envelope.signature)) {
    throw doPostError_('unauthorized', 'Invalid request signature');
  }

  cache.put(getNonceCacheKey_(envelope.nonce), '1', 600);
}

function buildSubmissionProperties_(payload) {
  var properties = [payload.propertyAddress || ''];
  (payload.additionalProperties || []).forEach(function(address) {
    properties.push(address);
  });
  return properties;
}

function buildDryRunSubmissionId_() {
  return 'SUB-' + Utilities.getUuid().slice(0, 8).toUpperCase();
}

function handleDoPost_(e) {
  var envelope = parseDoPostEnvelope_(e);

  // Route client API requests (from client shim workbooks)
  if (envelope.payload && envelope.payload.type === 'client-api') {
    return handleClientApiRequest_(envelope.payload);
  }

  var payload = envelope.payload || {};
  var lock = LockService.getScriptLock();
  var hasLock = false;

  try {
    lock.waitLock(10000);
    hasLock = true;
  } catch (error) {
    return doPostError_('internal', 'Unable to acquire submission lock');
  }

  try {
    verifySignedEnvelope_(envelope);

    var idempotencyKey = String(payload.idempotencyKey || '').trim();
    var requestCache = getRequestCache_();
    if (idempotencyKey) {
      var cachedSubmissionId = requestCache.get(getIdempotencyCacheKey_(idempotencyKey));
      if (cachedSubmissionId) {
        return {
          ok: true,
          submissionId: cachedSubmissionId,
          replayed: true
        };
      }
    }

    var clientContext = resolveClientContextByReferralToken(payload.referralToken || '');
    if (!clientContext) {
      return doPostError_('invalid_token', 'Invalid referral token');
    }

    if (payload._dryRun) {
      return {
        ok: true,
        submissionId: buildDryRunSubmissionId_(),
        replayed: false
      };
    }

    var result = registerProspectWithProperties(
      clientContext,
      payload,
      buildSubmissionProperties_(payload)
    );

    if (!result || result.ok !== true) {
      if (result && result.code === 'duplicate') {
        return doPostError_('duplicate', "We've already received your submission.");
      }
      if (result && result.code === 'throttled') {
        return doPostError_('throttled', 'Please wait before submitting again.');
      }
      if (result && result.code === 'invalid_token') {
        return doPostError_('invalid_token', 'Invalid referral token');
      }
      return doPostError_('internal', 'Unable to record submission');
    }

    if (idempotencyKey) {
      requestCache.put(getIdempotencyCacheKey_(idempotencyKey), result.submissionId, 600);
    }

    var confirmationStatus = 'Queued';
    try {
      sendProspectConfirmationForClient(clientContext, result.submissionId);
    } catch (mailError) {
      // Email delivery failures (including missing OAuth scopes for MailApp)
      // must not fail the intake — the prospect has already been persisted.
      // The confirmation will be handled out-of-band by an operator or trigger.
      confirmationStatus = 'NotQueued';
      try {
        console.error('Confirmation email failed for ' + result.submissionId + ': ' + (mailError && mailError.message || mailError));
      } catch (_ignored) {}
    }
    return {
      ok: true,
      submissionId: result.submissionId,
      replayed: false,
      confirmationStatus: confirmationStatus
    };
  } catch (error) {
    if (error && error.code && error.error) {
      return error;
    }
    if (String(error && error.message || error).indexOf('Invalid referral token') !== -1) {
      return doPostError_('invalid_token', 'Invalid referral token');
    }
    try { console.error('[doPost] Unhandled: ' + String(error && error.message || error)); } catch (_) {}
    return doPostError_('internal', 'Internal error');
  } finally {
    if (hasLock && lock && typeof lock.releaseLock === 'function') {
      lock.releaseLock();
    }
  }
}

function doPost(e) {
  try {
    return jsonResponse_(handleDoPost_(e));
  } catch (error) {
    if (error && error.code && error.error) {
      return jsonResponse_(error);
    }
    try { console.error('[doPost] Outer: ' + String(error && error.message || error)); } catch (_) {}
    return jsonResponse_(doPostError_('internal', 'Internal error'));
  }
}

function handleDoGet_(e) {
  var clientId = (e && e.parameter && e.parameter.clientId) || '';
  var token = (e && e.parameter && e.parameter.token) || '';
  if (!clientId || !token) {
    return doPostError_('unauthorized', 'Unauthorized');
  }

  var secret;
  try {
    secret = getSigningSecret_();
  } catch (err) {
    return doPostError_('internal', 'Internal error');
  }

  var expectedToken = computeDoGetToken_(clientId, secret);
  if (!constantTimeEquals_(expectedToken, token)) {
    return doPostError_('unauthorized', 'Unauthorized');
  }

  var clientContext;
  try {
    clientContext = getClientContext(clientId);
  } catch (err) {
    return doPostError_('not_found', 'Unknown client');
  }

  if (!clientContext) {
    return doPostError_('not_found', 'Unknown client');
  }

  var brandSettings = getBrandSettings(clientContext);
  var companyName = brandSettings['Company Name'] || '';
  var formIntroText = getConfigValue(clientContext, 'FORM_INTRO_TEXT') || '';

  return {
    ok: true,
    companyName: companyName,
    formIntroText: formIntroText
  };
}

function doGet(e) {
  // ── Gmail OAuth callback ──────────────────────────────────────────────────
  // Google redirects here after the client approves on the consent screen.
  // Must return HtmlService output (not JSON) so the browser renders the page.
  if (e && e.parameter &&
      e.parameter.code &&
      e.parameter.state &&
      String(e.parameter.state).indexOf('gmail_oauth:') === 0) {
    return handleGmailOAuthCallback_(e);
  }

  // ── Normal doGet (JSON) ───────────────────────────────────────────────────
  try {
    return jsonResponse_(handleDoGet_(e));
  } catch (error) {
    if (error && error.code && error.error) {
      return jsonResponse_(error);
    }
    try { console.error('[doGet] Outer: ' + String(error && error.message || error)); } catch (_) {}
    return jsonResponse_(doPostError_('internal', 'Internal error'));
  }
}

// ─── Gmail OAuth callback handler ────────────────────────────────────────────

function handleGmailOAuthCallback_(e) {
  var clientId = String(e.parameter.state).replace('gmail_oauth:', '');
  var code     = e.parameter.code;

  var successHtml =
    '<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Sendly - Authorized</title>' +
    '<style>body{font-family:Arial,sans-serif;text-align:center;padding:60px 40px;background:#f8f9fa;}' +
    'h2{color:#1a8a1a;}p{color:#555;font-size:14px;line-height:1.6;}</style></head><body>' +
    '<h2>&#10003; Gmail Authorized!</h2>' +
    '<p>Sendly can now send emails from your Gmail account.</p>' +
    '<p>You can <strong>close this tab</strong> and return to your spreadsheet.</p>' +
    '<p>Click <strong>\'Send Welcome Emails\'</strong> again to continue.</p>' +
    '</body></html>';

  var failHtml =
    '<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Sendly - Error</title>' +
    '<style>body{font-family:Arial,sans-serif;text-align:center;padding:60px 40px;background:#f8f9fa;}' +
    'h2{color:#c0392b;}p{color:#555;font-size:14px;line-height:1.6;}</style></head><body>' +
    '<h2>&#10007; Authorization Failed</h2>' +
    '<p>{{ERROR}}</p>' +
    '<p>Please close this tab and try again from the Sendly menu.</p>' +
    '</body></html>';

  try {
    exchangeCodeForGmailTokens_(code, clientId);
    return HtmlService.createHtmlOutput(successHtml);
  } catch (err) {
    var errMsg = String(err && err.message || err);
    try {
      console.error('[handleGmailOAuthCallback_] Token exchange failed for ' + clientId + ': ' + errMsg);
    } catch (_) {}
    return HtmlService.createHtmlOutput(failHtml.replace('{{ERROR}}', errMsg));
  }
}
