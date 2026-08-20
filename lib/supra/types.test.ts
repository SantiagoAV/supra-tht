import assert from "node:assert/strict";
import test from "node:test";

import {
  parseAccessToken,
  parseBalances,
  parseBanks,
  parseCreatedPayin,
  parseOperationTypes,
  parsePayinStatus,
  parseQuote,
  SupraServiceError,
} from "./types.ts";

const validQuote = {
  id: "quote-1",
  expiresAt: "2099-08-19T12:05:00.000Z",
  initialAmount: 140_000_000,
  finalAmount: 35_900,
  finalAmountWithoutFee: 34_900,
  exchangeRate: 4_011.46,
  transactionCost: 1_000,
};

test("runtime validators accept the Supra fields used by the portal", () => {
  assert.equal(parseAccessToken({ token: "token-1" }), "token-1");
  assert.deepEqual(parseOperationTypes({ "operation-2": "Debt", "operation-1": "Exports" }), [
    { id: "operation-2" },
    { id: "operation-1" },
  ]);
  assert.deepEqual(parseOperationTypes([{ id: 1 }]), [{ id: "1" }]);
  assert.deepEqual(parseBanks([{ bankCode: "001", bankName: "Banco Uno" }]), [
    { code: "001", name: "Banco Uno" },
  ]);
  assert.deepEqual(parseQuote(validQuote), {
    id: "quote-1",
    expiresAt: "2099-08-19T12:05:00.000Z",
    initialAmount: 140_000_000,
    finalAmount: 35_900,
    finalAmountWithoutFee: 34_900,
    rate: 4_011.46,
    fees: { transactionCost: 1_000 },
  });
  assert.deepEqual(
    parseCreatedPayin({ id: "payin-1", paymentLink: "https://payments.example/pay", status: "PENDING" }),
    { id: "payin-1", paymentLink: "https://payments.example/pay", status: "PENDING" },
  );
  assert.deepEqual(parsePayinStatus({ status: "PENDING" }), { status: "PENDING" });
  assert.deepEqual(parseBalances([{ currency: "usd", amount: 349 }]), [
    { currency: "usd", amount: 349 },
  ]);
});

test("runtime validators reject incomplete or malformed Supra responses", () => {
  const invalidResponses = [
    () => parseAccessToken({ accessToken: "token-1" }),
    () => parseOperationTypes({ data: [{ name: "Missing ID" }] }),
    () => parseBanks([{ bankCode: "001" }]),
    () => parseQuote({ ...validQuote, initialAmount: "1400000" }),
    () => parseCreatedPayin({ id: "payin-1", status: "PENDING" }),
    () => parsePayinStatus({ id: "payin-1" }),
    () => parseBalances([{ currency: "usd", amount: "349" }]),
  ];

  for (const parseResponse of invalidResponses) {
    assert.throws(parseResponse, SupraServiceError);
  }
});
