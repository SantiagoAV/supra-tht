import { SupraClient } from "../../../lib/supra/client.ts";

export async function GET() {
  try {
    const banks = await new SupraClient().getBanks();
    return Response.json({ banks });
  } catch {
    return Response.json(
      { error: "Bank options are temporarily unavailable. Please try again." },
      { status: 503 },
    );
  }
}
