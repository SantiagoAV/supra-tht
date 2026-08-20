"use client";

import { useEffect, useMemo, useState } from "react";

import { PAYIN_STORAGE_KEY } from "../lib/payin-session";
import { quoteHasExpired, quoteTimeRemaining } from "../lib/quote-expiry";
import styles from "./page.module.css";

const ORDER_TOTAL_USD = 349;

type Bank = { code: string; name: string };

type Quote = {
  id: string;
  initialAmount: number;
  finalAmount: number;
  finalAmountWithoutFee: number;
  rate: number;
  fees: { transactionCost: number; clientTransactionCost?: number };
  expiresAt: string;
  quoteProof: string;
};

type Payin = {
  paymentLink: string;
  statusProof: string;
};

type PayerField =
  | "firstName"
  | "lastName"
  | "email"
  | "phone"
  | "documentType"
  | "documentNumber"
  | "bankCode";

type PayerDetails = Record<PayerField, string>;

const fieldLabels: Record<PayerField, string> = {
  firstName: "First name",
  lastName: "Last name",
  email: "Email address",
  phone: "Phone number",
  documentType: "Document type",
  documentNumber: "Document number",
  bankCode: "Bank",
};

const initialPayerDetails: PayerDetails = {
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  documentType: "",
  documentNumber: "",
  bankCode: "",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isBank(value: unknown): value is Bank {
  return isRecord(value) && typeof value.code === "string" && typeof value.name === "string";
}

function isQuote(value: unknown): value is Quote {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.initialAmount === "number" &&
    typeof value.finalAmount === "number" &&
    typeof value.finalAmountWithoutFee === "number" &&
    typeof value.rate === "number" &&
    isRecord(value.fees) &&
    typeof value.fees.transactionCost === "number" &&
    (value.fees.clientTransactionCost === undefined ||
      typeof value.fees.clientTransactionCost === "number") &&
    typeof value.expiresAt === "string" &&
    typeof value.quoteProof === "string"
  );
}

function isPayin(value: unknown): value is Payin {
  return (
    isRecord(value) &&
    typeof value.paymentLink === "string" &&
    typeof value.statusProof === "string"
  );
}

function parseErrorMessage(value: unknown, fallback: string): string {
  return isRecord(value) && typeof value.error === "string" ? value.error : fallback;
}

function validateField(field: PayerField, value: string): string | undefined {
  if (!value.trim()) {
    return `${fieldLabels[field]} is required.`;
  }

  if (field === "email" && !/^\S+@\S+\.\S+$/.test(value)) {
    return "Enter a valid email address.";
  }

  if (field === "phone" && !/^\d{10}$/.test(value)) {
    return "Enter a 10-digit phone number.";
  }
}

function formatCopMinorUnits(amount: number): string {
  return new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  }).format(amount / 100);
}

function formatUsdMinorUnits(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(amount / 100);
}

function formatTimeRemaining(milliseconds: number): string {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1_000));
  return `${Math.floor(totalSeconds / 60)}:${String(totalSeconds % 60).padStart(2, "0")}`;
}

export default function CollectionForm() {
  const [payerDetails, setPayerDetails] = useState<PayerDetails>(initialPayerDetails);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<PayerField, string>>>({});
  const [banks, setBanks] = useState<Bank[]>([]);
  const [banksError, setBanksError] = useState<string | null>(null);
  const [isLoadingBanks, setIsLoadingBanks] = useState(true);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [isRequestingQuote, setIsRequestingQuote] = useState(false);
  const [payinError, setPayinError] = useState<string | null>(null);
  const [isCreatingPayin, setIsCreatingPayin] = useState(false);
  const [currentTime, setCurrentTime] = useState(() => Date.now());

  useEffect(() => {
    const controller = new AbortController();

    async function loadBanks() {
      try {
        const response = await fetch("/api/banks", { signal: controller.signal });
        const payload: unknown = await response.json();

        if (!response.ok || !isRecord(payload) || !Array.isArray(payload.banks)) {
          throw new Error(parseErrorMessage(payload, "Bank options are temporarily unavailable."));
        }

        const availableBanks = payload.banks.filter(isBank);
        if (availableBanks.length === 0) {
          throw new Error("Bank options are temporarily unavailable.");
        }

        setBanks(availableBanks);
      } catch (error) {
        if (!controller.signal.aborted) {
          setBanksError(
            error instanceof Error ? error.message : "Bank options are temporarily unavailable.",
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingBanks(false);
        }
      }
    }

    void loadBanks();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!quote) {
      return;
    }

    const interval = window.setInterval(() => setCurrentTime(Date.now()), 1_000);
    return () => window.clearInterval(interval);
  }, [quote]);

  const currentQuoteTimeRemaining = useMemo(() => {
    if (!quote) {
      return 0;
    }

    return quoteTimeRemaining(quote.expiresAt, currentTime);
  }, [currentTime, quote]);
  const currentQuoteHasExpired = quote !== null && quoteHasExpired(quote.expiresAt, currentTime);

  function updateField(field: PayerField, value: string) {
    setPayerDetails((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
  }

  function validatePayerField(field: PayerField) {
    setFieldErrors((current) => ({
      ...current,
      [field]: validateField(field, payerDetails[field]),
    }));
  }

  function validatePayer(): boolean {
    const errors = Object.fromEntries(
      (Object.keys(payerDetails) as PayerField[])
        .map((field) => [field, validateField(field, payerDetails[field])] as const)
        .filter(([, error]) => error),
    ) as Partial<Record<PayerField, string>>;

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function requestQuote() {
    setQuoteError(null);
    setIsRequestingQuote(true);

    try {
      const response = await fetch("/api/quote", { method: "POST" });
      const payload: unknown = await response.json();

      if (!response.ok || !isQuote(payload)) {
        throw new Error(parseErrorMessage(payload, "Quoting is temporarily unavailable."));
      }

      setQuote(payload);
      setCurrentTime(Date.now());
    } catch (error) {
      setQuoteError(error instanceof Error ? error.message : "Quoting is temporarily unavailable.");
    } finally {
      setIsRequestingQuote(false);
    }
  }

  async function createPayin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPayinError(null);

    if (!validatePayer()) {
      return;
    }

    if (banksError || isLoadingBanks || banks.length === 0) {
      setPayinError("Bank options are temporarily unavailable.");
      return;
    }

    if (!quote) {
      setPayinError("Get a quote before continuing to payment.");
      return;
    }

    if (currentQuoteHasExpired) {
      setPayinError("This quote has expired. Get a new quote before paying.");
      return;
    }

    setIsCreatingPayin(true);

    try {
      const response = await fetch("/api/payin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          quoteProof: quote.quoteProof,
          ...payerDetails,
        }),
      });
      const payload: unknown = await response.json();

      if (!response.ok || !isPayin(payload)) {
        throw new Error(parseErrorMessage(payload, "Unable to create payment. Please try again."));
      }

      window.sessionStorage.setItem(PAYIN_STORAGE_KEY, payload.statusProof);
      window.location.assign(payload.paymentLink);
    } catch (error) {
      setPayinError(error instanceof Error ? error.message : "Unable to create payment. Please try again.");
      setIsCreatingPayin(false);
    }
  }

  return (
    <main className={styles.page}>
      <section className={styles.shell} aria-labelledby="collection-title">
        <header className={styles.header}>
          <span className={styles.brand}>Supra</span>
          <span className={styles.orderTotal}>USD {ORDER_TOTAL_USD.toFixed(2)}</span>
        </header>

        <div className={styles.content}>
          <div className={styles.intro}>
            <h1 id="collection-title">Pay your USD purchase in COP</h1>
            <p>Shipping is excluded. Get a quote before continuing to payment.</p>
          </div>

          <section className={styles.quoteAction} aria-labelledby="quote-title">
            <div>
              <h2 id="quote-title">Get a COP quote</h2>
              <p>You can refresh the quote at any time.</p>
            </div>
            <button type="button" onClick={() => void requestQuote()} disabled={isRequestingQuote}>
              {isRequestingQuote ? "Getting quote…" : quote ? "Refresh quote" : "Get quote"}
            </button>
          </section>

          {quoteError ? <p className={styles.formError}>{quoteError}</p> : null}

          {quote ? (
            <section
              className={`${styles.quoteCard} ${currentQuoteHasExpired ? styles.expiredQuote : ""}`}
              aria-live="polite"
            >
              <div className={styles.quoteHeader}>
                <div>
                  <span className={styles.label}>You pay</span>
                  <strong>{formatCopMinorUnits(quote.initialAmount)}</strong>
                </div>
                <div className={styles.timer}>
                  <span>{currentQuoteHasExpired ? "Expired" : "Expires in"}</span>
                  <strong>{formatTimeRemaining(currentQuoteTimeRemaining)}</strong>
                </div>
              </div>
              <p className={styles.quoteSummary}>
                <span>USD order <strong>{formatUsdMinorUnits(quote.finalAmountWithoutFee)}</strong></span>
                <span>Quote total <strong>{formatUsdMinorUnits(quote.finalAmount)}</strong></span>
              </p>
              <dl className={styles.quoteDetails}>
                <div>
                  <dt>Rate</dt>
                  <dd>{quote.rate.toLocaleString("es-CO", { maximumFractionDigits: 2 })} COP / USD</dd>
                </div>
                <div>
                  <dt>Fees</dt>
                  <dd>
                    {formatUsdMinorUnits(quote.fees.transactionCost)}
                    {quote.fees.clientTransactionCost !== undefined
                      ? ` + ${formatUsdMinorUnits(quote.fees.clientTransactionCost)}`
                      : null}
                  </dd>
                </div>
              </dl>
              {currentQuoteHasExpired ? <p>Get a new quote before paying.</p> : null}
            </section>
          ) : null}

          <form className={styles.payerSection} aria-labelledby="payer-title" onSubmit={createPayin}>
            <div className={styles.sectionHeader}>
              <div>
                <h2 id="payer-title">Payer details</h2>
                <p>These are needed when you continue to payment.</p>
              </div>
              <span>Required for payment</span>
            </div>

            <div className={styles.fieldGrid}>
              <Field label="First name" name="firstName" value={payerDetails.firstName} error={fieldErrors.firstName} autoComplete="given-name" onBlur={() => validatePayerField("firstName")} onChange={(value) => updateField("firstName", value)} />
              <Field label="Last name" name="lastName" value={payerDetails.lastName} error={fieldErrors.lastName} autoComplete="family-name" onBlur={() => validatePayerField("lastName")} onChange={(value) => updateField("lastName", value)} />
              <Field label="Email" name="email" type="email" value={payerDetails.email} error={fieldErrors.email} autoComplete="email" onBlur={() => validatePayerField("email")} onChange={(value) => updateField("email", value)} />
              <Field label="Phone" name="phone" type="tel" value={payerDetails.phone} error={fieldErrors.phone} autoComplete="tel" placeholder="3120000000" onBlur={() => validatePayerField("phone")} onChange={(value) => updateField("phone", value)} />
              <label className={styles.field}>
                <span>Document type</span>
                <select name="documentType" value={payerDetails.documentType} aria-invalid={Boolean(fieldErrors.documentType)} aria-describedby={fieldErrors.documentType ? "documentType-error" : undefined} onBlur={() => validatePayerField("documentType")} onChange={(event) => updateField("documentType", event.target.value)}>
                  <option value="">Select</option>
                  <option value="CC">Colombian ID (CC)</option>
                  <option value="CE">Foreign ID (CE)</option>
                  <option value="PA">Passport (PA)</option>
                  <option value="NIT">Tax ID (NIT)</option>
                </select>
                {fieldErrors.documentType ? <span className={styles.fieldError} id="documentType-error">{fieldErrors.documentType}</span> : null}
              </label>
              <Field label="Document number" name="documentNumber" value={payerDetails.documentNumber} error={fieldErrors.documentNumber} onBlur={() => validatePayerField("documentNumber")} onChange={(value) => updateField("documentNumber", value)} />
              <label className={`${styles.field} ${styles.fullWidth}`}>
                <span>Bank</span>
                <select name="bankCode" value={payerDetails.bankCode} disabled={isLoadingBanks || Boolean(banksError)} aria-invalid={Boolean(fieldErrors.bankCode)} aria-describedby={fieldErrors.bankCode ? "bankCode-error" : undefined} onBlur={() => validatePayerField("bankCode")} onChange={(event) => updateField("bankCode", event.target.value)}>
                  <option value="">{isLoadingBanks ? "Loading banks…" : "Select your bank"}</option>
                  {banks.map((bank) => <option key={bank.code} value={bank.code}>{bank.name}</option>)}
                </select>
                {banksError ? <span className={styles.fieldError}>{banksError}</span> : null}
                {fieldErrors.bankCode ? <span className={styles.fieldError} id="bankCode-error">{fieldErrors.bankCode}</span> : null}
              </label>
            </div>
            {payinError ? <p className={styles.paymentError}>{payinError}</p> : null}
            <button
              className={styles.paymentButton}
              type="submit"
              disabled={isCreatingPayin || currentQuoteHasExpired}
            >
              {isCreatingPayin ? "Opening payment…" : "Continue to payment"}
            </button>
          </form>
        </div>
      </section>
    </main>
  );
}

type FieldProps = {
  label: string;
  name: PayerField;
  value: string;
  error?: string;
  type?: "email" | "tel" | "text";
  autoComplete?: string;
  placeholder?: string;
  onBlur: () => void;
  onChange: (value: string) => void;
};

function Field({ label, name, value, error, type = "text", autoComplete, placeholder, onBlur, onChange }: FieldProps) {
  const errorId = `${name}-error`;

  return (
    <label className={styles.field}>
      <span>{label}</span>
      <input name={name} type={type} value={value} autoComplete={autoComplete} placeholder={placeholder} aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined} onBlur={onBlur} onChange={(event) => onChange(event.target.value)} />
      {error ? <span className={styles.fieldError} id={errorId}>{error}</span> : null}
    </label>
  );
}
