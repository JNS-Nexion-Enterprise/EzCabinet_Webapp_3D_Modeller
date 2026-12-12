import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import { ADMIN, BASE_URL, DESIGNS } from "./config";
import { addPasskeyDevice, totp, watchCsp } from "./helpers";

/**
 * One staff session for the whole file, in order: the passkey enrolled in the
 * first test lives in this page's virtual authenticator, and every money
 * action after it asks for that passkey again.
 */
test.describe
	.serial("staff", () => {
		let context: BrowserContext;
		let page: Page;
		let cspViolations: string[];

		test.beforeAll(async ({ browser }) => {
			context = await browser.newContext({ baseURL: BASE_URL });
			cspViolations = await watchCsp(context);
			page = await context.newPage();
			await addPasskeyDevice(page);
		});
		test.afterEach(() => expect(cspViolations).toEqual([]));
		test.afterAll(() => context.close());

		test("first sign-in: new password, authenticator app, passkey", async () => {
			await page.goto("/admin/orders");
			await page.getByRole("textbox", { name: "Email" }).fill(ADMIN.email);
			await page.getByLabel("Password").fill(ADMIN.password);
			await page.getByRole("button", { name: "Sign in", exact: true }).click();

			await expect(page).toHaveURL(/\/admin\/change-password/);
			await page.getByLabel("Current password").fill(ADMIN.password);
			await page
				.getByLabel("New password", { exact: true })
				.fill(ADMIN.newPassword);
			await page.getByLabel("Confirm new password").fill(ADMIN.newPassword);
			await page.getByRole("button", { name: "Change password" }).click();

			await expect(page).toHaveURL(/\/admin\/setup-2fa/);
			await page.getByLabel("Confirm your password").fill(ADMIN.newPassword);
			await page.getByRole("button", { name: "Continue" }).click();
			const secret = await page
				.getByText(/Enter this key by hand/)
				.locator("code")
				.textContent();
			await page.getByLabel("6-digit code").fill(totp(secret ?? ""));
			await page.getByRole("button", { name: "Verify" }).click();
			await page.getByLabel("I have saved these codes").check();
			await page.getByRole("link", { name: "Continue" }).click();
			await expect(page).toHaveURL(/\/admin\/cabinet-designs/);

			await page.goto("/admin/security");
			await page.getByRole("button", { name: "Add another device" }).click();
			await expect(page.getByRole("button", { name: "Remove" })).toBeVisible();
		});

		test("marks the customer's order paid, behind a passkey step-up", async () => {
			await page.goto("/admin/orders");
			await page.getByRole("link", { name: /Open/ }).click();
			await expect(page.getByText("Awaiting payment").first()).toBeVisible();

			await page.getByRole("button", { name: "Mark paid" }).click();
			await page
				.getByRole("dialog")
				.getByRole("button", { name: "Mark paid" })
				.click();
			await expect(page.getByText(/marked by .* manual/)).toBeVisible();
		});

		test("advances production one stage", async () => {
			await page
				.getByRole("button", { name: "Advance to: Site re-measure" })
				.click();
			await expect(page.getByText("Now at: Site re-measure")).toBeVisible();
		});

		test("Create delivery fills one row per cabinet at its designed size", async () => {
			await page.getByRole("link", { name: /Create delivery/ }).click();
			await expect(page).toHaveURL(/\/admin\/logistics\?fromOrder=/);

			const items = page.getByRole("textbox", { name: "Item" });
			const widths = page.getByRole("spinbutton", { name: "width mm" });
			await expect(items).toHaveCount(DESIGNS.length);
			for (const [i, design] of DESIGNS.entries()) {
				await expect(items.nth(i)).toHaveValue(design.name);
				await expect(widths.nth(i)).toHaveValue(String(design.widthMm));
			}
		});

		test("a published price change reaches the planner", async () => {
			const [design] = DESIGNS;
			const newPrice = design.priceRm + 55;

			await page.goto("/admin/cabinet-designs");
			await page
				.getByRole("row", { name: new RegExp(design.name) })
				.getByRole("button", { name: "Edit" })
				.click();
			const dialog = page.getByRole("dialog");
			await dialog.getByLabel(/Price \(RM\)/i).fill(String(newPrice));
			await dialog.getByRole("button", { name: "Save changes" }).click();
			await page.getByRole("button", { name: "Publish now" }).click();
			await expect(page.getByText("Customers see catalogue v2")).toBeVisible();

			// A fresh tab: no saved draft, so the planner opens on an empty wall.
			const planner = await context.newPage();
			await planner.goto("/en/planner");
			await planner.getByRole("button", { name: /Kitchen/ }).click();
			await planner.getByRole("button", { name: "Start planning" }).click();
			await planner.getByRole("button", { name: "Next: add cabinets" }).click();
			await expect(
				planner.getByRole("button", { name: new RegExp(design.name) }),
			).toContainText(new RegExp(`RM\\s${newPrice}\\b`));
			await planner.close();
		});
	});
