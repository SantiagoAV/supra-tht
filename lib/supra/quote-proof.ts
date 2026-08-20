import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

import { ORDER_FINAL_AMOUNT } from "./quote.ts";
import { SupraServiceError } from "./types.ts";

export type QuoteProofPayload = {
  quoteId: string;
  initialCurrency: "COP";
  initialAmount: number;
  finalCurrency: "USD";
  finalAmount: number;
  finalAmountWithoutFee: number;
  expiresAt: string;
};

function signingSecret(secret = process.env.QUOTE_SIGNING_SECRET): string {
  if (!secret) {
    throw new SupraServiceError("Quote signing is not configured.");
  }

  return secret;
}

function isQuoteProofPayload(value: unknown): value is QuoteProofPayload {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }

  const payload = value as Record<string, unknown>;
  return (
    typeof payload.quoteId === "string" &&
    payload.quoteId.trim() !== "" &&
    payload.initialCurrency === "COP" &&
    typeof payload.initialAmount === "number" &&
    Number.isSafeInteger(payload.initialAmount) &&
    payload.initialAmount > 0 &&
    payload.finalCurrency === "USD" &&
    typeof payload.finalAmount === "number" &&
    Number.isSafeInteger(payload.finalAmount) &&
    payload.finalAmount > 0 &&
    typeof payload.finalAmountWithoutFee === "number" &&
    Number.isSafeInteger(payload.finalAmountWithoutFee) &&
    payload.finalAmountWithoutFee === ORDER_FINAL_AMOUNT &&
    typeof payload.expiresAt === "string" &&
    Number.isFinite(Date.parse(payload.expiresAt))
  );
}

function sign(encodedPayload: string, secret: string): string {
  return createHmac("sha256", secret).update(encodedPayload).digest("base64url");
}

export function createQuoteProof(payload: QuoteProofPayload, secret?: string): string {
  if (!isQuoteProofPayload(payload)) {
    throw new SupraServiceError("Supra returned an invalid quote response.");
  }

  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${encodedPayload}.${sign(encodedPayload, signingSecret(secret))}`;
}

export function verifyQuoteProof(
  proof: unknown,
  now = Date.now(),
  secret?: string,
): QuoteProofPayload {
  if (typeof proof !== "string") {
    throw new SupraServiceError("Quote proof is invalid.");
  }

  const [encodedPayload, receivedSignature, extra] = proof.split(".");
  if (!encodedPayload || !receivedSignature || extra) {
    throw new SupraServiceError("Quote proof is invalid.");
  }

  const expectedSignature = sign(encodedPayload, signingSecret(secret));
  const received = Buffer.from(receivedSignature);
  const expected = Buffer.from(expectedSignature);
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
    throw new SupraServiceError("Quote proof is invalid.");
  }

  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
  } catch {
    throw new SupraServiceError("Quote proof is invalid.");
  }

  if (!isQuoteProofPayload(payload) || Date.parse(payload.expiresAt) <= now) {
    throw new SupraServiceError("Quote proof is invalid.");
  }

  return payload;
}
