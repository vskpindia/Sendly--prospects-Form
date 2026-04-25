import { createHmac, randomUUID } from "node:crypto";

export interface SignedEnvelope {
  timestamp: string;
  nonce: string;
  keyId: string;
  signature: string;
  payload: unknown;
}

export async function signPrivateAppendRequest(input: {
  payload: unknown;
  secret: string;
  keyId: string;
}): Promise<SignedEnvelope> {
  const timestamp = new Date().toISOString();
  const nonce = randomUUID();
  const payloadJson = JSON.stringify(input.payload);
  const signature = createHmac("sha256", input.secret)
    .update(`${timestamp}.${nonce}.${payloadJson}`)
    .digest("hex");

  return {
    timestamp,
    nonce,
    keyId: input.keyId,
    signature,
    payload: input.payload
  };
}
