import { spawnSync } from "node:child_process";
import { DB, ENGINES } from "./config";

/** The database lived on tmpfs: removing the container is the wipe. */
export default function teardown() {
	for (const engine of ENGINES) {
		spawnSync(engine, ["rm", "-f", DB.container], { stdio: "ignore" });
	}
}
