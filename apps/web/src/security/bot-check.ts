export function isBotSubmission(honeypotValue?: unknown): boolean {
  return typeof honeypotValue === "string" && Boolean(honeypotValue.trim());
}
