const ALLOWED_KEYS = new Set([
  "status",
  "confirmationStatus",
  "replayed",
  "reasons"
]);

export function redactRequestLog(
  payload: Record<string, unknown>
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(payload).filter(([key]) => ALLOWED_KEYS.has(key))
  );
}
