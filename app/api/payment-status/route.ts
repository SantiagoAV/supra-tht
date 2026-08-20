import { SupraClient } from "../../../lib/supra/client.ts";

function payinIdFrom(request: Request): string | null {
  const id = new URL(request.url).searchParams.get("id");
  return id?.trim() || null;
}

export async function GET(request: Request) {
  const payinId = payinIdFrom(request);
  if (!payinId) {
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
