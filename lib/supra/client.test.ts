import assert from "node:assert/strict";
import test from "node:test";

import { SupraClient } from "./client.ts";
import { SupraServiceError } from "./types.ts";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("obtains a fresh token for every Supra API request", async () => {
  const calls: Array<{ url: string; headers: Headers }> = [];
  let tokenCalls = 0;

  const client = new SupraClient({
    baseUrl: "https://supra.example",
    clientId: "client-id",
    clientSecret: "client-secret",
    fetchImplementation: async (input, init) => {
      const url = String(input);
      calls.push({ url, headers: new Headers(init?.headers) });

      if (url.endsWith("/v1/auth/token")) {
        tokenCalls += 1;
        return jsonResponse({ accessToken: `token-${tokenCalls}` });
      }

      return jsonResponse([{ id: tokenCalls }]);
    },
  });

  await client.getOperationTypes();
  await client.getOperationTypes();

  assert.equal(tokenCalls, 2);
  assert.equal(calls[0].headers.get("X-API-TYPE"), "public");
  assert.equal(calls[1].headers.get("authorization"), "Bearer token-1");
  assert.equal(calls[3].headers.get("authorization"), "Bearer token-2");
});

test("uses the documented token payload and hides failed service responses", async () => {
  const client = new SupraClient({
    baseUrl: "https://supra.example",
    clientId: "client-id",
    clientSecret: "client-secret",
    fetchImplementation: async (input) => {
      if (String(input).endsWith("/v1/auth/token")) {
        return jsonResponse({ accessToken: "single-use-token" });
      }

      return jsonResponse({ unexpected: true });
    },
  });

  await assert.rejects(client.getBanks(), SupraServiceError);
});

test("does not call Supra without server-side credentials", async () => {
  const client = new SupraClient({
    fetchImplementation: async () => {
      throw new Error("fetch must not be called");
    },
  });

  await assert.rejects(client.getBanks(), SupraServiceError);
});
