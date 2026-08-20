# Supra Collections Portal

A focused Next.js take-home project for collecting a fixed **USD 349.00** order in Colombian pesos (COP). It creates a Supra Payin tied to a COP-to-USD FX quote, then verifies payment after the payer returns from Supra.

## Flow

1. Load active COP payment banks from Supra.
2. Request or refresh a COP-to-USD quote for the fixed USD order.
3. Collect payer details and a selected bank.
4. Create a Payin from the server-verified, signed quote proof.
5. Store a signed status proof in `sessionStorage` and redirect the browser to Supra's payment link.
6. On return, verify the Payin status through the server.
7. Only when Supra reports `PAID`, fetch and show the USD balance.

The browser redirect is only a trigger to verify the payment. `PAID` from Supra is the authoritative success signal.

## Setup

Node.js 20.9 or later is required. The test suite uses Node's built-in TypeScript test runner.

```bash
cp .env.example .env.local
npm install
npm run dev
```

Open `http://localhost:3000`.

Required server-only environment variables:

```dotenv
SUPRA_CLIENT_ID=
SUPRA_CLIENT_SECRET=
PROOF_SIGNING_SECRET=
```

`SUPRA_API_BASE_URL` defaults to the staging URL in `.env.example` and may be changed for another Supra environment. Never expose the client secret or signing secret to browser code.

## Verification

```bash
npm test
npm run test:browser
npm run lint
npm run build
git diff --check
```

Browser tests mock the portal's API routes. Unit and route tests use fake credentials and mocked Supra responses.

## Architecture and trust boundaries

- `lib/supra/client.ts` is the only Supra HTTP client. It obtains a fresh single-use access token for every Supra request and runtime-validates the fields the portal consumes.
- Quote creation uses a deterministic operation type selected from Supra's returned collection. It has no dependency on payer data or bank availability.
- The quote proof binds the quote ID, COP source amount, currencies, USD amounts, and expiry. The Payin route derives its request from that proof rather than from browser-provided amounts or quote IDs.
- After Payin creation, the server returns a signed status proof. The browser stores that proof, not a trusted Payin ID; the status route verifies it before retrieving the Payin.
- The status endpoint has a deliberately narrower validator than Payin creation: it only requires the status it uses, not a payment link.

## Amount semantics

Supra quote request and response amounts used here are integer factor-100 minor units:

- `34900` is the fixed requested USD 349.00 order amount.
- Returned `finalAmountWithoutFee` must equal `34900`; it represents the fixed order amount before fees.
- Returned `finalAmount` is fee-inclusive and can be greater than `34900`.
- The signed COP `initialAmount` is passed unchanged to Payin.

The project intentionally does not call `/v2/exchange/convert`: the completed Payin performs the associated FX operation.

## Assumptions and deliberate omissions

- The flow is COP to USD, with the first stable-sorted operation type Supra returns.
- Supra's sandbox has returned `bankName`/`bankCode` for banks, UUID-keyed operation types, and optional `clientTransactionCost`; validators reflect only the fields this portal uses. Payin status retrieval deliberately depends only on `status`, so it does not rely on a payment-link field that is not needed after creation.
- The local redirect URL is derived from the inbound request. A production deployment should use a trusted configured application base URL instead.
- There is no database, webhook handler, queue, or persistent idempotency layer. They are unnecessary for this scoped take-home flow, but production systems would normally address idempotency, webhook reconciliation, observability, and trusted public URL configuration.
