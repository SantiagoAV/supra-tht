"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";

import { PAYIN_STORAGE_KEY } from "../../lib/payin-session";
import styles from "./payment-return.module.css";

type PaymentStatus = {
  status: string;
  balance?: { currency: "USD"; amount: number } | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPaymentStatus(value: unknown): value is PaymentStatus {
  if (!isRecord(value) || typeof value.status !== "string") {
    return false;
  }

  if (value.status !== "PAID") {
    return value.balance === undefined;
  }

  return (
    value.balance === null ||
    (isRecord(value.balance) &&
      value.balance.currency === "USD" &&
      typeof value.balance.amount === "number")
  );
}

function errorMessage(value: unknown): string {
  return isRecord(value) && typeof value.error === "string"
    ? value.error
    : "Payment status is temporarily unavailable. Please try again.";
}

function formatUsd(amount: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount);
}

export default function PaymentReturn() {
  const [payinId, setPayinId] = useState<string | null>(null);
  const [status, setStatus] = useState<PaymentStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [hasReadSession, setHasReadSession] = useState(false);

  const checkStatus = useCallback(async (id: string) => {
    setError(null);
    setIsChecking(true);

    try {
      const response = await fetch(`/api/payment-status?id=${encodeURIComponent(id)}`, {
        cache: "no-store",
      });
      const payload: unknown = await response.json();

      if (!response.ok || !isPaymentStatus(payload)) {
        throw new Error(errorMessage(payload));
      }

      setStatus(payload);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : errorMessage(null));
    } finally {
      setIsChecking(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const storedPayinId = window.sessionStorage.getItem(PAYIN_STORAGE_KEY);
      setPayinId(storedPayinId);
      setHasReadSession(true);

      if (storedPayinId) {
        void checkStatus(storedPayinId);
      }
    }, 0);

    return () => window.clearTimeout(timer);
  }, [checkStatus]);

  const retry = () => {
    if (payinId) {
      void checkStatus(payinId);
    }
  };

  return (
    <main className={styles.page}>
      <section className={styles.card} aria-live="polite">
        <span className={styles.brand}>Supra</span>

        {!hasReadSession ? <p>Checking payment status…</p> : null}

        {hasReadSession && !payinId ? (
          <>
            <h1>We couldn’t verify this payment</h1>
            <p>Return to the checkout to start a new payment.</p>
            <Link className={styles.secondaryLink} href="/">Return to checkout</Link>
          </>
        ) : null}

        {payinId && isChecking && !status ? <p>Checking payment status…</p> : null}

        {payinId && error ? (
          <>
            <h1>We couldn’t verify your payment</h1>
            <p>{error}</p>
            <button type="button" onClick={retry} disabled={isChecking}>Try again</button>
          </>
        ) : null}

        {payinId && status && status.status !== "PAID" && !error ? (
          <>
            <h1>Payment is not complete yet</h1>
            <p>Current status: {status?.status ?? "Checking"}</p>
            <button type="button" onClick={retry} disabled={isChecking}>
              {isChecking ? "Checking…" : "Check status again"}
            </button>
            <Link className={styles.secondaryLink} href="/">Return to checkout</Link>
          </>
        ) : null}

        {status?.status === "PAID" && status.balance === null ? (
          <>
            <h1>Payment confirmed</h1>
            <p>Your USD balance is temporarily unavailable. You can check again now.</p>
            <button type="button" onClick={retry} disabled={isChecking}>
              {isChecking ? "Checking…" : "Check balance again"}
            </button>
          </>
        ) : null}

        {status?.status === "PAID" && status.balance ? (
          <>
            <h1>Payment confirmed</h1>
            <p>Your updated USD balance</p>
            <strong className={styles.balance}>{formatUsd(status.balance.amount)}</strong>
          </>
        ) : null}
      </section>
    </main>
  );
}
