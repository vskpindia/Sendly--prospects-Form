// ─── Gmail OAuth Service ──────────────────────────────────────────────────────
//
// Handles OAuth 2.0 "send on behalf" authorization for client Gmail accounts.
// The client's refresh token is stored per-clientId in engine script properties.
//
// Flow:
//   1. Engine checks hasGmailAuth_(clientId) → false on first run
//   2. Engine returns { needsGmailAuth: true, authUrl: buildGmailAuthUrl_(clientId) }
//   3. Shim shows modal → client clicks "Authorize Gmail →"
//   4. Google consent screen → client approves
//   5. Google redirects to engine /exec?code=...&state=gmail_oauth:<clientId>
//   6. doGet calls exchangeCodeForGmailTokens_(code, clientId) → stores refresh token
//   7. All future sends for this client use getGmailAccessToken_(clientId)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Returns true if this client has a stored Gmail refresh token.
 * @param {string} clientId
 * @returns {boolean}
 */
function hasGmailAuth_(clientId) {
  return !!PropertiesService.getScriptProperties()
    .getProperty('GMAIL_REFRESH_TOKEN_' + String(clientId || ''));
}

/**
 * Builds the Google OAuth 2.0 authorization URL for the gmail.send scope.
 * The state parameter encodes the clientId so the callback can store the token correctly.
 * @param {string} clientId
 * @returns {string}
 */
function buildGmailAuthUrl_(clientId) {
  var keys          = getScriptPropertyKeys();
  var oauthClientId = getRequiredProperty(keys.GMAIL_OAUTH_CLIENT_ID);
  var redirectUri   = resolveEngineWebAppUrl_();

  var params = [
    'client_id='     + encodeURIComponent(oauthClientId),
    'redirect_uri='  + encodeURIComponent(redirectUri),
    'response_type=code',
    'scope='         + encodeURIComponent('https://www.googleapis.com/auth/gmail.send'),
    'access_type=offline',
    'prompt=consent',
    'state='         + encodeURIComponent('gmail_oauth:' + String(clientId || ''))
  ];

  return 'https://accounts.google.com/o/oauth2/v2/auth?' + params.join('&');
}

/**
 * Exchanges a one-time authorization code for tokens and stores the refresh token.
 * Called from doGet when Google redirects back after the client approves.
 * @param {string} code  The authorization code from Google
 * @param {string} clientId
 */
function exchangeCodeForGmailTokens_(code, clientId) {
  var keys              = getScriptPropertyKeys();
  var oauthClientId     = getRequiredProperty(keys.GMAIL_OAUTH_CLIENT_ID);
  var oauthClientSecret = getRequiredProperty(keys.GMAIL_OAUTH_CLIENT_SECRET);
  var redirectUri       = resolveEngineWebAppUrl_();

  var response = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
    method:            'post',
    contentType:       'application/x-www-form-urlencoded',
    muteHttpExceptions: true,
    payload: [
      'code='          + encodeURIComponent(code),
      'client_id='     + encodeURIComponent(oauthClientId),
      'client_secret=' + encodeURIComponent(oauthClientSecret),
      'redirect_uri='  + encodeURIComponent(redirectUri),
      'grant_type=authorization_code'
    ].join('&')
  });

  var tokens = JSON.parse(response.getContentText());

  if (!tokens.refresh_token) {
    throw new Error(
      'No refresh token in response. Ensure prompt=consent is set. ' +
      'Google response: ' + response.getContentText()
    );
  }

  PropertiesService.getScriptProperties()
    .setProperty('GMAIL_REFRESH_TOKEN_' + String(clientId || ''), tokens.refresh_token);
}

/**
 * Uses the stored refresh token to get a fresh access token for this client.
 * Returns null if no refresh token is found (i.e. not yet authorized).
 * @param {string} clientId
 * @returns {string|null}
 */
function getGmailAccessToken_(clientId) {
  var refreshToken = PropertiesService.getScriptProperties()
    .getProperty('GMAIL_REFRESH_TOKEN_' + String(clientId || ''));
  if (!refreshToken) return null;

  var keys              = getScriptPropertyKeys();
  var oauthClientId     = getRequiredProperty(keys.GMAIL_OAUTH_CLIENT_ID);
  var oauthClientSecret = getRequiredProperty(keys.GMAIL_OAUTH_CLIENT_SECRET);

  var response = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
    method:            'post',
    contentType:       'application/x-www-form-urlencoded',
    muteHttpExceptions: true,
    payload: [
      'refresh_token=' + encodeURIComponent(refreshToken),
      'client_id='     + encodeURIComponent(oauthClientId),
      'client_secret=' + encodeURIComponent(oauthClientSecret),
      'grant_type=refresh_token'
    ].join('&')
  });

  var tokens = JSON.parse(response.getContentText());
  return tokens.access_token || null;
}

/**
 * Sends an HTML email via the Gmail REST API using the client's access token.
 * This sends as the authorized Gmail account (the client's email).
 * @param {string} to         Recipient email address
 * @param {string} subject    Email subject
 * @param {string} htmlBody   HTML content of the email
 * @param {string} replyTo    Optional reply-to address
 * @param {string} accessToken  Valid Gmail API access token for the client
 */
function sendEmailWithGmailApi_(to, subject, htmlBody, replyTo, accessToken) {
  var headerLines = [
    'To: ' + to,
    'Subject: =?UTF-8?B?' + Utilities.base64Encode(subject, Utilities.Charset.UTF_8) + '?=',
    'MIME-Version: 1.0',
    'Content-Type: text/html; charset=UTF-8'
  ];
  if (replyTo) headerLines.push('Reply-To: ' + replyTo);

  var rawMessage = headerLines.join('\r\n') + '\r\n\r\n' + htmlBody;
  var encoded    = Utilities.base64EncodeWebSafe(rawMessage);

  var response = UrlFetchApp.fetch(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    {
      method:            'post',
      headers:           { 'Authorization': 'Bearer ' + accessToken },
      contentType:       'application/json',
      muteHttpExceptions: true,
      payload:           JSON.stringify({ raw: encoded })
    }
  );

  if (response.getResponseCode() !== 200) {
    throw new Error('Gmail API send failed (' + response.getResponseCode() + '): ' + response.getContentText());
  }
}
