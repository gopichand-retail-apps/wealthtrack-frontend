import { expect, test, type Page } from "@playwright/test";

const apiUrl =
  process.env.WEALTHTRACK_API_URL ??
  `http://127.0.0.1:${process.env.WEALTHTRACK_API_PORT ?? "5904"}`;
const apiBaseUrl = `${apiUrl}/api/v1`;

function demoPassphrase(): string {
  const value = process.env.WEALTHTRACK_DEMO_PASSPHRASE;
  if (!value) {
    throw new Error("WEALTHTRACK_DEMO_PASSPHRASE must be set to run E2E.");
  }
  return value;
}

async function signInUi(page: Page, profileId: string) {
  await expect(
    page.getByRole("heading", { name: "Sign in to a household", level: 1 }),
  ).toBeVisible();
  await page.getByLabel("Profile").selectOption(profileId);
  await page.getByLabel("Passphrase").fill(demoPassphrase());
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByRole("heading", { name: "Overview", level: 1 }),
  ).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.route("**/wealthtrack-model.json", async (route) => {
    const response = await route.fetch();
    const model = (await response.json()) as {
      data: { app: { apiBaseUrl: string } };
    };
    model.data.app.apiBaseUrl = apiBaseUrl;
    await route.fulfill({ response, json: model });
  });
});

test("isolates Household A and Household B sessions and shows explicit no-profiles state", async ({
  page,
}) => {
  await page.goto("/");
  await signInUi(page, "a-owner");
  await expect(
    page.locator("strong", { hasText: "Everyday checking" }),
  ).toBeVisible();
  await expect(page.getByText("Joint checking")).toHaveCount(0);

  await page.getByRole("button", { name: "Sign out" }).click();
  await signInUi(page, "b-owner");
  await expect(
    page.locator("strong", { hasText: "Joint checking" }),
  ).toBeVisible();
  await expect(page.getByText("Everyday checking")).toHaveCount(0);

  await page.route("**/api/v1/profiles", (route) =>
    route.fulfill({ json: { data: [] } }),
  );
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "No profiles configured", level: 1 }),
  ).toBeVisible();
  await expect(
    page.locator("code.command-hint", {
      hasText: /WEALTHTRACK_DEMO_PASSPHRASE/,
    }),
  ).toBeVisible();
});

test("returns to sign-in on 401 with filters and import preview preserved", async ({
  page,
}) => {
  await page.goto("/");
  await signInUi(page, "a-planner");
  await page
    .getByRole("combobox", { name: "Filter category" })
    .selectOption("groceries");
  await page.getByRole("button", { name: "Import", exact: true }).click();
  const today = new Date().toISOString().slice(0, 10);
  await page.locator("#wealthtrack-csv").setInputFiles({
    name: "keep-preview.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      `date,description,category,account,amount,currency\n${today},Preserved row,groceries,checking,-11.00,USD`,
    ),
  });
  await page.getByRole("button", { name: "Preview import" }).click();
  await expect(page.getByText("The file is ready to import.")).toBeVisible();

  let force401 = true;
  await page.route("**/api/v1/summary*", (route) =>
    force401
      ? route.fulfill({
          status: 401,
          json: { error: { code: "UNAUTHORIZED", message: "expired" } },
        })
      : route.continue(),
  );
  await page.getByRole("button", { name: "Refresh data" }).click();
  await expect(
    page.getByRole("heading", { name: "Sign in to a household", level: 1 }),
  ).toBeVisible();

  force401 = false;
  await page.getByLabel("Profile").selectOption("a-planner");
  await page.getByLabel("Passphrase").fill(demoPassphrase());
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByRole("combobox", { name: "Filter category" }),
  ).toHaveValue("groceries");
  await expect(page.getByText("keep-preview.csv").first()).toBeVisible();
  await expect(page.getByText("The file is ready to import.")).toBeVisible();
});

test("sign-out discards pending import keys and viewer role is read-only", async ({
  page,
}) => {
  await page.goto("/");
  await signInUi(page, "a-viewer");
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await expect(page.getByText(/Viewer access is read-only/)).toBeVisible();
  await expect(page.locator("#wealthtrack-csv")).toBeDisabled();

  await page.getByRole("button", { name: "Sign out" }).click();
  await signInUi(page, "a-planner");
  const keys: string[] = [];
  await page.route("**/api/v1/imports", async (route) => {
    const request = route.request();
    if (request.method() === "POST") {
      keys.push(request.headers()["idempotency-key"] ?? "");
      if (keys.length === 1) return route.abort("connectionreset");
    }
    return route.continue();
  });
  const today = new Date().toISOString().slice(0, 10);
  const csvBuffer = Buffer.from(
    `date,description,category,account,amount,currency\n${today},Signout key test,groceries,checking,-8.50,USD`,
  );
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page.locator("#wealthtrack-csv").setInputFiles({
    name: "retry.csv",
    mimeType: "text/csv",
    buffer: csvBuffer,
  });
  await page.getByRole("button", { name: "Preview import" }).click();
  await page.getByRole("button", { name: "Import transactions" }).click();
  await expect(
    page.getByRole("heading", { name: "Waiting for confirmation" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await signInUi(page, "a-planner");
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page.locator("#wealthtrack-csv").setInputFiles({
    name: "retry.csv",
    mimeType: "text/csv",
    buffer: csvBuffer,
  });
  await page.getByRole("button", { name: "Preview import" }).click();
  await page.getByRole("button", { name: "Import transactions" }).click();
  await expect(
    page.getByRole("heading", { name: "Import confirmed" }),
  ).toBeVisible();
  expect(keys).toHaveLength(2);
  expect(keys[1]).not.toBe(keys[0]);
});
