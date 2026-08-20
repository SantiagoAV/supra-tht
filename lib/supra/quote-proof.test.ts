import assert from "node:assert/strict";
import test from "node:test";

import { ORDER_FINAL_AMOUNT } from "./quote.ts";
import { createQuoteProof, verifyQuoteProof } from "./quote-proof.ts";
import { SupraServiceError } from "./types.ts";

const secret = "test-quote-signing-secret";
const payload = {
  quoteId: "quote-1",
  initialCurrency: "COP" as const,
  initialAmount: 140_000_000,
  finalCurrency: "USD" as const,
  finalAmount: ORDER_FINAL_AMOUNT + 1_000,
  finalAmountWithoutFee: ORDER_FINAL_AMOUNT,
  expiresAt: "2026-08-19T12:05:00.000Z",
};

test("verifies an unmodified quote proof", () => {
  const proof = createQuoteProof(payload, secret);

  assert.deepEqual(verifyQuoteProof(proof, Date.parse("2026-08-19T12:00:00.000Z"), secret), payload);
});

test("rejects tampered and expired quote proofs", () => {
  const proof = createQuoteProof(payload, secret);
  const tampered = `${proof.slice(0, -1)}x`;

  assert.throws(
    () => verifyQuoteProof(tampered, Date.parse("2026-08-19T12:00:00.000Z"), secret),
    SupraServiceError,
  );
  assert.throws(
    () => verifyQuoteProof(proof, Date.parse("2026-08-19T12:05:00.000Z"), secret),
    SupraServiceError,
  );
});

test("rejects a proof for a different fee-exclusive order amount", () => {
  assert.throws(
    () => createQuoteProof({ ...payload, finalAmountWithoutFee: ORDER_FINAL_AMOUNT + 1 }, secret),
    SupraServiceError,
  );
});
