import { google } from "googleapis";
import type { PublicConfig, PublicConfigProvider } from "./public-config-provider";

function getAdminSheetConfig() {
  const sheetId = process.env.SENDLY_ADMIN_SHEET_ID;
  const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const privateKey = process.env.GOOGLE_SERVICE_ACCOUNT_KEY?.replace(
    /\\n/g,
    "\n"
  );

  if (!sheetId || !clientEmail || !privateKey) {
    throw new Error(
      "Missing Google Sheets admin config. Set SENDLY_ADMIN_SHEET_ID, GOOGLE_SERVICE_ACCOUNT_EMAIL, and GOOGLE_SERVICE_ACCOUNT_KEY."
    );
  }

  return { sheetId, clientEmail, privateKey };
}

function getSheetsClient() {
  const { clientEmail, privateKey } = getAdminSheetConfig();

  const auth = new google.auth.JWT({
    email: clientEmail,
    key: privateKey,
    scopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"]
  });

  return google.sheets({ version: "v4", auth });
}

/**
 * Reads public config from the admin workbook's "Public Config" tab.
 *
 * Expected sheet layout (key-value pairs):
 *   Column A = Key name (e.g. "Company Name", "Form Intro")
 *   Column B = Value
 *
 * The provider caches the result after the first successful fetch
 * since public config does not change during a request lifecycle.
 */
export class GoogleSheetsPublicConfigProvider implements PublicConfigProvider {
  private readonly sheetName = "Public Config";
  private cachedConfig: PublicConfig | null = null;

  async getPublicConfig(): Promise<PublicConfig> {
    if (this.cachedConfig) {
      return this.cachedConfig;
    }

    const sheets = getSheetsClient();
    const { sheetId } = getAdminSheetConfig();

    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: sheetId,
      range: `${this.sheetName}!A:B`
    });

    const rows = response.data.values ?? [];
    const configMap = new Map<string, string>();

    for (const row of rows) {
      const key = (row[0] ?? "").toString().trim().toLowerCase();
      const value = (row[1] ?? "").toString().trim();
      if (key) {
        configMap.set(key, value);
      }
    }

    this.cachedConfig = {
      companyName: configMap.get("company name") ?? "Sendly Referral",
      formIntro:
        configMap.get("form intro") ??
        "Tell us about your project and we will route it."
    };

    return this.cachedConfig;
  }
}
