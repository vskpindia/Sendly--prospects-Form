function generateUuid() {
  return Utilities.getUuid();
}

function formatTimestamp(date) {
  return Utilities.formatDate(date, Session.getScriptTimeZone(), "yyyy-MM-dd HH:mm:ss");
}

function safeTrim(value) {
  return String(value || '').trim();
}

function toBoolean(value) {
  return value === true || value === "true" || value === 1 || value === "1";
}

function chunkArray(array, size) {
  var chunks = [];
  for (var i = 0; i < array.length; i += size) {
    chunks.push(array.slice(i, i + size));
  }
  return chunks;
}

function isBlank(value) {
  return !value || String(value).trim() === '';
}

// Batch time budget for the 6-minute clause. Defaults to 4.5 minutes but can be
// overridden via the BATCH_TIME_BUDGET_MS script property so tests can force a
// timeout without mocking Date. Values are interpreted as milliseconds; a
// negative value forces the time guard to fire immediately.
function getBatchTimeBudgetMs_() {
  var override = null;
  try {
    override = getScriptProperty('BATCH_TIME_BUDGET_MS');
  } catch (error) {
    override = null;
  }
  if (override === null || override === undefined || override === '') {
    return 270000;
  }
  var parsed = Number(override);
  return isNaN(parsed) ? 270000 : parsed;
}
