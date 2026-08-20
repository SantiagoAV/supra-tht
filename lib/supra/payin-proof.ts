import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import { SupraServiceError } from "./types.ts";

export type PayinProofPayload = {
  payinId: string;
};

function signingSecret(secret = process.env.PROOF_SIGNING_SECRET): string {
  if (!secret) {
    throw new SupraServiceError("Payin signing is not configured.");
  }

  return secret;
}

function isPayinProofPayload(value: unknown): value is PayinProofPayload {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    typeof (value as Record<string, unknown>).payinId === "string" &&
    (value as Record<string, string>).payinId.trim() !== ""
  );
}

function sign(encodedPayload: string, secret: string): string {
  return createHmac("sha256", secret).update(`payin-status.${encodedPayload}`).digest("base64url");
}

export function createPayinProof(payload: PayinProofPayload, secret?: string): string {
  if (!isPayinProofPayload(payload)) {
    throw new SupraServiceError("Supra returned an invalid Payin response.");
  }

  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${encodedPayload}.${sign(encodedPayload, signingSecret(secret))}`;
}

export function verifyPayinProof(proof: unknown, secret?: string): PayinProofPayload {
  if (typeof proof !== "string") {
    throw new SupraServiceError("Payin proof is invalid.");
  }

  const [encodedPayload, receivedSignature, extra] = proof.split(".");
  if (!encodedPayload || !receivedSignature || extra) {
    throw new SupraServiceError("Payin proof is invalid.");
  }

  const expectedSignature = sign(encodedPayload, signingSecret(secret));
  const received = Buffer.from(receivedSignature);
  const expected = Buffer.from(expectedSignature);
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
    throw new SupraServiceError("Payin proof is invalid.");
  }

  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
  } catch {
    throw new SupraServiceError("Payin proof is invalid.");
  }

  if (!isPayinProofPayload(payload)) {
    throw new SupraServiceError("Payin proof is invalid.");
  }

  return payload;
}
