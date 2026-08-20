import assert from "node:assert/strict";
import test from "node:test";

import { quoteHasExpired, quoteTimeRemaining } from "./quote-expiry.ts";

test("calculates quote validity and expiry", () => {
  const expiry = "2026-08-19T12:05:00.000Z";

  assert.equal(quoteTimeRemaining(expiry, Date.parse("2026-08-19T12:04:00.000Z")), 60_000);
  assert.equal(quoteHasExpired(expiry, Date.parse("2026-08-19T12:04:59.999Z")), false);
  assert.equal(quoteHasExpired(expiry, Date.parse(expiry)), true);
});

test("treats an invalid expiry as expired", () => {
  assert.equal(quoteTimeRemaining("not-a-date", Date.now()), 0);
  assert.equal(quoteHasExpired("not-a-date", Date.now()), true);
});
