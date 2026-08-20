import assert from "node:assert/strict";
import test from "node:test";

import { selectOperationType } from "./quote.ts";
import { SupraServiceError } from "./types.ts";

test("selectOperationType sorts stable identifiers deterministically", () => {
  const selected = selectOperationType([{ id: "10" }, { id: "2" }, { id: "7" }]);

  assert.equal(selected.id, "2");
});

test("selectOperationType rejects an empty operation-type collection", () => {
  assert.throws(() => selectOperationType([]), SupraServiceError);
});
