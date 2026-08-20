import { SupraClient } from "../../../lib/supra/client.ts";
import { verifyPayinProof } from "../../../lib/supra/payin-proof.ts";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function paymentProofFrom(request: Request): Promise<string | null> {
  try {
    const body: unknown = await request.json();
    return isRecord(body) && typeof body.statusProof === "string" ? body.statusProof : null;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  const statusProof = await paymentProofFrom(request);

  let payinId: string;
  try {
    payinId = verifyPayinProof(statusProof).payinId;
  } catch {
    return Response.json({ error: "Payment status cannot be verified." }, { status: 400 });
  }

  let payin;
  try {
    payin = await new SupraClient().getPayin(payinId);
  } catch {
    return Response.json(
      { error: "Payment status is temporarily unavailable. Please try again." },
      { status: 503 },
    );
  }

  if (payin.status !== "PAID") {
    return Response.json({ status: payin.status });
  }

  try {
    const usdBalance = (await new SupraClient().getBalances()).find(
      (balance) => balance.currency.toUpperCase() === "USD",
    );

    if (!usdBalance) {
      throw new Error("USD balance is unavailable.");
    }

    return Response.json({
      status: "PAID",
      balance: { currency: "USD", amount: usdBalance.amount },
    });
  } catch {
    return Response.json({ status: "PAID", balance: null });
  }
}
