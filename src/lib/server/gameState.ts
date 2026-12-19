// src/lib/server/gameState.ts
//
// Loads the full state of a game in one place so the page load, the SSE
// stream and admin telemetry all agree on the shape of the data.
import { db } from '#lib/server/db.ts';
import { games, nations, provinces, divisions, trainingQueue } from '#lib/server/schema.ts';
import { eq } from 'drizzle-orm';

export async function loadGameState(gameId: string) {
	const [[game], nationRows, provinceRows, divisionRows, trainingRows] = await Promise.all([
		db.select().from(games).where(eq(games.id, gameId)).limit(1),
		db.select().from(nations).where(eq(nations.gameId, gameId)),
		db.select().from(provinces).where(eq(provinces.gameId, gameId)),
		db.select().from(divisions).where(eq(divisions.gameId, gameId)),
		db.select().from(trainingQueue)
	]);

	if (!game) return null;

	const nationIds = new Set(nationRows.map((n) => n.id));
	const gameTraining = trainingRows.filter((t) => nationIds.has(t.nationId));

	return {
		...game,
		nations: nationRows.map((nation) => ({
			...nation,
			provinces: provinceRows.filter((p) => p.nationId === nation.id),
			divisions: divisionRows.filter((d) => d.nationId === nation.id)
		})),
		// Provinces without an owner still need to render on the map.
		unclaimedProvinces: provinceRows.filter((p) => !p.nationId || !nationIds.has(p.nationId)),
		trainingQueue: gameTraining
	};
}

export type GameState = NonNullable<Awaited<ReturnType<typeof loadGameState>>>;
