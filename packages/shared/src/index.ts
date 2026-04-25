export const WORKSPACE_NAME = "sendly-public-intake";
export {
  sanitizeSpreadsheetText,
  submissionSchema,
  type SubmissionPayload
} from "./submission-schema";
export {
  buildHouseholdKey,
  normalizeAddress,
  normalizeEmail,
  normalizePhone,
  type HouseholdKeyInput
} from "./normalize";
export {
  evaluateSubmissionPolicy,
  type ProspectMatchRecord,
  type SubmissionPolicyInput,
  type SubmissionPolicyResult
} from "./submission-policy";
export {
  fraudSignalSchema,
  type FraudChallengeProvider,
  type FraudSignal
} from "./fraud-contract";
export {
  privateWriterRequestSchema,
  privateWriterResponseSchema,
  type ConfirmationStatus,
  type PrivateWriterProspectFields,
  type PrivateWriterRequest,
  type PrivateWriterResponse,
  type PrivateWriterStatus
} from "./private-writer-contract";
