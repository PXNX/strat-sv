/**
 * Seeds a local development/e2e database with three users, a running game and
 * two weeks of telemetry events.
 *
 * Session cookies for the seeded users:
 *   admin  -> admin-session-token
 *   player -> player-session-token
 *   leaver -> leaver-session-token   (throwaway, destroyed by the sign-out test)
 *
 * Run with `bun scripts/seed.ts`, or import `seedDatabase` (used by the e2e
 * global setup so every Playwright run starts from the same fixtures).
 */
import {
	users,
	sessions,
	games,
	nations,
	provinces,
	divisions,
	productionQueue,
	trainingQueue,
	telemetryEvents
} from '#lib/server/schema.ts';
import * as schema from '#lib/server/schema.ts';
import { createEuropeGame } from '#lib/server/gameSetup.ts';
import { encodeHexLowerCase } from '@oslojs/encoding';
import { sha256 } from '@oslojs/crypto/sha2';
import { eq, inArray } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { existsSync } from 'node:fs';

export const SEED_USERS = {
	admin: {
		id: 'seed-admin',
		email: 'admin@strat.local',
		name: 'Ada Admin',
		token: 'admin-session-token'
	},
	player: {
		id: 'seed-player',
		email: 'player@strat.local',
		name: 'Pat Player',
		token: 'player-session-token'
	},
	// Throwaway account for destructive tests (sign out).
	leaver: {
		id: 'seed-leaver',
		email: 'leaver@strat.local',
		name: 'Lee Leaver',
		token: 'leaver-session-token'
	}
};

function hashToken(token: string) {
	return encodeHexLowerCase(sha256(new TextEncoder().encode(token)));
}

export async function seedDatabase() {
	// Scripts run outside the SvelteKit pipeline: load .env and use a plain
	// drizzle client instead of the app's db module.
	if (existsSync('.env')) process.loadEnvFile('.env');

	const client = postgres(
		process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:54329/strat'
	);
	const db = drizzle(client, { schema });

	try {
		// Start from a clean slate for the seeded accounts. Games and their
		// children are removed explicitly so this works with older FK rules
		// that don't cascade.
		await db.delete(telemetryEvents);

		const seedUserIds = [SEED_USERS.admin.id, SEED_USERS.player.id, SEED_USERS.leaver.id];
		const seededGames = await db
			.select({ id: games.id })
			.from(games)
			.where(inArray(games.hostId, seedUserIds));
		const gameIds = seededGames.map((game) => game.id);

		if (gameIds.length > 0) {
			const seededNations = await db
				.select({ id: nations.id })
				.from(nations)
				.where(inArray(nations.gameId, gameIds));
			const nationIds = seededNations.map((nation) => nation.id);

			await db.delete(divisions).where(inArray(divisions.gameId, gameIds));
			if (nationIds.length > 0) {
				await db.delete(trainingQueue).where(inArray(trainingQueue.nationId, nationIds));
				await db.delete(productionQueue).where(inArray(productionQueue.nationId, nationIds));
			}
			await db.delete(provinces).where(inArray(provinces.gameId, gameIds));
			await db.delete(nations).where(inArray(nations.gameId, gameIds));
			await db.delete(games).where(inArray(games.id, gameIds));
		}

		await db.delete(users).where(inArray(users.id, seedUserIds));

		await db.insert(users).values([
			{
				id: SEED_USERS.admin.id,
				email: SEED_USERS.admin.email,
				name: SEED_USERS.admin.name,
				isAdmin: true
			},
			{
				id: SEED_USERS.player.id,
				email: SEED_USERS.player.email,
				name: SEED_USERS.player.name,
				isAdmin: false
			},
			{
				id: SEED_USERS.leaver.id,
				email: SEED_USERS.leaver.email,
				name: SEED_USERS.leaver.name,
				isAdmin: false
			}
		]);

		const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
		await db.insert(sessions).values([
			{ id: hashToken(SEED_USERS.admin.token), userId: SEED_USERS.admin.id, expiresAt },
			{ id: hashToken(SEED_USERS.player.token), userId: SEED_USERS.player.id, expiresAt },
			{ id: hashToken(SEED_USERS.leaver.token), userId: SEED_USERS.leaver.id, expiresAt }
		]);

		const game = await createEuropeGame(db, SEED_USERS.admin.id);
		const nationRows = await db.select().from(nations).where(eq(nations.gameId, game.id));
		const germany = nationRows.find((n) => n.tag === 'GER');
		const france = nationRows.find((n) => n.tag === 'FRA');

		if (germany) {
			await db
				.update(nations)
				.set({ playerId: SEED_USERS.admin.id })
				.where(eq(nations.id, germany.id));
		}
		if (france) {
			await db
				.update(nations)
				.set({ playerId: SEED_USERS.player.id })
				.where(eq(nations.id, france.id));
		}

		// One division in training so the queue has content.
		if (germany) {
			const [germanProvince] = await db
				.select()
				.from(provinces)
				.where(eq(provinces.nationId, germany.id))
				.limit(1);

			if (germanProvince) {
				await db.insert(trainingQueue).values({
					nationId: germany.id,
					divisionName: `${germanProvince.name} Division`,
					template: { infantry_equipment: 1000, artillery: 50, tanks: 0 },
					provinceId: germanProvince.id,
					progress: 40
				});
			}
		}

		// Two weeks of activity for the telemetry dashboard.
		const eventTypes = [
			'auth.login',
			'factory.built',
			'training.started',
			'division.moved',
			'production.updated'
		];
		const events: (typeof telemetryEvents.$inferInsert)[] = [];

		for (let day = 13; day >= 0; day--) {
			const count = 3 + ((day * 7) % 9);
			for (let i = 0; i < count; i++) {
				events.push({
					type: eventTypes[(day + i) % eventTypes.length],
					userId: i % 3 === 0 ? SEED_USERS.player.id : SEED_USERS.admin.id,
					gameId: game.id,
					payload: {},
					createdAt: new Date(Date.now() - day * 86_400_000 - i * 3_600_000)
				});
			}
		}

		await db.insert(telemetryEvents).values(events);

		console.log(`Seeded users, game "${game.name}" and ${events.length} telemetry events.`);
	} finally {
		await client.end();
	}
}

if (import.meta.main) {
	await seedDatabase();
	process.exit(0);
}
