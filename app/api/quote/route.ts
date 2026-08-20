import { SupraClient } from "../../../lib/supra/client.ts";
import {
  ORDER_FINAL_AMOUNT,
  ORDER_FINAL_CURRENCY,
  ORDER_INITIAL_CURRENCY,
  selectOperationType,
} from "../../../lib/supra/quote.ts";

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

    return Response.json({
      id: quote.id,
      initialAmount: quote.initialAmount,
      finalAmount: quote.finalAmount,
      rate: quote.rate,
      fees: quote.fees,
      expiresAt: quote.expiresAt,
    });
  } catch {
    return Response.json(
      { error: "Quoting is temporarily unavailable. Please try again." },
      { status: 503 },
    );
  }
}
