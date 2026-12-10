import { defineConfig, devices } from "@playwright/test";
// First: cleans process.env, so the server below inherits only e2e values.
import { BASE_URL, SERVER_LOG } from "./e2e/config";

/**
 * Run with `pnpm e2e`, never `playwright test` alone: `e2e/prepare.ts` makes
 * the database these tests run against. See e2e/config.ts for isolation.
 */
export default defineConfig({
	testDir: "e2e",
	workers: 1,
	// The first hit on each route waits for a Turbopack compile.
	timeout: 180_000,
	expect: { timeout: 20_000 },
	reporter: [["list"], ["html", { open: "never" }]],
	globalTeardown: "./e2e/teardown.ts",
	use: {
		// Must equal BETTER_AUTH_URL: the auth origin check and the passkey's
		// relying party are both bound to it.
		baseURL: BASE_URL,
		trace: "retain-on-failure",
		screenshot: "only-on-failure",
		...devices["Desktop Chrome"],
		launchOptions: {
			// WebGL in headless Chromium, for the planner's canvas.
			args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
		},
	},
	webServer: {
		// `next dev`, not `next start`: off Vercel, BotID refuses every request
		// a production build makes. The log is where sign-in codes land.
		command: `pnpm exec next dev -p 3100 > ${SERVER_LOG} 2>&1`,
		url: BASE_URL,
		reuseExistingServer: false,
		timeout: 180_000,
	},
	projects: [
		{ name: "customer", testMatch: "customer.spec.ts" },
		{
			name: "admin",
			testMatch: "admin.spec.ts",
			// Handles the order the customer project placed.
			dependencies: ["customer"],
		},
	],
});
