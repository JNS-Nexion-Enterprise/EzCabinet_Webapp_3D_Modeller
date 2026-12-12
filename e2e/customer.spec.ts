import { expect, test } from "@playwright/test";
import { DESIGNS } from "./config";
import { addPasskeyDevice, signInCode, watchCsp } from "./helpers";

test("a customer plans a kitchen, signs in with a code and a passkey, and orders it", async ({
	page,
}) => {
	const email = `customer-${Date.now()}@example.test`;
	await addPasskeyDevice(page);
	const cspViolations = await watchCsp(page.context());

	// Plan: an empty kitchen wall, two cabinets from the add menu.
	await page.goto("/en/planner");
	await page.getByRole("button", { name: /Kitchen/ }).click();
	await page.getByRole("button", { name: "Start planning" }).click();
	await page.getByRole("button", { name: "Next: add cabinets" }).click();
	for (const design of DESIGNS) {
		await page.getByRole("button", { name: new RegExp(design.name) }).click();
	}
	await expect(
		page.getByText(`Your run · ${DESIGNS.length} units`),
	).toBeVisible();
	await page
		.getByRole("button", { name: "Get a quote for this design" })
		.click();

	// Checkout is the one hard stop: sign in by emailed code.
	await page
		.getByRole("link", { name: "Sign in or create an account" })
		.click();
	await page.getByRole("textbox", { name: "Email address" }).fill(email);
	await page.getByRole("button", { name: "Continue", exact: true }).click();
	await page
		.getByRole("textbox", { name: "Code" })
		.fill(await signInCode(email));
	await page.getByRole("button", { name: "Sign in", exact: true }).click();

	// A new account gives its name once, then sets up a passkey.
	await page.getByRole("textbox", { name: "Your name" }).fill("Siti E2E");
	await page.getByRole("button", { name: "Continue", exact: true }).click();
	await page.locator("main").getByRole("link", { name: "Continue" }).click();
	await page.getByRole("button", { name: "Set up passkey" }).click();

	// Back on the quote with the design intact.
	const pay = page.getByRole("button", { name: /Continue to payment/ });
	// `\s`: prices are formatted with a non-breaking space after "RM".
	const price = /RM\s[\d,.]+/;
	await expect(pay).toContainText(price);
	const quoted = (await pay.textContent())?.match(price)?.[0] ?? "";

	await page
		.getByRole("textbox", { name: "Phone (WhatsApp)" })
		.fill("12 345 6789");
	await page
		.getByRole("textbox", { name: "Delivery address" })
		.fill("12 Jalan Meranti 4, 47120 Puchong, Selangor");
	await page.getByRole("checkbox", { name: /re-measures on site/ }).check();
	await page.getByRole("checkbox", { name: /18 or older/ }).check();
	await pay.click();

	// The server priced the order itself: its total must be the one quoted.
	await expect(page).toHaveURL(/\/en\/order\/\w+/);
	await expect(page.getByText("Awaiting payment").first()).toBeVisible();
	await expect(page.getByText("Pay by bank transfer").first()).toBeVisible();
	for (const design of DESIGNS) {
		await expect(page.getByText(design.name).first()).toBeVisible();
	}
	await expect(page.getByText("Total due").locator("..")).toContainText(quoted);

	expect(cspViolations).toEqual([]);
});
