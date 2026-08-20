import assert from "node:assert/strict";
import test from "node:test";

import { createPayinProof, verifyPayinProof } from "./payin-proof.ts";
import { SupraServiceError } from "./types.ts";

const secret = "test-payin-signing-secret";

test("verifies an unmodified Payin proof", () => {
  const payload = { payinId: "payin-1" };
  const proof = createPayinProof(payload, secret);

  assert.deepEqual(verifyPayinProof(proof, secret), payload);
});

test("rejects a modified Payin proof", () => {
  const proof = createPayinProof({ payinId: "payin-1" }, secret);

  assert.throws(() => verifyPayinProof(`${proof.slice(0, -1)}x`, secret), SupraServiceError);
});
