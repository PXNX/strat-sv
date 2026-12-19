// src/lib/server/telemetry.ts
//
// Activity logging and the aggregates behind the admin dashboard.
// The aggregation helpers are pure so they can be unit tested without a DB.
import { db } from '#lib/server/db.ts';
import {
	telemetryEvents,
	users,
	sessions,
	games,
	nations,
	provinces,
	divisions,
	trainingQueue
} from '#lib/server/schema.ts';
import { desc, gte } from 'drizzle-orm';

export type TelemetryEventInput = {
	type: string;
	userId?: string | null;
	gameId?: string | null;
	payload?: Record<string, unknown>;
};

/**
 * Records an activity event. Telemetry must never break the action it
 * describes, so failures are swallowed after logging.
 */
export async function logEvent(event: TelemetryEventInput): Promise<void> {
	try {
		await db.insert(telemetryEvents).values({
			type: event.type,
			userId: event.userId ?? null,
			gameId: event.gameId ?? null,
			payload: event.payload ?? {}
		});
	} catch (error) {
		console.error(`[telemetry] Could not record "${event.type}":`, error);
	}
}

export type EventLike = { type: string; createdAt: Date | string | number };

export type DayBucket = { date: string; count: number };

/** Counts events per UTC day for the last `days` days (oldest first). */
export function bucketEventsByDay(
	events: EventLike[],
	days = 14,
	now: Date = new Date()
): DayBucket[] {
	const buckets: DayBucket[] = [];
	const cursor = new Date(
		Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - (days - 1))
	);

	for (let i = 0; i < days; i++) {
		buckets.push({ date: cursor.toISOString().slice(0, 10), count: 0 });
		cursor.setUTCDate(cursor.getUTCDate() + 1);
	}

	const index = new Map(buckets.map((bucket, i) => [bucket.date, i]));
	for (const event of events) {
		const key = new Date(event.createdAt).toISOString().slice(0, 10);
		const i = index.get(key);
		if (i !== undefined) buckets[i].count++;
	}

	return buckets;
}

/** Event counts by type, most frequent first. */
export function countByType(events: EventLike[]): { type: string; count: number }[] {
	const counts = new Map<string, number>();
	for (const event of events) counts.set(event.type, (counts.get(event.type) ?? 0) + 1);
	return [...counts.entries()]
		.map(([type, count]) => ({ type, count }))
		.sort((a, b) => b.count - a.count);
}

export type NationRow = {
	id: string;
	name: string;
	tag: string;
	color: string;
	playerEmail: string | null;
	provinces: number;
	divisions: number;
	training: number;
	manpower: number;
	politicalPower: number;
	civFactories: number;
	milFactories: number;
	stability: number;
	warSupport: number;
	equipment: number;
};

export function summarizeNations(
	nationRows: {
		id: string;
		name: string;
		tag: string;
		color: string;
		playerId: string | null;
		manpower: number | null;
		politicalPower: number | null;
		civFactories: number | null;
		milFactories: number | null;
		stability: number | null;
		warSupport: number | null;
		equipmentStockpile: Record<string, number> | null;
	}[],
	provinceRows: { nationId: string | null }[],
	divisionRows: { nationId: string | null }[],
	trainingRows: { nationId: string }[],
	emailById: Map<string, string>
): NationRow[] {
	return nationRows
		.map((nation) => ({
			id: nation.id,
			name: nation.name,
			tag: nation.tag,
			color: nation.color,
			playerEmail: nation.playerId ? (emailById.get(nation.playerId) ?? null) : null,
			provinces: provinceRows.filter((p) => p.nationId === nation.id).length,
			divisions: divisionRows.filter((d) => d.nationId === nation.id).length,
			training: trainingRows.filter((t) => t.nationId === nation.id).length,
			manpower: nation.manpower ?? 0,
			politicalPower: nation.politicalPower ?? 0,
			civFactories: nation.civFactories ?? 0,
			milFactories: nation.milFactories ?? 0,
			stability: nation.stability ?? 0,
			warSupport: nation.warSupport ?? 0,
			equipment: Object.values(nation.equipmentStockpile ?? {}).reduce(
				(sum, value) => sum + (value ?? 0),
				0
			)
		}))
		.sort((a, b) => b.equipment - a.equipment);
}

export type EquipmentTotals = Record<string, number>;

export function equipmentTotals(
	nationRows: { equipmentStockpile: Record<string, number> | null }[]
): EquipmentTotals {
	const totals: EquipmentTotals = {};
	for (const nation of nationRows) {
		for (const [type, amount] of Object.entries(nation.equipmentStockpile ?? {})) {
			totals[type] = (totals[type] ?? 0) + (amount ?? 0);
		}
	}
	return totals;
}

export type GameRow = {
	id: string;
	name: string;
	status: string;
	tick: number;
	speed: number;
	createdAt: Date | null;
	nations: number;
	humanPlayers: number;
	divisions: number;
	training: number;
	factories: number;
};

export function summarizeGames(
	gameRows: {
		id: string;
		name: string;
		status: string | null;
		currentTick: number | null;
		speed: number | null;
		createdAt: Date | null;
	}[],
	nationRows: {
		gameId: string | null;
		playerId: string | null;
		civFactories: number | null;
		milFactories: number | null;
	}[],
	divisionRows: { gameId: string | null }[],
	trainingRows: { nationId: string }[],
	nationGame: Map<string, string>
): GameRow[] {
	return gameRows.map((game) => {
		const gameNations = nationRows.filter((n) => n.gameId === game.id);
		return {
			id: game.id,
			name: game.name,
			status: game.status ?? 'unknown',
			tick: game.currentTick ?? 0,
			speed: game.speed ?? 1,
			createdAt: game.createdAt,
			nations: gameNations.length,
			humanPlayers: gameNations.filter((n) => n.playerId).length,
			divisions: divisionRows.filter((d) => d.gameId === game.id).length,
			training: trainingRows.filter((t) => nationGame.get(t.nationId) === game.id).length,
			factories: gameNations.reduce(
				(sum, n) => sum + (n.civFactories ?? 0) + (n.milFactories ?? 0),
				0
			)
		};
	});
}

export type RecentEvent = {
	id: string;
	type: string;
	userEmail: string | null;
	gameId: string | null;
	createdAt: Date;
};

export async function getAdminTelemetry(now: Date = new Date()) {
	const since = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);

	const [
		userRows,
		sessionRows,
		gameRows,
		nationRows,
		provinceRows,
		divisionRows,
		trainingRows,
		eventRows
	] = await Promise.all([
		db.select().from(users),
		db.select().from(sessions),
		db.select().from(games),
		db.select().from(nations),
		db.select().from(provinces),
		db.select().from(divisions),
		db.select().from(trainingQueue),
		db
			.select()
			.from(telemetryEvents)
			.where(gte(telemetryEvents.createdAt, since))
			.orderBy(desc(telemetryEvents.createdAt))
			.limit(500)
	]);

	const emailById = new Map(userRows.map((u) => [u.id, u.email]));
	const nationGame = new Map(nationRows.map((n) => [n.id, n.gameId ?? '']));

	const activeSessions = sessionRows.filter((s) => s.expiresAt.getTime() > now.getTime());

	return {
		generatedAt: now.toISOString(),
		totals: {
			users: userRows.length,
			admins: userRows.filter((u) => u.isAdmin).length,
			newUsers: userRows.filter((u) => u.createdAt >= since).length,
			sessions: activeSessions.length,
			sessionUsers: new Set(activeSessions.map((s) => s.userId)).size,
			games: gameRows.length,
			runningGames: gameRows.filter((g) => g.status === 'running').length,
			nations: nationRows.length,
			humanNations: nationRows.filter((n) => n.playerId).length,
			divisions: divisionRows.length,
			provinces: provinceRows.length,
			training: trainingRows.length,
			events: eventRows.length
		},
		eventsByDay: bucketEventsByDay(eventRows, 14, now),
		usersByDay: bucketEventsByDay(
			userRows.map((u) => ({ type: 'user.created', createdAt: u.createdAt })),
			14,
			now
		),
		eventTypes: countByType(eventRows),
		equipmentTotals: equipmentTotals(nationRows),
		gameRows: summarizeGames(gameRows, nationRows, divisionRows, trainingRows, nationGame),
		nationRows: summarizeNations(nationRows, provinceRows, divisionRows, trainingRows, emailById),
		recentEvents: eventRows.slice(0, 40).map((event) => ({
			id: event.id,
			type: event.type,
			userEmail: event.userId ? (emailById.get(event.userId) ?? null) : null,
			gameId: event.gameId,
			createdAt: event.createdAt
		})) satisfies RecentEvent[],
		userRows: userRows
			.map((u) => ({
				id: u.id,
				email: u.email,
				name: u.name,
				picture: u.picture,
				isAdmin: u.isAdmin,
				createdAt: u.createdAt,
				nation: nationRows.find((n) => n.playerId === u.id)?.name ?? null
			}))
			.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
	};
}

export type AdminTelemetry = Awaited<ReturnType<typeof getAdminTelemetry>>;
