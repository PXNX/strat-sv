// src/routes/(authorized)/game/stream/+server.ts
import { produce } from 'sveltekit-sse';
import { db } from '#lib/server/db.ts';
import { games } from '#lib/server/schema.ts';
import { eq } from 'drizzle-orm';
import { loadGameState } from '#lib/server/gameState.ts';
import type { RequestHandler } from './$types';

const handler: RequestHandler = async ({ url, locals }) => {
	if (!locals.user) {
		return new Response('Unauthorized', { status: 401 });
	}

	const gameId = url.searchParams.get('gameId');

	if (!gameId) {
		return new Response('Missing gameId', { status: 400 });
	}

	const [game] = await db.select().from(games).where(eq(games.id, gameId)).limit(1);
	if (!game || (game.hostId !== locals.user.id && !locals.user.isAdmin)) {
		return new Response('Forbidden', { status: 403 });
	}

	return produce(async ({ emit }) => {
		const interval = setInterval(async () => {
			try {
				const gameState = await loadGameState(gameId);
				if (!gameState) {
					clearInterval(interval);
					return;
				}
				await emit('game-state', JSON.stringify(gameState));
			} catch (error) {
				console.error('Error in SSE stream:', error);
			}
		}, 1000);

		return () => {
			clearInterval(interval);
		};
	});
};

// sveltekit-sse's source() posts by default; GET is kept for curl/debugging.
export const POST: RequestHandler = handler;
export const GET: RequestHandler = handler;
