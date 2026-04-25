import { google } from "googleapis";

const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL ?? "";
const rawKey = process.env.GOOGLE_SERVICE_ACCOUNT_KEY ?? "";

// Strip surrounding quotes if the env file double-wrapped them
const key = rawKey.replace(/^"|"$/g, "");

console.log("Email:", email);
console.log("Key length:", key.length);
console.log("Key starts with BEGIN:", key.startsWith("-----BEGIN"));
console.log("Key ends with END:", key.trimEnd().endsWith("-----"));
console.log("Sheet ID:", process.env.SENDLY_SHEET_ID);

const auth = new google.auth.JWT({
  email,
  key,
  scopes: ["https://www.googleapis.com/auth/spreadsheets"]
});

try {
  const token = await auth.authorize();
  console.log("\n✓ Authentication successful! Token type:", token.token_type);
} catch (err: unknown) {
  const message = err instanceof Error ? err.message : String(err);
  console.error("\n✗ Authentication failed:", message);
  process.exit(1);
}
