/**
 * One command for local dev: Postgres up and healthy, migrations applied,
 * catalogue seeded, then the Next dev server. `pnpm start`.
 *
 * The database steps run only against the local Docker Postgres. A
 * DATABASE_URL pointing anywhere else (say, after `vercel env pull`) is left
 * alone: this script must never migrate a shared database.
 */
import { spawnSync } from "node:child_process";
import { config } from "dotenv";

// Same precedence as prisma.config.ts and Next.js: .env, then .env.local wins.
config({ quiet: true });
config({ path: ".env.local", override: true, quiet: true });

function run(cmd: string, args: string[], onFail?: string) {
	const { status } = spawnSync(cmd, args, { stdio: "inherit" });
	if (status === 0) return;
	if (onFail) console.error(`\n✗ ${onFail}`);
	process.exit(status ?? 1);
}

const step = (label: string) => console.log(`\n▸ ${label}`);

function waitHealthy(container: string, tries = 30) {
	for (let i = 0; i < tries; i++) {
		if (spawnSync("podman", ["healthcheck", "run", container]).status === 0)
			return true;
		spawnSync("sleep", ["2"]);
	}
	return false;
}

const url = process.env.DATABASE_URL ?? process.env.STORAGE_DATABASE_URL ?? "";

if (/@(localhost|127\.0\.0\.1)[:/]/.test(url)) {
	// macOS runs Podman in a VM that is stopped after a reboot.
	if (spawnSync("podman", ["info"], { stdio: "ignore" }).status !== 0) {
		step("Podman machine");
		run(
			"podman",
			["machine", "start", "--quiet"],
			"Podman machine would not start. First time? brew install podman podman-compose && podman machine init",
		);
	}
	step("Postgres: start and wait for healthcheck (pg_isready)");
	run(
		"podman-compose",
		["up", "-d"],
		"Could not start Postgres. Logs: podman logs cabinet-postgres",
	);
	// podman-compose has no `up --wait`, so run compose.yaml's healthcheck ourselves.
	if (!waitHealthy("cabinet-postgres")) {
		console.error(
			"\n✗ Postgres did not become healthy within 60s. Logs: podman logs cabinet-postgres",
		);
		process.exit(1);
	}
	console.log("Postgres healthy.");
	step("Migrations");
	run("pnpm", ["exec", "prisma", "migrate", "deploy"]); // applies pending, never generates
	step("Seed");
	run("pnpm", ["db:seed"]); // idempotent
} else {
	console.warn(
		"DATABASE_URL is not the local Docker Postgres — skipping db up, migrate and seed.",
	);
}

step("Dev server");
run("pnpm", ["dev"]);
