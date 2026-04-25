import type { SnapshotScalar } from "./sheet-snapshot";

export type TraceValue =
  | SnapshotScalar
  | TraceValue[]
  | { [key: string]: TraceValue };

export interface TraceEvent {
  source: string;
  action: string;
  sheetName?: string;
  at: string;
  detail?: Record<string, TraceValue>;
}

function normalizeTraceValue(value: unknown): TraceValue {
  if (value instanceof Date) {
    return value.toISOString();
  }

  if (Array.isArray(value)) {
    return value.map((item) => normalizeTraceValue(item));
  }

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, normalizeTraceValue(entry)])
    );
  }

  return normalizeScalar(value);
}

function normalizeScalar(value: unknown): SnapshotScalar {
  if (value instanceof Date) {
    return value.toISOString();
  }

  if (value === undefined) {
    return null;
  }

  if (
    value === null ||
    typeof value === "boolean" ||
    typeof value === "number" ||
    typeof value === "string"
  ) {
    return value;
  }

  return JSON.stringify(value);
}

export function normalizeTraceEvent(event: {
  source: string;
  action: string;
  sheetName?: string;
  at?: Date | string;
  detail?: Record<string, unknown>;
}): TraceEvent {
  const timestamp = event.at instanceof Date ? event.at.toISOString() : event.at ?? "";
  const normalized: TraceEvent = {
    source: event.source,
    action: event.action,
    at: timestamp
  };

  if (event.sheetName !== undefined) {
    normalized.sheetName = event.sheetName;
  }

  if (event.detail) {
    normalized.detail = Object.fromEntries(
      Object.entries(event.detail).map(([key, value]) => [key, normalizeTraceValue(value)])
    );
  }

  return normalized;
}
