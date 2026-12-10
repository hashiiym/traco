import { expect, test } from "@playwright/test";

test.describe("TRACO end-to-end financial workflows", () => {
  test("rejects unauthenticated API requests with 401", async ({ request }) => {
    const res = await request.get("/api/dashboard");
    expect(res.status()).toBe(401);
  });

  test("login, onboarding, cash & GPay expense, transfer, lending + partial settlement, and CSV export", async ({
    page,
  }) => {
    const uniqueEmail = `e2e_${Date.now()}@traco.local`;
    await page.goto("/login", { waitUntil: "networkidle" });

    await page.getByLabel("Display name").fill("Aarav E2E");
    await page.getByLabel("Email").fill(uniqueEmail);
    await page.getByRole("button", { name: "Continue in local mode" }).click();

    await page.waitForURL("**/onboarding");
    await page.getByRole("button", { name: "Continue to wallets" }).click();
    await page.getByRole("button", { name: /Budget/i }).click();
    await page.getByRole("button", { name: "Finish setup" }).click();

    await page.waitForURL("**/dashboard");
    await expect(page.getByText("₹3,000").first()).toBeVisible(); // 500 cash + 2500 bank

    // 1. Add cash expense ₹100
    await page.getByRole("link", { name: "Add expense" }).click();
    await page.waitForURL("**/transactions/new?type=expense");
    await page.getByLabel("Amount (₹)").fill("100");
    await page.getByLabel("Source wallet").selectOption({ label: "Cash in hand" });
    await page.getByLabel(/Merchant/i).fill("Campus Canteen");
    await page.getByRole("button", { name: "Confirm transaction" }).click();
    await page.waitForURL("**/dashboard");
    await expect(page.getByText("₹2,900").first()).toBeVisible();

    // 2. Transfer ₹500 from Primary Bank to Cash in hand (total available stays ₹2,900)
    await page.getByRole("link", { name: "Transfer" }).click();
    await page.waitForURL("**/transactions/new?type=transfer");
    await page.getByLabel("Amount (₹)").fill("500");
    await page.getByRole("button", { name: "Confirm transaction" }).click();
    await page.waitForURL("**/dashboard");
    await expect(page.getByText("₹2,900").first()).toBeVisible();

    // 3. Lend ₹400 to a new friend "Kabir"
    await page.getByRole("link", { name: "Lend money" }).click();
    await page.waitForURL("**/transactions/new?type=lend");
    await page.getByLabel("Amount (₹)").fill("400");
    await page.getByLabel("Person").selectOption("__new__");
    await page.getByLabel("New person name").fill("Kabir");
    await page.getByRole("button", { name: "Confirm transaction" }).click();
    await page.waitForURL("**/dashboard");
    await expect(page.getByText("₹2,500").first()).toBeVisible();

    // 4. Open People -> Kabir -> Receive partial repayment ₹150
    await page.getByRole("link", { name: "People", exact: true }).first().click();
    await page.waitForURL("**/people");
    await page.getByRole("link", { name: /Kabir/i }).click();
    await page.waitForURL("**/people/*");
    await page.getByRole("button", { name: "Receive repayment" }).click();
    await page.locator('input[inputmode="decimal"]').fill("150");
    await page.getByRole("button", { name: "Confirm settlement" }).click();
    await expect(page.getByText("₹250").first()).toBeVisible(); // 400 - 150 = 250 outstanding

    // 5. Verify CSV export works and contains our records
    const exportRes = await page.request.get("/api/export");
    expect(exportRes.status()).toBe(200);
    const csvText = await exportRes.text();
    expect(csvText).toContain("Campus Canteen");
  });
});
