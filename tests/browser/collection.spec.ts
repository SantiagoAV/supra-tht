import { expect, test, type Page } from "@playwright/test";

const quote = {
  id: "quote-1",
  initialAmount: 140_000_000,
  finalAmount: 35_900,
  finalAmountWithoutFee: 34_900,
  rate: 4_011.46,
  fees: { transactionCost: 1_000 },
  expiresAt: "2099-08-19T12:05:00.000Z",
  quoteProof: "proof-1",
};

async function mockBanks(page: Page) {
  await page.route("**/api/banks", (route) =>
    route.fulfill({ json: { banks: [{ code: "001", name: "Banco Uno" }] } }),
  );
}

async function fillPayerDetails(page: Page) {
  await page.getByLabel("First name").fill("Ada");
  await page.getByLabel("Last name").fill("Lovelace");
  await page.getByLabel("Email").fill("ada@example.com");
  await page.getByLabel("Phone").fill("3120000000");
  await page.getByLabel("Document type").selectOption("CC");
  await page.getByLabel("Document number").fill("123456");
  await page.getByLabel("Bank").selectOption("001");
}

test("completes the mocked quote, Payin, and PAID confirmation flow", async ({ page }) => {
  await mockBanks(page);
  await page.route("**/api/quote", (route) => route.fulfill({ json: quote }));
  await page.route("**/api/payin", async (route) => {
    expect(JSON.parse(route.request().postData() ?? "{}")).toMatchObject({ quoteProof: quote.quoteProof });
    await route.fulfill({
      json: { paymentLink: "http://localhost:3100/payment-return", statusProof: "status-proof" },
    });
  });
  await page.route("**/api/payment-status", async (route) => {
    expect(JSON.parse(route.request().postData() ?? "{}")).toEqual({ statusProof: "status-proof" });
    await route.fulfill({ json: { status: "PAID", balance: { currency: "USD", amount: 349 } } });
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Get quote" }).click();
  await expect(page.getByText(/1[,.]400[,.]000/)).toBeVisible();
  await fillPayerDetails(page);
  await page.getByRole("button", { name: "Continue to payment" }).click();

  await expect(page).toHaveURL(/\/payment-return$/);
  await expect(page.getByRole("heading", { name: "Payment confirmed" })).toBeVisible();
  await expect(page.getByText("$349.00")).toBeVisible();
});

test("replaces a quote and disables payment after its expiry", async ({ page }) => {
  await mockBanks(page);
  let quoteRequests = 0;
  await page.route("**/api/quote", (route) => {
    quoteRequests += 1;
    return route.fulfill({
      json:
        quoteRequests === 1
          ? quote
          : {
              ...quote,
              id: "quote-2",
              initialAmount: 150_000_000,
              quoteProof: "proof-2",
              expiresAt: "2020-01-01T00:00:00.000Z",
            },
    });
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Get quote" }).click();
  await expect(page.getByText(/1[,.]400[,.]000/)).toBeVisible();
  await page.getByRole("button", { name: "Refresh quote" }).click();
  await expect(page.getByText(/1[,.]500[,.]000/)).toBeVisible();
  await expect(page.getByText("Get a new quote before paying.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue to payment" })).toBeDisabled();
});

for (const status of ["PENDING", "REJECTED"]) {
  test(`does not confirm a ${status} payment`, async ({ page }) => {
    await page.addInitScript(() => window.sessionStorage.setItem("supra-payin-status-proof", "status-proof"));
    await page.route("**/api/payment-status", (route) => route.fulfill({ json: { status } }));

    await page.goto("/payment-return");

    await expect(page.getByRole("heading", { name: "Payment is not complete yet" })).toBeVisible();
    await expect(page.getByText(`Current status: ${status}`)).toBeVisible();
    await expect(page.getByText("Payment confirmed")).not.toBeVisible();
  });
}

test("explains when the browser has no stored Payin ID", async ({ page }) => {
  await page.goto("/payment-return");

  await expect(page.getByRole("heading", { name: "We couldn’t verify this payment" })).toBeVisible();
});

test("replaces an unavailable balance confirmation with a retry error", async ({ page }) => {
  let requests = 0;
  await page.addInitScript(() => window.sessionStorage.setItem("supra-payin-status-proof", "status-proof"));
  await page.route("**/api/payment-status", (route) => {
    requests += 1;
    return route.fulfill(
      requests === 1
        ? { json: { status: "PAID", balance: null } }
        : { status: 503, json: { error: "Payment status is temporarily unavailable. Please try again." } },
    );
  });

  await page.goto("/payment-return");
  await expect(page.getByRole("heading", { name: "Payment confirmed" })).toBeVisible();
  await page.getByRole("button", { name: "Check balance again" }).click();

  await expect(page.getByRole("heading", { name: "We couldn’t verify your payment" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Payment confirmed" })).not.toBeVisible();
});
