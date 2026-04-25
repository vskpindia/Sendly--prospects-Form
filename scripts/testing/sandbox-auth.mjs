/**
 * One-time OAuth2 authorization for the sandbox runner.
 * Run this once to get a refresh token with the right scopes.
 * The token is saved to ~/.clasprc.json alongside the existing clasp tokens.
 */

import { createServer } from "node:http";
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const SCOPES = [
  "https://www.googleapis.com/auth/spreadsheets",
  "https://www.googleapis.com/auth/drive",
  "https://www.googleapis.com/auth/script.external_request",
  "https://www.googleapis.com/auth/script.scriptapp",
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/script.send_mail",
  "https://www.googleapis.com/auth/userinfo.email",
  "https://www.googleapis.com/auth/script.projects",
  "https://www.googleapis.com/auth/script.deployments"
];

const credsPath = resolve(process.argv[2] ?? "creds_json.json");
const raw = JSON.parse(readFileSync(credsPath, "utf8"));
const creds = raw.installed ?? raw.web;

async function main() {
  const port = await findOpenPort();
  const redirectUri = `http://localhost:${port}`;

  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", creds.client_id);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", SCOPES.join(" "));
  authUrl.searchParams.set("access_type", "offline");
  authUrl.searchParams.set("prompt", "consent");

  console.log(`\nAuthorize by visiting this URL:\n\n${authUrl.toString()}\n`);

  const code = await waitForCode(port);

  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: creds.client_id,
      client_secret: creds.client_secret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code"
    })
  });

  if (!tokenResponse.ok) {
    throw new Error(`Token exchange failed: ${await tokenResponse.text()}`);
  }

  const tokens = await tokenResponse.json();

  // Save to ~/.clasprc.json under a "sandbox" key
  const rcPath = join(homedir(), ".clasprc.json");
  const rc = JSON.parse(readFileSync(rcPath, "utf8"));
  rc.tokens = rc.tokens ?? {};
  rc.tokens.sandbox = {
    client_id: creds.client_id,
    client_secret: creds.client_secret,
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token,
    scope: SCOPES.join(" "),
    token_type: tokens.token_type,
    expiry_date: Date.now() + tokens.expires_in * 1000
  };
  writeFileSync(rcPath, JSON.stringify(rc, null, 2), "utf8");

  console.log("Sandbox token saved to ~/.clasprc.json (tokens.sandbox)");
  console.log("You can now run live scenarios.");
}

function findOpenPort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.listen(0, () => {
      const port = server.address().port;
      server.close(() => resolve(port));
    });
    server.on("error", reject);
  });
}

function waitForCode(port) {
  return new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      const url = new URL(req.url, `http://localhost:${port}`);
      const code = url.searchParams.get("code");
      const error = url.searchParams.get("error");

      if (error) {
        res.writeHead(400, { "Content-Type": "text/plain" });
        res.end(`Authorization error: ${error}`);
        server.close();
        reject(new Error(`Authorization denied: ${error}`));
        return;
      }

      if (code) {
        res.writeHead(200, { "Content-Type": "text/html" });
        res.end("<h2>Authorization successful!</h2><p>You can close this tab.</p>");
        server.close();
        resolve(code);
        return;
      }

      res.writeHead(400, { "Content-Type": "text/plain" });
      res.end("No code received");
    });

    server.listen(port);
    server.on("error", reject);
  });
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
