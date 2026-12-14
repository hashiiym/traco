import fs from "fs";
import path from "path";
import { expect, test } from "@playwright/test";

test.describe("TRACO end-to-end financial workflows", () => {
  test.beforeAll(() => {
    const localDbDir = path.join(process.cwd(), ".traco-local");
    if (fs.existsSync(localDbDir)) {
      fs.rmSync(localDbDir, { recursive: true, force: true });
    }
  });
  test("rejects unauthenticated API requests with 401 and renders safe Clerk health diagnostics", async ({
    request,
    page,
  }) => {
    // Unauthenticated API protection checks
    for (const protectedPath of ["/api/dashboard", "/api/wishlist", "/api/export"]) {
      const apiRes = await request.get(protectedPath);
      expect(apiRes.status(), `Expected 401 on ${protectedPath}`).toBe(401);
    }

    const healthRes = await request.get("/api/health/auth");
    expect(healthRes.status()).toBe(200);
    const healthJson = (await healthRes.json()) as {
      auth_provider: string;
      allowed_email_configured: boolean;
    };
    expect(healthJson.auth_provider).toBe("clerk");
    expect(healthJson.allowed_email_configured).toBe(true);

    // Unauthenticated /dashboard redirects cleanly to /login without infinite loops
    await page.goto("/dashboard", { waitUntil: "networkidle" });
    expect(page.url()).toContain("/login");

    // Unauthorized email sign-in stays on login with clear error and no loading loop
    await page.getByLabel("Email").fill("intruder@traco.local");
    await page.getByRole("button", { name: "Continue in local mode" }).click();
    await expect(
      page.getByRole("alert").filter({ hasText: /ALLOWED_EMAIL/i })
    ).toBeVisible();
  });

  test("serves brand assets, favicons, manifest, and metadata without broken images", async ({
    page,
    request,
  }) => {
    const assetPaths = [
      "/favicon.ico",
      "/manifest.webmanifest",
      "/brand/logo-light.png",
      "/brand/logo-dark.png",
      "/brand/app-icon.png",
      "/brand/symbol-small.png",
      "/brand/social-preview.png",
      "/icons/favicon-16x16.png",
      "/icons/favicon-32x32.png",
      "/icons/apple-touch-icon.png",
      "/icons/icon-192.png",
      "/icons/icon-512.png",
      "/icons/maskable-192.png",
      "/icons/maskable-512.png",
    ];

    for (const asset of assetPaths) {
      const res = await request.get(asset);
      expect(res.status(), `Asset ${asset} status`).toBe(200);
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/", { waitUntil: "networkidle" });

    const images = page.locator("img");
    const count = await images.count();
    expect(count).toBeGreaterThanOrEqual(2);
    for (let i = 0; i < count; i++) {
      const naturalWidth = await images.nth(i).evaluate(
        (el) => (el as HTMLImageElement).naturalWidth
      );
      expect(naturalWidth).toBeGreaterThan(0);
    }

    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      "content",
      /\/brand\/social-preview\.png$/
    );
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
      "href",
      "/manifest.webmanifest"
    );
  });

  test("login, onboarding, cash & GPay expense, transfer, lending + partial settlement, mobile responsiveness, and CSV export", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const uniqueEmail = "e2e@traco.local";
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
    await page.getByLabel(/Amount/i).fill("100");
    await page.getByLabel("Source wallet").selectOption({ label: "Cash in hand" });
    await page.getByLabel(/Merchant/i).fill("Campus Canteen");
    await page.getByRole("button", { name: "Confirm transaction" }).click();
    await page.waitForURL("**/dashboard");
    await expect(page.getByText("₹2,900").first()).toBeVisible();

    // 2. Transfer ₹500 from Primary Bank to Cash in hand (total available stays ₹2,900)
    await page.getByRole("link", { name: "Transfer" }).first().click();
    await page.waitForURL("**/transactions/new?type=transfer");
    await page.getByLabel("From wallet").selectOption({ label: "Primary Bank" });
    await page.getByLabel("To wallet").selectOption({ label: "Cash in hand" });
    await page.getByLabel(/Amount/i).fill("500");
    await page.getByRole("button", { name: "Confirm transaction" }).click();
    await page.waitForURL("**/dashboard");
    await expect(page.getByText("₹2,900").first()).toBeVisible();

    // 3. Lend ₹400 to a new friend "Kabir"
    await page.getByRole("link", { name: "Lend money" }).click();
    await page.waitForURL("**/transactions/new?type=lend");
    await page.getByLabel(/Amount/i).fill("400");
    await page.getByLabel("Person").selectOption("__new__");
    await page.getByLabel("New person name").fill("Kabir");
    await page.getByRole("button", { name: "Confirm transaction" }).click();
    await page.waitForURL("**/dashboard");
    await expect(page.getByText("₹2,500").first()).toBeVisible();

    // 4. Open People -> Kabir -> Receive partial repayment ₹150 inside BottomSheet
    await page.getByRole("link", { name: "People", exact: true }).first().click();
    await page.waitForURL("**/people");
    await page.getByRole("link", { name: /Kabir/i }).click();
    await page.waitForURL("**/people/*");
    await page.getByRole("button", { name: "Receive repayment" }).click();
    await page.locator('input[inputmode="decimal"]').fill("150");
    await page.getByRole("button", { name: "Confirm settlement" }).click();
    await expect(page.getByText("₹250").first()).toBeVisible(); // 400 - 150 = 250 outstanding

    // 4b. Test 10s Undo toast after adding a ₹50 expense (2,650 -> 2,600), then undo immediately
    await page.goto("/transactions/new?type=expense", { waitUntil: "networkidle" });
    await page.getByLabel(/Amount/i).fill("50");
    await page.getByLabel("Source wallet").selectOption({ label: "Cash in hand" });
    await page.getByLabel(/Merchant/i).fill("Accidental Tea");
    await page.getByRole("button", { name: "Confirm transaction" }).click();
    await page.waitForURL("**/dashboard");
    await expect(page.getByText("₹2,600").first()).toBeVisible();
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(page.getByText("Transaction undone")).toBeVisible();
    await expect(page.getByText("₹2,650").first()).toBeVisible();

    // 4c. Test Savings workflow: setup savings wallet, set target, create goal, deposit ₹300, check dashboard & budgets
    await page.goto("/savings", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Create or link savings wallet" }).click();
    await page.getByRole("button", { name: "Create savings wallet" }).click();
    await expect(page.getByText("Reserved savings balance")).toBeVisible();

    await page.getByRole("button", { name: "Set target" }).click();
    await page.getByPlaceholder("e.g. 2000").fill("1000");
    await page.getByRole("button", { name: "Save target" }).click();
    await expect(page.getByText("₹1,000").first()).toBeVisible();

    await page.getByRole("button", { name: "New goal" }).click();
    await page.getByRole("button", { name: "Emergency fund" }).click();
    await page.getByPlaceholder("15000").fill("5000");
    await page.getByRole("button", { name: "Create goal" }).click();
    await expect(page.getByRole("dialog", { name: "New savings goal" })).toBeHidden();
    await expect(page.getByText("Emergency fund", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Add savings" }).click();
    await page.getByPlaceholder("0.00").fill("300");
    await page.getByLabel("Allocate to goal (optional)").selectOption({
      label: "Emergency fund (₹0 / ₹5,000)",
    });
    await page.getByRole("button", { name: "Save deposit" }).click();
    await expect(page.getByRole("dialog", { name: "Add savings" })).toBeHidden();
    await expect(page.getByText("₹300").first()).toBeVisible();
    await expect(page.getByText("₹2,650").first()).toBeVisible();

    // Verify mobile month label renders cleanly without clipping
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto("/dashboard", { waitUntil: "networkidle" });
    await expect(page.getByText(/\w+ \d{4}/).first()).toBeVisible();

    // 4d. Test Wishlist workflow: create planned item, verify balance untouched, mark purchased with new expense
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/wishlist", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Add item" }).click();
    await page.getByPlaceholder("e.g. Sony WH-1000XM5 Headphones").fill("Study Lamp");
    await page.getByPlaceholder("24999").fill("800");
    await page.getByRole("button", { name: "Add to wishlist" }).click();
    await expect(page.getByRole("dialog", { name: "Add wishlist item" })).toBeHidden();
    await expect(page.getByText("Study Lamp")).toBeVisible();

    await page.getByRole("button", { name: "Mark purchased" }).first().click();
    await page.getByLabel("Source wallet").selectOption({
      label: "Primary Bank (₹1,600)",
    });
    await page.getByRole("button", { name: "Record expense & complete" }).click();
    await expect(page.getByRole("dialog", { name: "Mark as purchased" })).toBeHidden();
    await page.getByRole("button", { name: /Purchased \(/i }).click();
    await expect(page.getByText("Study Lamp")).toBeVisible();

    // 5. Mobile viewport layout, full month label visibility & filter bottom-sheet verification
    await page.setViewportSize({ width: 320, height: 568 });
    for (const route of ["/dashboard", "/savings", "/wishlist", "/budgets", "/transactions", "/people", "/wallets", "/insights"]) {
      await page.goto(route, { waitUntil: "networkidle" });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth
      );
      expect(overflow, `Horizontal overflow at 320px on ${route}`).toBe(false);
    }

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/transactions", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Filters/i }).click();
    await expect(page.getByRole("dialog", { name: "Filter activity" })).toBeVisible();
    await page.getByText("Show undone & reversed entries").click();
    await page.getByRole("button", { name: "Show results" }).click();
    await expect(page.getByText("Accidental Tea").first()).toBeVisible();

    // Open Export Statement sheet and download filtered CSV & PDF
    await page.getByRole("button", { name: "Export statement" }).click();
    await expect(page.getByRole("dialog", { name: "Export statement" })).toBeVisible();
    const [csvDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download CSV" }).click(),
    ]);
    expect(csvDownload.suggestedFilename()).toContain(".csv");

    await page.getByRole("button", { name: "Export statement" }).click();
    await page.getByRole("button", { name: /PDF Statement/i }).click();
    const [pdfDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download PDF" }).click(),
    ]);
    expect(pdfDownload.suggestedFilename()).toContain(".pdf");

    // 6. Verify CSV export works and contains our records
    const exportRes = await page.request.get("/api/export");
    expect(exportRes.status()).toBe(200);
    const csvText = await exportRes.text();
    expect(csvText).toContain("Campus Canteen");

    // 7. Sign out from Settings and confirm protected APIs revert to 401
    await page.goto("/settings", { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.waitForURL("**/login");
    const afterSignOutRes = await page.request.get("/api/dashboard");
    expect(afterSignOutRes.status()).toBe(401);
  });
});
