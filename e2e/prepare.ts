/**
 * `pnpm e2e`, before Playwright: a fresh, empty Postgres in a throwaway
 * container (tmpfs, so nothing is ever written to disk), migrated and seeded
 * with mock data. Recreated every run, so a run that crashed leaves nothing
 * the next one sees. `teardown.ts` removes the container afterwards.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { DB, ENGINE, ENGINES } from "./config";

const leaky = [".env", ".env.test", ".env.test.local"].filter((f) =>
	existsSync(f),
);
if (leaky.length > 0) {
	console.error(
		`✗ ${leaky.join(", ")} would load into the e2e server (Next reads them under NODE_ENV=test). Move them aside first.`,
	);
	process.exit(1);
}

const run = (cmd: string, args: string[]) =>
	execFileSync(cmd, args, { stdio: "inherit" });

// macOS runs Podman in a VM that is stopped after a reboot.
if (spawnSync(ENGINE, ["info"], { stdio: "ignore" }).status !== 0) {
	run("podman", ["machine", "start"]);
}

// From every engine: a run under the other one may have left it holding the port.
for (const engine of ENGINES) {
	spawnSync(engine, ["rm", "-f", DB.container], { stdio: "ignore" });
}
run(ENGINE, [
	"run",
	"-d",
	"--name",
	DB.container,
	"--tmpfs",
	"/var/lib/postgresql/data",
	"-p",
	`127.0.0.1:${DB.port}:5432`,
	"-e",
	"POSTGRES_USER=cabinet",
	"-e",
	"POSTGRES_PASSWORD=cabinet",
	"-e",
	"POSTGRES_DB=cabinet",
	"docker.io/library/postgres:17-alpine",
]);

// Over TCP: the image's first-boot server listens on the socket only, so a
// socket check would pass before the real server is up.
const ready = () =>
	spawnSync(ENGINE, [
		"exec",
		DB.container,
		"pg_isready",
		"-h",
		"127.0.0.1",
		"-U",
		"cabinet",
	]).status === 0;
for (let i = 0; !ready(); i++) {
	if (i === 60) {
		console.error(`✗ Postgres not ready. Logs: ${ENGINE} logs ${DB.container}`);
		process.exit(1);
	}
	spawnSync("sleep", ["1"]);
}

run("pnpm", ["exec", "prisma", "migrate", "deploy"]);
run("pnpm", ["exec", "tsx", "e2e/seed.ts"]);
run("pnpm", [
	"exec",
	"tsx",
	"--conditions=react-server",
	"prisma/seedSuperadmin.ts",
]);

// The catalogue and company reads are `unstable_cache`d on disk; last run's
// entries would outlive the database they came from.
rmSync(".next-e2e/dev/cache/fetch-cache", { recursive: true, force: true });
mkdirSync("e2e/.output", { recursive: true });
