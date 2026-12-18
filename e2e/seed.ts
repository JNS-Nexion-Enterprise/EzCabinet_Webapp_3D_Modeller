/**
 * Mock data for `pnpm e2e`, made the way production makes it: design rows,
 * then the catalogue rebuilt from them (`buildCatalogue`) and published as v1.
 *
 * No file and no mesh behind any row: `geometry` is set, so publish never
 * tries to convert from Blob, and the planner draws each one procedurally.
 */
import { createHash } from "node:crypto";
import { buildCatalogue } from "@/lib/catalogue/buildCatalogue";
import { prisma } from "@/lib/catalogue/db";
import { PLANNER_CATALOGUE } from "@/lib/planner/catalogue";
import { plannerCatalogueSchema } from "@/lib/planner/catalogueSchema";
import { DESIGNS } from "./config";

const GEOMETRY = {
	shelves: 1,
	fixedShelves: 0,
	doorLeaves: 2,
	drawers: 0,
	hasBack: true,
	legs: 4,
	legHeightMm: 100,
	legDiameterMm: 57,
	legInsetMm: 17,
};

async function main() {
	const rows = DESIGNS.map((d) => ({
		id: d.id,
		name: d.name,
		filename: `${d.id}.obj`,
		blobUrl: `https://e2e.invalid/${d.id}.obj`,
		blobPathname: `e2e/${d.id}.obj`,
		sizeBytes: 1,
		sha256: createHash("sha256").update(d.id).digest("hex"),
		category: "BASE_CABINET" as const,
		rooms: ["KITCHEN" as const],
		widthMm: d.widthMm,
		heightMm: 870,
		depthMm: 588,
		priceRm: d.priceRm,
		weightKg: 30,
		sku: d.id.toUpperCase(),
		status: "PUBLISHED" as const,
		geometry: GEOMETRY,
		uploadedBy: "e2e",
	}));
	await prisma.cabinetDesign.createMany({ data: rows });

	const base = plannerCatalogueSchema.parse({
		...PLANNER_CATALOGUE,
		families: [],
		roomTypes: PLANNER_CATALOGUE.roomTypes.map((room) => ({
			...room,
			familyIds: [],
		})),
	});
	const data = plannerCatalogueSchema.parse(
		buildCatalogue(
			rows.map((r) => ({ ...r, meshPathname: null })),
			base,
		),
	);
	await prisma.catalogueVersion.create({
		data: {
			product: "PLANNER",
			version: 1,
			status: "PUBLISHED",
			data,
			note: "pnpm e2e mock catalogue",
			createdBy: "e2e",
			publishedBy: "e2e",
			publishedAt: new Date(),
		},
	});
	console.log(`Seeded ${rows.length} designs and published PLANNER v1.`);
}

main()
	.catch((error) => {
		console.error(error);
		process.exitCode = 1;
	})
	.finally(() => prisma.$disconnect());
