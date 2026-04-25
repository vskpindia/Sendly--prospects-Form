export interface ProspectMatchRecord {
  normalizedEmail?: string;
  normalizedPhone?: string;
  normalizedAddress?: string;
  householdKey?: string;
  receivedAt: string;
}

export interface SubmissionPolicyInput {
  existingProspects: ProspectMatchRecord[];
  incoming: ProspectMatchRecord;
  throttleHours: number;
}

export interface SubmissionPolicyResult {
  status: "Accepted" | "Duplicate" | "Throttled";
  sendConfirmation: boolean;
}

function hoursBetween(older: string, newer: string): number {
  return (
    (new Date(newer).getTime() - new Date(older).getTime()) / (1000 * 60 * 60)
  );
}

function matches(existing: ProspectMatchRecord, incoming: ProspectMatchRecord): boolean {
  return (
    (!!incoming.normalizedEmail &&
      incoming.normalizedEmail === existing.normalizedEmail) ||
    (!!incoming.normalizedPhone &&
      incoming.normalizedPhone === existing.normalizedPhone) ||
    (!!incoming.normalizedAddress &&
      incoming.normalizedAddress === existing.normalizedAddress) ||
    (!!incoming.householdKey && incoming.householdKey === existing.householdKey)
  );
}

export function evaluateSubmissionPolicy(
  input: SubmissionPolicyInput
): SubmissionPolicyResult {
  const duplicate = input.existingProspects.find((existing) =>
    matches(existing, input.incoming)
  );

  if (!duplicate) {
    return { status: "Accepted", sendConfirmation: true };
  }

  const withinThrottleWindow =
    hoursBetween(duplicate.receivedAt, input.incoming.receivedAt) <=
    input.throttleHours;

  if (withinThrottleWindow) {
    return { status: "Throttled", sendConfirmation: false };
  }

  return { status: "Duplicate", sendConfirmation: false };
}
