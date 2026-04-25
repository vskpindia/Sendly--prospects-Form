export interface HouseholdKeyInput {
  normalizedAddress: string;
  normalizedPhone?: string;
  normalizedEmail?: string;
}

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function normalizePhone(value: string): string {
  const digits = value.replace(/[^\d]/g, "");
  if (!digits) {
    return "";
  }

  if (digits.length === 10) {
    return `+1${digits}`;
  }

  return `+${digits}`;
}

export function normalizeAddress(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function buildHouseholdKey(input: HouseholdKeyInput): string {
  const parts = [input.normalizedAddress];

  if (input.normalizedPhone) {
    parts.push(input.normalizedPhone);
  } else if (input.normalizedEmail) {
    parts.push(input.normalizedEmail);
  }

  return parts.filter(Boolean).join("|");
}
