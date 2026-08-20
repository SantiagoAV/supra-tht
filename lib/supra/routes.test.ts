import assert from "node:assert/strict";
import test from "node:test";

import { GET as getBanks } from "../../app/api/banks/route.ts";
import { POST as getPaymentStatus } from "../../app/api/payment-status/route.ts";
import { POST as createPayin } from "../../app/api/payin/route.ts";
import { POST as createQuote } from "../../app/api/quote/route.ts";
import { createQuoteProof, verifyQuoteProof } from "./quote-proof.ts";
import { createPayinProof, verifyPayinProof } from "./payin-proof.ts";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function paymentStatusRequest(statusProof: string): Request {
  return new Request("https://portal.example/api/payment-status", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ statusProof }),
  });
}

async function withMockedSupra(
  fetchImplementation: typeof fetch,
  run: () => Promise<void>,
): Promise<void> {
  const originalFetch = globalThis.fetch;
  const originalClientId = process.env.SUPRA_CLIENT_ID;
  const originalClientSecret = process.env.SUPRA_CLIENT_SECRET;
  const originalProofSigningSecret = process.env.PROOF_SIGNING_SECRET;

  globalThis.fetch = fetchImplementation;
  process.env.SUPRA_CLIENT_ID = "client-id";
  process.env.SUPRA_CLIENT_SECRET = "client-secret";
  process.env.PROOF_SIGNING_SECRET = "proof-signing-secret";

  try {
    await run();
  } finally {
    globalThis.fetch = originalFetch;
    process.env.SUPRA_CLIENT_ID = originalClientId;
    process.env.SUPRA_CLIENT_SECRET = originalClientSecret;
    process.env.PROOF_SIGNING_SECRET = originalProofSigningSecret;
  }
}

test("banks route returns validated Supra bank choices", { concurrency: false }, async () => {
  await withMockedSupra(async (input) => {
    if (String(input).endsWith("/v1/auth/token")) {
      return jsonResponse({ token: "single-use-token" });
    }

    return jsonResponse([{ bankCode: "001", bankName: "Banco Uno" }]);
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
      return jsonResponse({ token: "single-use-token" });
    }

    if (url.endsWith("/v1/exchange/operation-type")) {
      return jsonResponse({
        "84205806-6382-439c-8f5f-8c0f00df4758": "External debt",
        "7220865e-acbb-487b-b315-98e14c6a1043": "Export advances",
      });
    }

    quoteBodies.push(JSON.parse(String(init?.body)));
    return jsonResponse({
      id: "quote-1",
      expiresAt: "2026-08-19T12:05:00.000Z",
      initialAmount: 140_000_000,
      finalAmount: 35_900,
      finalAmountWithoutFee: 34_900,
      exchangeRate: 4_011.46,
      transactionCost: 0,
    });
  }, async () => {
    const response = await createQuote();

    assert.equal(response.status, 200);
    assert.deepEqual(quoteBodies, [
      {
        initialCurrency: "COP",
        finalCurrency: "USD",
        operationTypeId: "7220865e-acbb-487b-b315-98e14c6a1043",
        finalAmount: 34_900,
      },
    ]);
    const payload = await response.json();
    assert.deepEqual(
      {
        id: payload.id,
        initialAmount: payload.initialAmount,
        finalAmount: payload.finalAmount,
        finalAmountWithoutFee: payload.finalAmountWithoutFee,
        rate: payload.rate,
        fees: payload.fees,
        expiresAt: payload.expiresAt,
      },
      {
      id: "quote-1",
      initialAmount: 140_000_000,
      finalAmount: 35_900,
      finalAmountWithoutFee: 34_900,
      rate: 4_011.46,
      fees: { transactionCost: 0 },
      expiresAt: "2026-08-19T12:05:00.000Z",
      },
    );
    assert.equal(typeof payload.quoteProof, "string");
    assert.deepEqual(
      verifyQuoteProof(payload.quoteProof, Date.parse("2026-08-19T12:00:00.000Z")),
      {
        quoteId: "quote-1",
        initialCurrency: "COP",
        initialAmount: 140_000_000,
        finalCurrency: "USD",
        finalAmount: 35_900,
        finalAmountWithoutFee: 34_900,
        expiresAt: "2026-08-19T12:05:00.000Z",
      },
    );
  });
});

test("quote route does not create a quote when operation types are unavailable", { concurrency: false }, async () => {
  let quoteWasRequested = false;

  await withMockedSupra(async (input) => {
    const url = String(input);
    if (url.endsWith("/v1/auth/token")) {
      return jsonResponse({ token: "single-use-token" });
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

test("Payin route maps payer details and a quote to Supra's payment request", { concurrency: false }, async () => {
  const payinBodies: unknown[] = [];

  await withMockedSupra(async (input, init) => {
    if (String(input).endsWith("/v1/auth/token")) {
      return jsonResponse({ token: "single-use-token" });
    }

    payinBodies.push(JSON.parse(String(init?.body)));
    return jsonResponse({
      id: "payin-1",
      paymentLink: "https://payments.supra.example/pay/payin-1",
      status: "PENDING",
    });
  }, async () => {
    const response = await createPayin(
      new Request("https://portal.example/api/payin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          quoteProof: createQuoteProof({
            quoteId: "quote-1",
            initialCurrency: "COP",
            initialAmount: 140_000_000,
            finalCurrency: "USD",
            finalAmount: 35_900,
            finalAmountWithoutFee: 34_900,
            expiresAt: "2099-08-19T12:05:00.000Z",
          }),
          amount: 1,
          quoteId: "modified-quote-id",
          bankCode: "001",
          firstName: "Ada",
          lastName: "Lovelace",
          email: "ada@example.com",
          phone: "3120000000",
          documentType: "CC",
          documentNumber: "123456",
        }),
      }),
    );

    assert.equal(response.status, 200);
    assert.deepEqual(payinBodies, [
      {
        currency: "COP",
        amount: 140_000_000,
        documentType: "CC",
        document: "123456",
        email: "ada@example.com",
        cellPhone: "+573120000000",
        fullName: "Ada Lovelace",
        description: "USD 349.00 purchase",
        redirectUrl: "https://portal.example/payment-return",
        bankCode: "001",
        quoteId: "quote-1",
      },
    ]);
    const payload = await response.json();
    assert.equal(payload.paymentLink, "https://payments.supra.example/pay/payin-1");
    assert.deepEqual(verifyPayinProof(payload.statusProof), { payinId: "payin-1" });
  });
});

test("Payin route rejects a modified quote proof without calling Supra", { concurrency: false }, async () => {
  let calledSupra = false;

  await withMockedSupra(async () => {
    calledSupra = true;
    return jsonResponse({});
  }, async () => {
    const validProof = createQuoteProof({
      quoteId: "quote-1",
      initialCurrency: "COP",
      initialAmount: 140_000_000,
      finalCurrency: "USD",
      finalAmount: 35_900,
      finalAmountWithoutFee: 34_900,
      expiresAt: "2099-08-19T12:05:00.000Z",
    });
    const response = await createPayin(
      new Request("https://portal.example/api/payin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          quoteProof: `${validProof.slice(0, -1)}x`,
          bankCode: "001",
          firstName: "Ada",
          lastName: "Lovelace",
          email: "ada@example.com",
          phone: "3120000000",
          documentType: "CC",
          documentNumber: "123456",
        }),
      }),
    );

    assert.equal(response.status, 400);
    assert.equal(calledSupra, false);
    assert.deepEqual(await response.json(), {
      error: "This quote is invalid or expired. Get a new quote before paying.",
    });
  });
});

test("Payin route rejects incomplete payer details without calling Supra", { concurrency: false }, async () => {
  let calledSupra = false;

  await withMockedSupra(async () => {
    calledSupra = true;
    return jsonResponse({});
  }, async () => {
    const response = await createPayin(
      new Request("https://portal.example/api/payin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      }),
    );

    assert.equal(response.status, 400);
    assert.equal(calledSupra, false);
    assert.deepEqual(await response.json(), {
      error: "Enter valid payer details before continuing.",
    });
  });
});

test("payment-status returns only the Payin status until it is PAID", { concurrency: false }, async () => {
  const requestedUrls: string[] = [];

  await withMockedSupra(async (input) => {
    const url = String(input);
    requestedUrls.push(url);

    if (url.endsWith("/v1/auth/token")) {
      return jsonResponse({ token: "single-use-token" });
    }

    return jsonResponse({ status: "PENDING" });
  }, async () => {
    const response = await getPaymentStatus(paymentStatusRequest(createPayinProof({ payinId: "payin-1" })));

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: "PENDING" });
    assert.equal(requestedUrls.some((url) => url.endsWith("/v1/payout/user/balances")), false);
  });
});

test("payment-status returns the USD balance only after Payin is PAID", { concurrency: false }, async () => {
  let tokenNumber = 0;

  await withMockedSupra(async (input) => {
    const url = String(input);
    if (url.endsWith("/v1/auth/token")) {
      tokenNumber += 1;
      return jsonResponse({ token: `single-use-token-${tokenNumber}` });
    }

    if (url.endsWith("/v1/payin/payment/payin-1")) {
      return jsonResponse({ status: "PAID" });
    }

    return jsonResponse([
      { currency: "cop", amount: 1_000_000 },
      { currency: "usd", amount: 349 },
    ]);
  }, async () => {
    const response = await getPaymentStatus(paymentStatusRequest(createPayinProof({ payinId: "payin-1" })));

    assert.equal(response.status, 200);
    assert.equal(tokenNumber, 2);
    assert.deepEqual(await response.json(), {
      status: "PAID",
      balance: { currency: "USD", amount: 349 },
    });
  });
});

test("payment-status confirms PAID when the USD balance is unavailable", { concurrency: false }, async () => {
  await withMockedSupra(async (input) => {
    const url = String(input);
    if (url.endsWith("/v1/auth/token")) {
      return jsonResponse({ token: "single-use-token" });
    }

    if (url.endsWith("/v1/payin/payment/payin-1")) {
      return jsonResponse({ status: "PAID" });
    }

    return jsonResponse([{ currency: "cop", amount: 1_000_000 }]);
  }, async () => {
    const response = await getPaymentStatus(paymentStatusRequest(createPayinProof({ payinId: "payin-1" })));

    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: "PAID", balance: null });
  });
});

test("payment-status rejects modified proofs and raw Payin IDs without calling Supra", { concurrency: false }, async () => {
  let calledSupra = false;

  await withMockedSupra(async () => {
    calledSupra = true;
    return jsonResponse({});
  }, async () => {
    const proof = createPayinProof({ payinId: "payin-1" });
    const modifiedProofResponse = await getPaymentStatus(paymentStatusRequest(`${proof.slice(0, -1)}x`));
    const rawIdResponse = await getPaymentStatus(
      new Request("https://portal.example/api/payment-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payinId: "payin-1" }),
      }),
    );

    assert.equal(modifiedProofResponse.status, 400);
    assert.equal(rawIdResponse.status, 400);
    assert.equal(calledSupra, false);
  });
});
