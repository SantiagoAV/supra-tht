export class SupraServiceError extends Error {
  constructor(message = "Supra service is temporarily unavailable.") {
    super(message);
    this.name = "SupraServiceError";
  }
}

export type SupraOperationType = {
  id: string;
};

export type SupraBank = {
  code: string;
  name: string;
};

export type SupraQuote = {
  id: string;
  expiresAt: string;
  initialAmount: number;
  finalAmount: number;
  finalAmountWithoutFee: number;
  rate: number;
  fees: {
    transactionCost: number;
    clientTransactionCost?: number;
  };
};

export type SupraCreatedPayin = {
  id: string;
  paymentLink: string;
  status: string;
};

export type SupraPayinStatus = {
  status: string;
};

export type SupraBalance = {
  currency: string;
  amount: number;
};

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requiredString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new SupraServiceError(`Supra response is missing ${field}.`);
  }

  return value;
}

function requiredAmount(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new SupraServiceError(`Supra response has an invalid ${field}.`);
  }

  return value;
}

function responseRecord(value: unknown, name: string): JsonRecord {
  if (!isRecord(value)) {
    throw new SupraServiceError(`Supra returned an invalid ${name} response.`);
  }

  return value;
}

function responseCollection(value: unknown, name: string): unknown[] {
  if (Array.isArray(value)) {
    return value;
  }

  const record = responseRecord(value, name);
  if (!Array.isArray(record.data)) {
    throw new SupraServiceError(`Supra returned an invalid ${name} response.`);
  }

  return record.data;
}

function normaliseId(value: unknown, field: string): string {
  if (typeof value === "string" && value.trim() !== "") {
    return value;
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }

  throw new SupraServiceError(`Supra response is missing ${field}.`);
}

export function parseAccessToken(value: unknown): string {
  const response = responseRecord(value, "authentication");
  return requiredString(response.token, "token");
}

export function parseOperationTypes(value: unknown): SupraOperationType[] {
  if (isRecord(value) && !Array.isArray(value.data)) {
    const operationTypes = Object.entries(value);

    if (
      operationTypes.every(
        ([id, name]) => id.trim() !== "" && typeof name === "string" && name.trim() !== "",
      )
    ) {
      return operationTypes.map(([id]) => ({ id }));
    }
  }

  return responseCollection(value, "operation types").map((item) => {
    const operationType = responseRecord(item, "operation type");

    return {
      id: normaliseId(operationType.id, "operation type ID"),
    };
  });
}

export function parseBanks(value: unknown): SupraBank[] {
  return responseCollection(value, "banks").map((item) => {
    const bank = responseRecord(item, "bank");

    return {
      code: requiredString(bank.bankCode, "bank code"),
      name: requiredString(bank.bankName, "bank name"),
    };
  });
}

export function parseQuote(value: unknown): SupraQuote {
  const quote = responseRecord(value, "quote");

  return {
    id: normaliseId(quote.id, "quote ID"),
    expiresAt: requiredString(quote.expiresAt, "quote expiry"),
    initialAmount: requiredAmount(quote.initialAmount, "quote initial amount"),
    finalAmount: requiredAmount(quote.finalAmount, "quote final amount"),
    finalAmountWithoutFee: requiredAmount(
      quote.finalAmountWithoutFee,
      "quote final amount without fee",
    ),
    rate: requiredAmount(quote.exchangeRate, "quote exchange rate"),
    fees: {
      transactionCost: requiredAmount(quote.transactionCost, "quote transaction cost"),
      ...(quote.clientTransactionCost === undefined
        ? {}
        : {
            clientTransactionCost: requiredAmount(
              quote.clientTransactionCost,
              "quote client transaction cost",
            ),
          }),
    },
  };
}

export function parseCreatedPayin(value: unknown): SupraCreatedPayin {
  const payin = responseRecord(value, "Payin");

  return {
    id: normaliseId(payin.id, "Payin ID"),
    paymentLink: requiredString(payin.paymentLink, "Payin payment link"),
    status: requiredString(payin.status, "Payin status"),
  };
}

export function parsePayinStatus(value: unknown): SupraPayinStatus {
  const payin = responseRecord(value, "Payin status");

  return { status: requiredString(payin.status, "Payin status") };
}

export function parseBalances(value: unknown): SupraBalance[] {
  return responseCollection(value, "balances").map((item) => {
    const balance = responseRecord(item, "balance");

    return {
      currency: requiredString(balance.currency, "balance currency"),
      amount: requiredAmount(balance.amount, "balance amount"),
    };
  });
}
