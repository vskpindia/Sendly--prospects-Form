export interface PublicRuntimeConfig {
  allowedOrigins: string[];
  maxPayloadBytes: number;
  maxRequestsPerClient: number;
  signingKeyId: string;
  signingSecret: string;
  appsScriptUrl: string;
}

const DEFAULT_ALLOWED_ORIGINS = [
  "https://preview.sendly.test",
  "http://localhost:3000",
  "http://127.0.0.1:3000"
];

function parseList(value: string | undefined, fallback: string[]): string[] {
  const parsed = value
    ?.split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);

  return parsed && parsed.length > 0 ? parsed : fallback;
}

function parseInteger(value: string | undefined, fallback: number): number {
  if (!value) {
    return fallback;
  }

  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function readEnv(name: string): string | undefined {
  const value = process.env[name];
  return value && value.trim() ? value : undefined;
}

export function getPublicRuntimeConfig(): PublicRuntimeConfig {
  const signingSecret = readEnv("SENDLY_SIGNING_SECRET");
  if (process.env.NODE_ENV !== "test" && !signingSecret) {
    throw new Error("SENDLY_SIGNING_SECRET is required outside test mode.");
  }

  const explicitOrigins = parseList(
    readEnv("SENDLY_ALLOWED_ORIGINS"),
    DEFAULT_ALLOWED_ORIGINS
  );

  const parsedOrigins = new Set(explicitOrigins);
  if (process.env.VERCEL_URL) {
    parsedOrigins.add(`https://${process.env.VERCEL_URL}`);
  }
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    parsedOrigins.add(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`);
  }

  return {
    allowedOrigins: Array.from(parsedOrigins),
    maxPayloadBytes: parseInteger(readEnv("SENDLY_MAX_PAYLOAD_BYTES"), 50_000),
    maxRequestsPerClient: parseInteger(
      readEnv("SENDLY_MAX_REQUESTS_PER_CLIENT"),
      3
    ),
    signingKeyId: readEnv("SENDLY_SIGNING_KEY_ID") ?? "current",
    signingSecret: signingSecret ?? "test-secret",
    appsScriptUrl: readEnv("SENDLY_APPS_SCRIPT_URL") ?? ""
  };
}
