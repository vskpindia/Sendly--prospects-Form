// ─── Client API Dispatcher ───────────────────────────────────────────────────
//
// Handles authenticated client requests routed through doPost from the thin
// client shim. Auth is via per-client HMAC token (same as doGet). No nonce or
// timestamp envelope is required because this path is for operator/admin
// actions, not untrusted public intake.
//
// Request payload shape:
//   {
//     type: 'client-api',
//     clientId: 'client-0408',
//     token: '<hmac>',
//     action: 'generateLinks' | 'generateQR' | 'sendWelcome' |
//             'refreshDashboard' | 'runAll' | 'getSidebarData'
//   }
//
// Response shape (success):  { ok: true, action, message, result }
// Response shape (failure):  { ok: false, code, error }

function logClientApiTrace_(stage, detail) {
  try {
    console.log('[Sendly client-api] ' + stage + ' ' + JSON.stringify(detail || {}));
  } catch (error) {}
}

function handleClientApiRequest_(payload) {
  // ── 1. Authenticate ──────────────────────────────────────────────────────
  var clientId = String(payload.clientId || '').trim();
  var token    = String(payload.token    || '').trim();
  var action   = String(payload.action || '').trim();
  logClientApiTrace_('received', {
    clientId: clientId,
    action: action,
    tokenPresent: !!token
  });
  if (!clientId || !token) {
    logClientApiTrace_('rejected_missing_credentials', { clientId: clientId, action: action });
    return clientApiError_('unauthorized', 'Missing clientId or token');
  }

  var secret;
  try {
    secret = getSigningSecret_();
  } catch (e) {
    logClientApiTrace_('rejected_secret_error', { action: action, error: String(e && e.message || e) });
    return clientApiError_('internal', 'Internal error');
  }

  var expectedToken = computeDoGetToken_(clientId, secret);
  if (!constantTimeEquals_(expectedToken, token)) {
    logClientApiTrace_('rejected_bad_token', { clientId: clientId, action: action });
    try {
      logRegistryAudit(
        'CLIENT_API_ACCESS_DENIED',
        '',
        clientId,
        '',
        action,
        'Invalid HMAC token on client API request'
      );
    } catch (auditError) {}
    return clientApiError_('unauthorized', 'Unauthorized');
  }

  // ── 2. Resolve client context ────────────────────────────────────────────
  var clientContext;
  try {
    clientContext = getClientContext(clientId);
  } catch (e) {
    logClientApiTrace_('rejected_unknown_client', { clientId: clientId, action: action });
    return clientApiError_('not_found', 'Unknown client');
  }

  if (!clientContext) {
    logClientApiTrace_('rejected_missing_client_context', { clientId: clientId, action: action });
    return clientApiError_('not_found', 'Unknown client');
  }

  // ── 3. Validate lifecycle ────────────────────────────────────────────────
  try {
    validateClientLifecycleState(clientId, ['Active']);
  } catch (e) {
    logClientApiTrace_('rejected_lifecycle', {
      clientId: clientId,
      action: action,
      lifecycleStatus: clientContext.lifecycleStatus || '',
      error: String(e && e.message || e)
    });
    return clientApiError_('forbidden', 'Client is not active');
  }

  // ── 4. Audit ─────────────────────────────────────────────────────────────
  try {
    logRegistryAudit(
      'CLIENT_API_ACTION',
      clientContext.adminEmail || '',
      clientId,
      '',
      action,
      'Client API action invoked via shim'
    );
  } catch (auditError) {}

  // ── 5. Dispatch ──────────────────────────────────────────────────────────
  logClientApiTrace_('dispatch_start', {
    clientId: clientId,
    action: action,
    lifecycleStatus: clientContext.lifecycleStatus || ''
  });

  try {
    switch (action) {

      case 'generateLinks': {
        var linksResult = generateReferralLinksForClient(clientContext);
        logClientApiTrace_('dispatch_success', { clientId: clientId, action: action, result: linksResult });
        return clientApiSuccess_(action,
          'Generated ' + linksResult.processed + ' link(s). Skipped: ' + linksResult.skipped + '.',
          linksResult
        );
      }

      case 'generateQR': {
        var qrResult = generateQRCodesForClient(clientContext);
        logClientApiTrace_('dispatch_success', { clientId: clientId, action: action, result: qrResult });
        return clientApiSuccess_(action,
          'Generated ' + qrResult.processed + ' QR code(s). Skipped: ' + qrResult.skipped + '.',
          qrResult
        );
      }

      case 'sendWelcome': {
        var emailResult = sendWelcomeEmailsForClient(clientContext);
        logClientApiTrace_('dispatch_success', { clientId: clientId, action: action, result: emailResult });
        return clientApiSuccess_(action,
          'Sent ' + emailResult.processed + ' welcome email(s). Skipped: ' + emailResult.skipped + '.',
          emailResult
        );
      }

      case 'refreshDashboard': {
        refreshDashboardForClient(clientContext);
        logClientApiTrace_('dispatch_success', { clientId: clientId, action: action, result: { ok: true } });
        return clientApiSuccess_(action, 'Dashboard refreshed.', { ok: true });
      }

      case 'runAll': {
        var runAllResult = runAllForClient_(clientContext);
        logClientApiTrace_('dispatch_success', { clientId: clientId, action: action, result: runAllResult });
        return clientApiSuccess_(action,
          'Run All complete. Links: ' + runAllResult.links.processed +
          ', QR: ' + runAllResult.qr.processed +
          ', Emails: ' + runAllResult.emails.processed + '.',
          runAllResult
        );
      }

      case 'getSidebarData': {
        var sidebarData = getSidebarDataForClient_(clientContext);
        logClientApiTrace_('dispatch_success', { clientId: clientId, action: action });
        return clientApiSuccess_(action, 'Sidebar data loaded.', sidebarData);
      }

      default:
        logClientApiTrace_('dispatch_unknown_action', { clientId: clientId, action: action });
        return clientApiError_('bad_request', 'Unknown action: ' + action);
    }
  } catch (e) {
    logClientApiTrace_('dispatch_failed', {
      clientId: clientId,
      action: action,
      error: String(e && e.message || e)
    });
    try {
      logError(clientContext, {
        scriptName: 'ClientApiService',
        reason: 'Client API action failed [' + action + ']: ' + String(e && e.message || e)
      });
    } catch (logError_) {}
    return clientApiError_('internal', 'Internal error');
  }
}

// ─── Run All ─────────────────────────────────────────────────────────────────

function runAllForClient_(clientContext) {
  var linksResult  = generateReferralLinksForClient(clientContext);
  var qrResult     = generateQRCodesForClient(clientContext);
  var emailResult  = sendWelcomeEmailsForClient(clientContext);
  return {
    links:  linksResult,
    qr:     qrResult,
    emails: emailResult
  };
}

// ─── Sidebar data (per-client) ───────────────────────────────────────────────

function getSidebarDataForClient_(clientContext) {
  var job = null;
  try {
    job = getCurrentJobStatus(clientContext);
  } catch (e) {}

  var totalReferrers = 0;
  var activeLinks    = 0;
  var emailsSent     = 0;
  var totalProspects = 0;

  try {
    var referrersSheet = getReferrersSheet(clientContext);
    var refData        = referrersSheet.getDataRange().getValues();
    if (refData.length > 1) {
      var refHeaders   = getHeaderMap(referrersSheet);
      var linkGenCol   = (refHeaders['Link Generated']      || 0) - 1;
      var emailSentCol = (refHeaders['Welcome Email Sent']  || 0) - 1;
      var dataRows     = refData.slice(1);
      totalReferrers   = dataRows.length;
      if (linkGenCol   >= 0) activeLinks = dataRows.filter(function(r) { return r[linkGenCol]   === true; }).length;
      if (emailSentCol >= 0) emailsSent  = dataRows.filter(function(r) { return r[emailSentCol] === true; }).length;
    }
  } catch (e) {}

  try {
    var prospectsSheet = getProspectsSheet(clientContext);
    var proData        = prospectsSheet.getDataRange().getValues();
    totalProspects     = Math.max(proData.length - 1, 0);
  } catch (e) {}

  // Brand name for sidebar header
  var clientName = clientContext.clientName || '';

  return {
    clientName: clientName,
    job: job,
    kpis: {
      totalReferrers: totalReferrers,
      activeLinks:    activeLinks,
      totalProspects: totalProspects,
      emailsSent:     emailsSent
    }
  };
}

// ─── Response helpers ─────────────────────────────────────────────────────────

function clientApiSuccess_(action, message, result) {
  return {
    ok:      true,
    action:  action,
    message: message,
    result:  result || null
  };
}

function clientApiError_(code, message) {
  return {
    ok:    false,
    code:  code,
    error: message
  };
}
