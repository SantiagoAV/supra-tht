import "server-only";

import {
  parseAccessToken,
  parseBalances,
  parseBanks,
  parseCreatedPayin,
  parseOperationTypes,
  parsePayinStatus,
  parseQuote,
  SupraServiceError,
  type SupraBalance,
  type SupraBank,
  type SupraOperationType,
  type SupraCreatedPayin,
  type SupraPayinStatus,
  type SupraQuote,
} from "./types.ts";

const DEFAULT_BASE_URL = "https://api-stg.supra.la";

type FetchImplementation = typeof fetch;

type SupraClientOptions = {
  baseUrl?: string;
  clientId?: string;
  clientSecret?: string;
  fetchImplementation?: FetchImplementation;
};

type QuoteRequest = {
  initialCurrency: "COP";
  finalCurrency: "USD";
  operationTypeId: string;
  finalAmount: number;
};

export type PayinRequest = {
  currency: "COP";
  amount: number;
  documentType: "CC" | "NIT" | "CE" | "PA";
  document: string;
  email: string;
  cellPhone: string;
  fullName: string;
  description: string;
  redirectUrl: string;
  bankCode: string;
  quoteId: string;
};

export class SupraClient {
  private readonly baseUrl: string;
  private readonly clientId: string | undefined;
  private readonly clientSecret: string | undefined;
  private readonly fetchImplementation: FetchImplementation;

  constructor(options: SupraClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? process.env.SUPRA_API_BASE_URL ?? DEFAULT_BASE_URL).replace(
      /\/$/,
      "",
    );
    this.clientId = options.clientId ?? process.env.SUPRA_CLIENT_ID;
    this.clientSecret = options.clientSecret ?? process.env.SUPRA_CLIENT_SECRET;
    this.fetchImplementation = options.fetchImplementation ?? fetch;
  }

  async getOperationTypes(): Promise<SupraOperationType[]> {
    return this.authorizedRequest("/v1/exchange/operation-type", { method: "GET" }, parseOperationTypes);
  }

  async getBanks(): Promise<SupraBank[]> {
    return this.authorizedRequest("/v1/banks", { method: "GET" }, parseBanks);
  }

  async createQuote(request: QuoteRequest): Promise<SupraQuote> {
    return this.authorizedRequest(
      "/v3/exchange/quote",
      {
        method: "POST",
        body: JSON.stringify(request),
      },
      parseQuote,
    );
  }

  async createPayin(request: PayinRequest): Promise<SupraCreatedPayin> {
    return this.authorizedRequest(
      "/v1/payin/payment",
      {
        method: "POST",
        body: JSON.stringify(request),
      },
      parseCreatedPayin,
    );
  }

  async getPayin(id: string): Promise<SupraPayinStatus> {
    return this.authorizedRequest(
      `/v1/payin/payment/${encodeURIComponent(id)}`,
      { method: "GET" },
      parsePayinStatus,
    );
  }

  async getBalances(): Promise<SupraBalance[]> {
    return this.authorizedRequest("/v1/payout/user/balances", { method: "GET" }, parseBalances);
  }

  private async authorizedRequest<T>(
    path: string,
    init: RequestInit,
    parseResponse: (value: unknown) => T,
  ): Promise<T> {
    // Supra access tokens are single-use, so every API request needs a fresh token.
    const token = await this.getAccessToken();
    const response = await this.fetchJson(path, {
      ...init,
      headers: {
        "X-API-TYPE": "public",
        Authorization: `Bearer ${token}`,
        ...(init.body ? { "Content-Type": "application/json" } : {}),
      },
    });
    return parseResponse(response);
  }

  private async getAccessToken(): Promise<string> {
    if (!this.clientId || !this.clientSecret) {
      throw new SupraServiceError("Supra service is not configured.");
    }

    const response = await this.fetchJson("/v1/auth/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-TYPE": "public",
      },
      body: JSON.stringify({
        clientId: this.clientId,
        clientSecret: this.clientSecret,
      }),
    });

    return parseAccessToken(response);
  }

  private async fetchJson(path: string, init: RequestInit): Promise<unknown> {
    let response: Response;

    try {
      response = await this.fetchImplementation(`${this.baseUrl}${path}`, init);
    } catch {
      throw new SupraServiceError();
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new SupraServiceError();
    }

    if (!response.ok) {
      throw new SupraServiceError();
    }

    return payload;
  }
}
