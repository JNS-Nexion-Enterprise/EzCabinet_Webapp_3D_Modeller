import { withPostHogConfig } from "@posthog/nextjs-config";
import { withBotId } from "botid/next/config";
import type { NextConfig } from "next";

/**
 * The Content-Security-Policy, in Report-Only until a preview has run the
 * planner, a tutorial video, an admin upload and a label preview with no
 * violations in the console. The third-party hosts are the ones the browser
 * talks to directly: Mux for video and uploads (`*.mux.com`, since playback
 * manifests and segments come from CDN hosts like `chunk-*.fastly.mux.com`,
 * not stream.mux.com), Blob for admin client uploads.
 * Stripe.js and its API for the checkout Payment Element; `payment` in the
 * Permissions-Policy lets its iframe offer Apple Pay and Google Pay. Fiuu's
 * hosted payment page is a form the order page posts to.
 * PostHog, Vercel Analytics and BotID are same-origin rewrites. `frame-src`
 * is `https:` because the delivery panel previews a carrier's label, whose
 * host is theirs to choose.
 *
 * `'unsafe-inline'` stays in script-src until nonces are worth making every
 * page dynamic for. Any non-production build (`next dev`, `pnpm e2e`) runs
 * React's development build, which needs `'unsafe-eval'`, and Vercel
 * Analytics' debug scripts from their CDN. Previews add the Vercel Toolbar.
 * `pnpm e2e` fails on any violation in the flows it drives.
 */
const dev = process.env.NODE_ENV !== "production";
const preview = process.env.VERCEL_ENV === "preview";
const only = (when: boolean, sources: string) => (when ? ` ${sources}` : "");
const csp = [
	"default-src 'self'",
	`script-src 'self' 'unsafe-inline' https://js.stripe.com https://*.js.stripe.com${only(dev, "'unsafe-eval' https://va.vercel-scripts.com")}${only(preview, "https://vercel.live")}`,
	`style-src 'self' 'unsafe-inline'${only(preview, "https://vercel.live")}`,
	`img-src 'self' data: blob: https://image.mux.com${only(preview, "https://vercel.live https://vercel.com")}`,
	`font-src 'self' data:${only(preview, "https://vercel.live https://assets.vercel.com")}`,
	"media-src 'self' blob: https://*.mux.com",
	`connect-src 'self' https://api.stripe.com https://*.mux.com https://*.litix.io https://storage.googleapis.com https://vercel.com https://*.blob.vercel-storage.com${only(preview, "https://vercel.live wss://ws-us3.pusher.com")}`,
	"worker-src 'self' blob:",
	"frame-src 'self' https:",
	"frame-ancestors 'self'",
	"form-action 'self' https://accounts.google.com https://pay.fiuu.com https://sandbox-payment.fiuu.com",
	"base-uri 'self'",
	"object-src 'none'",
].join("; ");

const securityHeaders = [
	{ key: "Content-Security-Policy-Report-Only", value: csp },
	// Clickjacking: no other site may frame us. SAMEORIGIN, not DENY, because
	// the delivery panel frames our own GDEX label route.
	{ key: "X-Frame-Options", value: "SAMEORIGIN" },
	{ key: "X-Content-Type-Options", value: "nosniff" },
	{ key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
	{
		key: "Permissions-Policy",
		value:
			'camera=(), microphone=(), geolocation=(), payment=(self "https://js.stripe.com")',
	},
	// No `preload`: that is a commitment for every subdomain of the custom
	// domain, which is EzCabinet's call once it exists.
	{
		key: "Strict-Transport-Security",
		value: "max-age=63072000; includeSubDomains",
	},
	// Google sign-in is a redirect, not a popup, so nothing needs an opener.
	{ key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

// The names the Vercel PostHog integration sets. The host defaults to Cloud
// EU; its asset host is the same name with `-assets`.
const posthogHost = process.env.POSTHOG_HOST || "https://eu.i.posthog.com";
const posthogAssets = posthogHost.replace(
	".i.posthog.com",
	"-assets.i.posthog.com",
);

const nextConfig: NextConfig = {
	poweredByHeader: false,
	// `pnpm e2e` builds into its own folder so it can run beside `pnpm dev`
	// and never reads the dev server's on-disk catalogue cache. Unset everywhere else.
	distDir: process.env.NEXT_DIST_DIR || ".next",
	// The project token is public by design, and the browser needs it: this
	// inlines it without the `NEXT_PUBLIC_` prefix the integration does not use.
	env: {
		POSTHOG_PROJECT_TOKEN: process.env.POSTHOG_PROJECT_TOKEN ?? "",
		// Which company this deployment is — `src/lib/tenant.ts`. Client
		// components read it too.
		TENANT: process.env.TENANT ?? "",
	},
	async headers() {
		return [{ source: "/:path*", headers: securityHeaders }];
	},
	/**
	 * PostHog (Cloud EU) through our own origin, so ad blockers that drop
	 * `posthog.com` do not undercount exactly the drop-offs we are measuring.
	 * Under `/api/` because that prefix already bypasses both the locale
	 * redirect and the admin gate in `proxy.ts`. See `src/lib/analytics.ts`.
	 */
	async rewrites() {
		return [
			{
				source: "/api/ph/static/:path*",
				destination: `${posthogAssets}/static/:path*`,
			},
			{
				source: "/api/ph/array/:path*",
				destination: `${posthogAssets}/array/:path*`,
			},
			{
				source: "/api/ph/:path*",
				destination: `${posthogHost}/:path*`,
			},
		];
	},
	// PostHog's ingestion paths end in a slash (`/e/`); a redirect breaks capture.
	skipTrailingSlashRedirect: true,
};

// BotID guards checkout (`/api/orders`) — see `src/instrumentation-client.ts`.
const config = withBotId(nextConfig);

// Source maps go to PostHog so error tracking shows our code, not the minified
// bundle. Only where both names are set; a build without them is
// unchanged. The key is a personal API key with write access: never
// `NEXT_PUBLIC_`.
const { POSTHOG_PERSONAL_API_KEY, POSTHOG_ENV_ID } = process.env;

export default POSTHOG_PERSONAL_API_KEY && POSTHOG_ENV_ID
	? withPostHogConfig(config, {
			personalApiKey: POSTHOG_PERSONAL_API_KEY,
			envId: POSTHOG_ENV_ID,
			host: posthogHost,
		})
	: config;
