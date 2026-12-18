import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import type { BrowserContext, Page } from "@playwright/test";
import { SERVER_LOG } from "./config";

/**
 * The sign-in code the server wrote to its log. With no mail key the app
 * logs the code instead of sending it (`lib/auth/emailCodeMail.ts`), after
 * the response has gone, so this polls.
 */
export async function signInCode(email: string): Promise<string> {
	const line = new RegExp(
		`Sign-in code for ${email.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}: (\\d{6})`,
		"g",
	);
	for (let i = 0; i < 60; i++) {
		const codes = [...readFileSync(SERVER_LOG, "utf8").matchAll(line)];
		const last = codes.at(-1)?.[1];
		if (last) return last;
		await new Promise((r) => setTimeout(r, 250));
	}
	throw new Error(`No sign-in code for ${email} in ${SERVER_LOG}`);
}

/**
 * A platform authenticator that says yes to everything, through Chromium's
 * DevTools protocol: passkey enrolment and every passkey prompt after it
 * (sign-in, staff step-up) answer on their own. Lives as long as the page.
 */
export async function addPasskeyDevice(page: Page): Promise<void> {
	const cdp = await page.context().newCDPSession(page);
	await cdp.send("WebAuthn.enable");
	await cdp.send("WebAuthn.addVirtualAuthenticator", {
		options: {
			protocol: "ctap2",
			transport: "internal",
			hasResidentKey: true,
			hasUserVerification: true,
			isUserVerified: true,
			automaticPresenceSimulation: true,
		},
	});
}

/** RFC 6238: the 6-digit code an authenticator app would show for `secret`. */
export function totp(secret: string, now = Date.now()): string {
	const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
	let bits = "";
	for (const c of secret.replace(/=+$/, "").toUpperCase()) {
		bits += alphabet.indexOf(c).toString(2).padStart(5, "0");
	}
	const key = Buffer.from(
		(bits.match(/.{8}/g) ?? []).map((byte) => Number.parseInt(byte, 2)),
	);
	const counter = Buffer.alloc(8);
	counter.writeBigUInt64BE(BigInt(Math.floor(now / 30_000)));
	const hmac = createHmac("sha1", key).update(counter).digest();
	const offset = hmac[hmac.length - 1] & 0xf;
	const code = (hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
	return code.toString().padStart(6, "0");
}

/**
 * Every Content-Security-Policy violation in `context`'s pages and frames.
 * The policy ships Report-Only, so the browser only logs these; collecting
 * them here makes a new third-party host fail the run before it ships.
 */
export async function watchCsp(context: BrowserContext): Promise<string[]> {
	const seen: string[] = [];
	await context.exposeBinding("__cspViolation", (_source, v: string) => {
		seen.push(v);
	});
	await context.addInitScript(() => {
		document.addEventListener("securitypolicyviolation", (e) => {
			const report = (window as unknown as Record<string, (v: string) => void>)
				.__cspViolation;
			report(
				`${e.effectiveDirective} blocked ${e.blockedURI || "inline"} on ${location.pathname}`,
			);
		});
	});
	return seen;
}
