import { SupraClient } from "../../../lib/supra/client.ts";
import {
  ORDER_FINAL_AMOUNT,
  ORDER_FINAL_CURRENCY,
  ORDER_INITIAL_CURRENCY,
  selectOperationType,
} from "../../../lib/supra/quote.ts";
import { createQuoteProof } from "../../../lib/supra/quote-proof.ts";

export async function POST() {
  try {
    const client = new SupraClient();
    const operationType = selectOperationType(await client.getOperationTypes());
    const quote = await client.createQuote({
      // The checkout amount and COP-to-USD direction are fixed for this collection flow.
      initialCurrency: ORDER_INITIAL_CURRENCY,
      finalCurrency: ORDER_FINAL_CURRENCY,
      operationTypeId: operationType.id,
      finalAmount: ORDER_FINAL_AMOUNT,
    });
    if (quote.finalAmountWithoutFee !== ORDER_FINAL_AMOUNT) {
      throw new Error("Supra returned an unexpected quote amount.");
    }

    const quoteProof = createQuoteProof({
      quoteId: quote.id,
      initialCurrency: ORDER_INITIAL_CURRENCY,
      initialAmount: quote.initialAmount,
      finalCurrency: ORDER_FINAL_CURRENCY,
      finalAmount: quote.finalAmount,
      finalAmountWithoutFee: quote.finalAmountWithoutFee,
      expiresAt: quote.expiresAt,
    });

    return Response.json({
      id: quote.id,
      initialAmount: quote.initialAmount,
      finalAmount: quote.finalAmount,
      finalAmountWithoutFee: quote.finalAmountWithoutFee,
      rate: quote.rate,
      fees: quote.fees,
      expiresAt: quote.expiresAt,
      quoteProof,
    });
  } catch {
    return Response.json(
      { error: "Quoting is temporarily unavailable. Please try again." },
      { status: 503 },
    );
  }
}
