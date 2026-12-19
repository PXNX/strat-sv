// src/lib/server/gameSetup.ts
//
// Creates the Europe 1939 scenario in the database. The database handle is
// passed in so scripts (e.g. the seed) can reuse this outside the app runtime.
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { games, nations, provinces, divisions } from '#lib/server/schema.ts';
import * as schema from '#lib/server/schema.ts';
import { eq } from 'drizzle-orm';
import { NATION_SEEDS, buildProvinceSeeds, initialStockpile } from '#lib/server/gameSeeds.ts';

export type Database = PostgresJsDatabase<typeof schema>;

export async function createEuropeGame(db: Database, hostId: string) {
	const [game] = await db
		.insert(games)
		.values({
			name: 'Europe 1939',
			hostId,
			currentTick: 0,
			speed: 1,
			startDate: new Date('1939-09-01'),
			status: 'running'
		})
		.returning();

	const insertedNations = await db
		.insert(nations)
		.values(
			NATION_SEEDS.map((n) => ({
				gameId: game.id,
				name: n.name,
				tag: n.tag,
				color: n.color,
				politicalPower: 50,
				stability: 70,
				warSupport: 50,
				manpower: n.manpower,
				civFactories: n.civFactories,
				milFactories: n.milFactories,
				resources: {},
				equipmentStockpile: initialStockpile(),
				productionAllocation: {
					infantry_equipment: 50,
					artillery: 20,
					tanks: 20,
					planes: 10,
					ships: 0
				}
			}))
		)
		.returning();

	const nationIdByName = new Map(insertedNations.map((n) => [n.name, n.id]));
	const nationByName = new Map(insertedNations.map((n) => [n.name, n]));

	await db.insert(provinces).values(buildProvinceSeeds(game.id, nationIdByName));

	const gameProvinces = await db.select().from(provinces).where(eq(provinces.gameId, game.id));

	// Create initial divisions for major powers, spread over their provinces.
	const majorPowers = ['Germany', 'France', 'United Kingdom', 'Soviet Union', 'Italy'];
	let powerIndex = 0;

	for (const powerName of majorPowers) {
		const nation = nationByName.get(powerName);
		if (!nation) continue;

		const nationProvinces = gameProvinces.filter((p) => p.nationId === nation.id);
		if (nationProvinces.length === 0) continue;

		const divisionCount = Math.min(5, 3 + (powerIndex % 3));
		const divisionData = Array.from({ length: divisionCount }, (_, i) => {
			const province = nationProvinces[i % nationProvinces.length];
			return {
				gameId: game.id,
				nationId: nation.id,
				name: `${i + 1}. ${powerName} Infantry`,
				provinceId: province.id,
				strength: 100,
				organization: 100,
				experience: 0,
				template: { infantry_equipment: 1000, artillery: 50, tanks: 0 },
				equipmentLevels: { infantry_equipment: 100, artillery: 100, tanks: 100 },
				moving: false,
				training: false,
				trainingProgress: 0
			};
		});

		await db.insert(divisions).values(divisionData);
		powerIndex++;
	}

	return game;
}
