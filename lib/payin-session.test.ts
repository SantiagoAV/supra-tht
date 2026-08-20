import assert from "node:assert/strict";
import test from "node:test";

import { PAYIN_STORAGE_KEY, readStoredPayinProof } from "./payin-session.ts";

test("reads a stored Payin proof", () => {
  assert.equal(
    readStoredPayinProof({ getItem: (key) => (key === PAYIN_STORAGE_KEY ? "proof-1" : null) }),
    "proof-1",
  );
});

test("treats missing and blank Payin proofs as unavailable", () => {
  assert.equal(readStoredPayinProof({ getItem: () => null }), null);
  assert.equal(readStoredPayinProof({ getItem: () => "   " }), null);
});
