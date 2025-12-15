// src/routes/game/stream/+server.ts
import { produce } from 'sveltekit-sse';
import { db } from '$lib/server/db';
import { games, nations, provinces, divisions } from '$lib/server/schema';
import { eq } from 'drizzle-orm';

export async function GET({ url }) {
	const gameId = url.searchParams.get('gameId');

	if (!gameId) {
		return new Response('Missing gameId', { status: 400 });
	}

	return produce(async ({ emit }) => {
		const interval = setInterval(async () => {
			try {
				// Get complete game state
				const [game] = await db.select().from(games).where(eq(games.id, gameId)).limit(1);

				if (!game) {
					clearInterval(interval);
					return;
				}

				// Get all nations with their provinces and divisions
				const nationsData = await db.select().from(nations).where(eq(nations.gameId, gameId));

				const enrichedNations = await Promise.all(
					nationsData.map(async (nation) => {
						const provincesData = await db
							.select()
							.from(provinces)
							.where(eq(provinces.nationId, nation.id));

						const divisionsData = await db
							.select()
							.from(divisions)
							.where(eq(divisions.nationId, nation.id));

						return {
							...nation,
							provinces: provincesData,
							divisions: divisionsData
						};
					})
				);

				// Get training queue
				const trainingQueue = await getTrainingQueueForGame(gameId);

				const gameState = {
					...game,
					nations: enrichedNations,
					trainingQueue
				};

				await emit('game-state', JSON.stringify(gameState));
			} catch (error) {
				console.error('Error in SSE stream:', error);
			}
		}, 1000); // Update every second

		return () => {
			clearInterval(interval);
		};
	});
}
