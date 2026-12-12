import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { parse } from "dotenv";

/**
 * Everything `pnpm e2e` runs with, in one place: the throwaway database, the
 * server's environment, and the mock data the specs look for.
 *
 * Importing this file cleans `process.env` before anything else reads it.
 * Every key `.env.example` documents is removed — mail, WhatsApp, payment
 * gateways, Blob, carriers — so nothing a test does can reach a real service
 * or a real customer, even if the shell exported a key. `NODE_ENV=test` then
 * stops Next (and `prisma.config.ts`) loading `.env.local`, which holds live
 * credentials. `prepare.ts` refuses to run if `.env` or `.env.test*` exist,
 * since those are the files Next does load in test mode.
 */

export const BASE_URL = "http://localhost:3100";
export const SERVER_LOG = "e2e/.output/server.log";

export const DB = {
	container: "cabinet-postgres-e2e",
	port: 5433,
	url: "postgresql://cabinet:cabinet@localhost:5433/cabinet",
};

/** Container engines that answer right now, Podman first; same CLI. */
export const ENGINES = ["podman", "docker"].filter(
	(cmd) => spawnSync(cmd, ["info"], { stdio: "ignore" }).status === 0,
);
/** The one the database runs in. Neither answering leaves Podman, whose
 * stopped VM `prepare.ts` starts. */
export const ENGINE = ENGINES[0] ?? "podman";

export const ADMIN = {
	email: "e2e-admin@example.test",
	/** The seeded one-time password; the first sign-in must change it. */
	password: "e2e-seeded-password-1",
	newPassword: "e2e-changed-password-2",
};

/** The design rows `seed.ts` writes and the specs pick from the add menu. */
export const DESIGNS = [
	{ id: "e2e-bc-600", name: "E2E BC 600", widthMm: 600, priceRm: 500 },
	{ id: "e2e-bc-800", name: "E2E BC 800", widthMm: 800, priceRm: 680 },
] as const;

for (const key of [
	...Object.keys(parse(readFileSync(".env.example"))),
	"STORAGE_DATABASE_URL",
	"VERCEL_ENV",
	"VERCEL_OIDC_TOKEN",
]) {
	delete process.env[key];
}

Object.assign(process.env, {
	NODE_ENV: "test",
	DATABASE_URL: DB.url,
	BETTER_AUTH_URL: BASE_URL,
	// A fixed, test-only secret: the database it signs sessions for is
	// destroyed after every run.
	BETTER_AUTH_SECRET: "e2e-only-secret-never-used-outside-pnpm-e2e",
	AUTH_ENABLED: "true",
	SUPERADMIN_EMAIL: ADMIN.email,
	SUPERADMIN_PASSWORD: ADMIN.password,
	NEXT_DIST_DIR: ".next-e2e",
	NEXT_TELEMETRY_DISABLED: "1",
});
