import { SupraClient, type PayinRequest } from "../../../lib/supra/client.ts";
import { createPayinProof } from "../../../lib/supra/payin-proof.ts";
import { type QuoteProofPayload, verifyQuoteProof } from "../../../lib/supra/quote-proof.ts";

type PayerInput = {
  quoteProof: string;
  bankCode: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  documentType: PayinRequest["documentType"];
  documentNumber: string;
};

const documentTypes = new Set<PayinRequest["documentType"]>(["CC", "NIT", "CE", "PA"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requiredString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function parsePayerInput(value: unknown): PayerInput | null {
  if (!isRecord(value)) {
    return null;
  }

  const quoteProof = requiredString(value.quoteProof);
  const bankCode = requiredString(value.bankCode);
  const firstName = requiredString(value.firstName);
  const lastName = requiredString(value.lastName);
  const email = requiredString(value.email);
  const phone = requiredString(value.phone);
  const documentType = requiredString(value.documentType);
  const documentNumber = requiredString(value.documentNumber);

  if (
    !quoteProof ||
    !bankCode ||
    !firstName ||
    !lastName ||
    !email ||
    !/^\S+@\S+\.\S+$/.test(email) ||
    !phone ||
    !/^\d{10}$/.test(phone) ||
    !documentType ||
    !documentTypes.has(documentType as PayinRequest["documentType"]) ||
    !documentNumber
  ) {
    return null;
  }

  return {
    quoteProof,
    bankCode,
    firstName,
    lastName,
    email,
    phone,
    documentType: documentType as PayinRequest["documentType"],
    documentNumber,
  };
}

export async function POST(request: Request) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Enter valid payer details before continuing." }, { status: 400 });
  }

  const payer = parsePayerInput(body);
  if (!payer) {
    return Response.json({ error: "Enter valid payer details before continuing." }, { status: 400 });
  }

  let quote: QuoteProofPayload;
  try {
    quote = verifyQuoteProof(payer.quoteProof);
  } catch {
    return Response.json(
      { error: "This quote is invalid or expired. Get a new quote before paying." },
      { status: 400 },
    );
  }

  try {
    const payment = await new SupraClient().createPayin({
      currency: "COP",
      amount: quote.initialAmount,
      documentType: payer.documentType,
      document: payer.documentNumber,
      email: payer.email,
      cellPhone: `+57${payer.phone}`,
      fullName: `${payer.firstName} ${payer.lastName}`,
      description: "USD 349.00 purchase",
      redirectUrl: new URL("/payment-return", request.url).toString(),
      bankCode: payer.bankCode,
      quoteId: quote.quoteId,
    });

    return Response.json({
      paymentLink: payment.paymentLink,
      statusProof: createPayinProof({ payinId: payment.id }),
    });
  } catch {
    return Response.json(
      { error: "Unable to create payment. Request a new quote and try again." },
      { status: 503 },
    );
  }
}
