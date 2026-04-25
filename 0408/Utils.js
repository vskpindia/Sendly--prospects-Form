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

/**
 * Execute a scoped critical section for a specific client while avoiding race conditions.
 * Uses LockService.getScriptLock() combined with CacheService for a tenant-specific mutex.
 */
function executeWithClientConcurrencyLock_(clientId, actionKey, workerFn) {
  var lock = LockService.getScriptLock();
  var cache = CacheService.getScriptCache();
  var cacheKey = 'SENDLY_LOCK_' + String(clientId) + '_' + String(actionKey);

  try {
    // Wait up to 5 seconds to acquire the global lock just to check the cache.
    // We do NOT want to block the entire application globally while sending emails!
    if (!lock.tryLock(5000)) {
      // Very high global contention. Fail safe.
      console.warn("Global lock timeout checking concurrency for " + cacheKey);
      return { ok: false, error: 'System is currently too busy. Please try again soon.' };
    }

    var isRunningStr = cache.get(cacheKey);
    if (isRunningStr === '1') {
      lock.releaseLock();
      console.warn("Concurrency blocked overlapping execution for " + cacheKey);
      return { ok: false, error: 'An automated process or another user is already running this task.' };
    }

    // Set lock in cache for max batch time (6 minutes) + buffer.
    cache.put(cacheKey, '1', 400); 
    lock.releaseLock();
  } catch (e) {
    if (lock.hasLock()) lock.releaseLock();
    throw e;
  }

  // We now "own" the client-specific logical lock in CacheService. Execute freely!
  var result;
  try {
    result = workerFn();
  } finally {
    // Must always clear the soft lock, even if the workerFn crashes with a GAS timeout.
    try {
      cache.remove(cacheKey);
    } catch (removeErr) {}
  }

  return result;
}
