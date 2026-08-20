import assert from "node:assert/strict";
import test from "node:test";

import { GET as getBanks } from "../../app/api/banks/route.ts";
import { POST as createQuote } from "../../app/api/quote/route.ts";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function withMockedSupra(
  fetchImplementation: typeof fetch,
  run: () => Promise<void>,
): Promise<void> {
  const originalFetch = globalThis.fetch;
  const originalClientId = process.env.SUPRA_CLIENT_ID;
  const originalClientSecret = process.env.SUPRA_CLIENT_SECRET;

  globalThis.fetch = fetchImplementation;
  process.env.SUPRA_CLIENT_ID = "client-id";
  process.env.SUPRA_CLIENT_SECRET = "client-secret";

  try {
    await run();
  } finally {
    globalThis.fetch = originalFetch;
    process.env.SUPRA_CLIENT_ID = originalClientId;
    process.env.SUPRA_CLIENT_SECRET = originalClientSecret;
  }
}

test("banks route returns validated Supra bank choices", { concurrency: false }, async () => {
  await withMockedSupra(async (input) => {
    if (String(input).endsWith("/v1/auth/token")) {
      return jsonResponse({ accessToken: "single-use-token" });
    }

    return jsonResponse([{ bankCode: "001", name: "Banco Uno" }]);
  }, async () => {
    const response = await getBanks();

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      banks: [{ code: "001", name: "Banco Uno" }],
    });
  });
});

test("quote route selects the first stable-sorted operation type and returns expiry data", { concurrency: false }, async () => {
  const quoteBodies: unknown[] = [];

  await withMockedSupra(async (input, init) => {
    const url = String(input);
    if (url.endsWith("/v1/auth/token")) {
      return jsonResponse({ accessToken: "single-use-token" });
    }

    if (url.endsWith("/v1/exchange/operation-type")) {
      return jsonResponse([{ id: "10" }, { id: "2" }]);
    }

    quoteBodies.push(JSON.parse(String(init?.body)));
    return jsonResponse({
      id: "quote-1",
      exchangeConfirmationToken: "confirmation-token",
      expiresAt: "2026-08-19T12:05:00.000Z",
      initialAmount: 1_400_000,
      finalAmount: 34_900,
      exchangeRate: 4_011.46,
      transactionCost: 0,
      clientTransactionCost: 0,
    });
  }, async () => {
    const response = await createQuote();

    assert.equal(response.status, 200);
    assert.deepEqual(quoteBodies, [
      {
        initialCurrency: "COP",
        finalCurrency: "USD",
        operationTypeId: "2",
        finalAmount: 34_900,
      },
    ]);
    assert.deepEqual(await response.json(), {
      id: "quote-1",
      initialAmount: 1_400_000,
      finalAmount: 34_900,
      rate: 4_011.46,
      fees: { transactionCost: 0, clientTransactionCost: 0 },
      expiresAt: "2026-08-19T12:05:00.000Z",
    });
  });
});

test("quote route does not create a quote when operation types are unavailable", { concurrency: false }, async () => {
  let quoteWasRequested = false;

  await withMockedSupra(async (input) => {
    const url = String(input);
    if (url.endsWith("/v1/auth/token")) {
      return jsonResponse({ accessToken: "single-use-token" });
    }

    if (url.endsWith("/v1/exchange/operation-type")) {
      return jsonResponse([]);
    }

    quoteWasRequested = true;
    return jsonResponse({});
  }, async () => {
    const response = await createQuote();

    assert.equal(response.status, 503);
    assert.equal(quoteWasRequested, false);
    assert.deepEqual(await response.json(), {
      error: "Quoting is temporarily unavailable. Please try again.",
    });
  });
});
