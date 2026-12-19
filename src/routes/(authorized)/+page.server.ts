// src/routes/(authorized)/+page.server.ts
import type { PageServerLoad } from './$types';
import { db } from '#lib/server/db.ts';
import { eq } from 'drizzle-orm';
import * as schema from '#lib/server/schema.ts';
import { createEuropeGame } from '#lib/server/gameSetup.ts';
import { loadGameState } from '#lib/server/gameState.ts';
import { logEvent } from '#lib/server/telemetry.ts';

export const load: PageServerLoad = async ({ locals }) => {
	const user = locals.user;

	if (!user) {
		return { game: null, playerNation: null, user: null };
	}

	const userGames = await db
		.select()
		.from(schema.games)
		.where(eq(schema.games.hostId, user.id))
		.limit(1);

	let game;
	let playerNation;

	if (userGames.length === 0) {
		game = await createEuropeGame(db, user.id);
		await logEvent({ type: 'game.created', userId: user.id, gameId: game.id });

		const nationRows = await db
			.select()
			.from(schema.nations)
			.where(eq(schema.nations.gameId, game.id));
		playerNation = nationRows.find((n) => n.tag === 'GER') ?? nationRows[0];

		if (playerNation) {
			await db
				.update(schema.nations)
				.set({ playerId: user.id })
				.where(eq(schema.nations.id, playerNation.id));
			playerNation = { ...playerNation, playerId: user.id };
		}
	} else {
		game = userGames[0];

		const nationRows = await db
			.select()
			.from(schema.nations)
			.where(eq(schema.nations.gameId, game.id));
		playerNation = nationRows.find((n) => n.playerId === user.id);

		if (!playerNation) {
			const availableNation = nationRows.find((n) => n.playerId === null);
			if (availableNation) {
				await db
					.update(schema.nations)
					.set({ playerId: user.id })
					.where(eq(schema.nations.id, availableNation.id));
				playerNation = { ...availableNation, playerId: user.id };
			}
		}
	}

	const gameState = await loadGameState(game.id);

	return {
		game: gameState,
		playerNation,
		user: {
			id: user.id,
			email: user.email,
			name: user.name,
			isAdmin: user.isAdmin
		}
	};
};
