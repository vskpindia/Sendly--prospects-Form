// ─── Client Configuration (set during provisioning) ────────────────
var ENGINE_URL  = '{{ENGINE_URL}}';
var CLIENT_ID   = '{{CLIENT_ID}}';
var API_TOKEN   = '{{API_TOKEN}}';

// ─── Menu ──────────────────────────────────────────────────────────
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Sendly')
    .addItem('Run All (Links → QR → Emails)', 'runAll')
    .addSeparator()
    .addItem('Generate Referral Links', 'generateLinks')
    .addItem('Generate QR Codes', 'generateQR')
    .addItem('Send Welcome Emails', 'sendWelcome')
    .addItem('Refresh Dashboard', 'refreshDashboard')
    .addSeparator()
    .addItem('Dashboard', 'showDashboard')
    .addToUi();
}

function getEngineUrl_() {
  var url = String(ENGINE_URL || '').trim();
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/(exec|dev)(?:[?#].*)?$/.test(url)) {
    throw new Error('ENGINE_URL is not a deployed Apps Script web app URL. Update SENDLY_APPS_SCRIPT_URL and redeploy the client shim.');
  }
  return url;
}

// ─── Engine Proxy ──────────────────────────────────────────────────
function callEngine_(action) {
  var response;
  try {
    response = UrlFetchApp.fetch(getEngineUrl_(), {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({
        payload: {
          type: 'client-api',
          clientId: CLIENT_ID,
          token: API_TOKEN,
          action: action
        }
      })
    });
  } catch (e) {
    SpreadsheetApp.getUi().alert('❌ Network Error: ' + e.toString());
    return { ok: false };
  }

  var result = JSON.parse(response.getContentText());

  // ── Gmail authorization required ──────────────────────────────────
  if (result.needsGmailAuth && result.authUrl) {
    var authUrl = result.authUrl;
    var html = HtmlService.createHtmlOutput(
      '<!DOCTYPE html><html><head><meta charset="UTF-8">' +
      '<style>' +
      'body{font-family:Arial,sans-serif;text-align:center;padding:24px 20px;margin:0;background:#fff;}' +
      'h3{color:#333;margin:0 0 10px;font-size:15px;}' +
      'p{color:#666;font-size:12px;line-height:1.5;margin:6px 0;}' +
      '.btn{display:inline-block;margin:14px 0 10px;padding:10px 22px;background:#4285f4;' +
      'color:#fff;text-decoration:none;border-radius:4px;font-size:13px;font-weight:bold;}' +
      '.btn:hover{background:#3367d6;}' +
      '.note{color:#999;font-size:11px;}' +
      '</style></head><body>' +
      '<h3>&#128231; Gmail Authorization Required</h3>' +
      '<p>To send emails from your Gmail account,<br>Sendly needs your permission.</p>' +
      '<a class="btn" href="' + authUrl + '" target="_blank">Authorize Gmail &rarr;</a>' +
      '<p class="note">After authorizing, return here and<br>click the menu item again.</p>' +
      '</body></html>'
    ).setWidth(380).setHeight(220);
    SpreadsheetApp.getUi().showModalDialog(html, '📧 Gmail Authorization Required');
    return result;
  }

  // ── Normal success / error ────────────────────────────────────────
  if (result.ok) {
    SpreadsheetApp.getUi().alert('✅ ' + (result.message || 'Done'));
  } else {
    SpreadsheetApp.getUi().alert('❌ ' + (result.error || 'An error occurred'));
  }
  return result;
}


function runAll()           { callEngine_('runAll'); }
function generateLinks()    { callEngine_('generateLinks'); }
function generateQR()       { callEngine_('generateQR'); }
function sendWelcome()      { callEngine_('sendWelcome'); }
function refreshDashboard() { callEngine_('refreshDashboard'); }

// ─── Sidebar ───────────────────────────────────────────────────────
function showDashboard() {
  var html = HtmlService.createHtmlOutputFromFile('Sidebar')
    .setTitle('Sendly Dashboard').setWidth(280);
  SpreadsheetApp.getUi().showSidebar(html);
}

function getSidebarData() {
  var response = UrlFetchApp.fetch(getEngineUrl_(), {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({
      payload: {
        type: 'client-api',
        clientId: CLIENT_ID,
        token: API_TOKEN,
        action: 'getSidebarData'
      }
    })
  });
  return JSON.parse(response.getContentText()).result || { job: null, kpis: null };
}
