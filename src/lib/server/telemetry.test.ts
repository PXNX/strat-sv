import { describe, expect, it, vi } from 'vitest';

vi.mock('#lib/server/db.ts', () => ({ db: {} }));

import {
	bucketEventsByDay,
	countByType,
	equipmentTotals,
	summarizeGames,
	summarizeNations
} from './telemetry.ts';

// Fixed reference point: 2026-01-03 15:30 UTC. The 14-day window therefore
// spans 2025-12-21 .. 2026-01-03 and crosses a month and a year boundary.
const NOW = new Date('2026-01-03T15:30:00.000Z');

describe('bucketEventsByDay', () => {
	it('returns `days` consecutive UTC buckets, oldest first, ending today', () => {
		const buckets = bucketEventsByDay([], 14, NOW);

		expect(buckets).toHaveLength(14);
		expect(buckets[0]).toEqual({ date: '2025-12-21', count: 0 });
		expect(buckets[13]).toEqual({ date: '2026-01-03', count: 0 });
	});

	it('counts events per day and drops events outside the window', () => {
		const events = [
			// Day before the window starts.
			{ type: 'auth.login', createdAt: new Date('2025-12-20T23:59:59.999Z') },
			// First day of the window, exactly at midnight.
			{ type: 'auth.login', createdAt: new Date('2025-12-21T00:00:00.000Z') },
			{ type: 'game.created', createdAt: new Date('2025-12-21T23:59:59.999Z') },
			{ type: 'game.created', createdAt: new Date('2025-12-25T12:00:00.000Z') },
			// UTC day boundary around New Year: both belong to 2026-01-01.
			{ type: 'nation.updated', createdAt: new Date('2026-01-01T00:00:00.000Z') },
			{ type: 'nation.updated', createdAt: new Date('2026-01-01T23:59:59.999Z') },
			// Today, including an event later than `now` but on the same UTC day.
			{ type: 'division.created', createdAt: new Date('2026-01-03T00:00:00.000Z') },
			{ type: 'division.created', createdAt: new Date('2026-01-03T23:59:59.999Z') },
			// Day after the window ends.
			{ type: 'division.created', createdAt: new Date('2026-01-04T00:00:00.000Z') }
		];

		const byDate = Object.fromEntries(
			bucketEventsByDay(events, 14, NOW).map((bucket) => [bucket.date, bucket.count])
		);

		expect(byDate).toEqual({
			'2025-12-21': 2,
			'2025-12-22': 0,
			'2025-12-23': 0,
			'2025-12-24': 0,
			'2025-12-25': 1,
			'2025-12-26': 0,
			'2025-12-27': 0,
			'2025-12-28': 0,
			'2025-12-29': 0,
			'2025-12-30': 0,
			'2025-12-31': 0,
			'2026-01-01': 2,
			'2026-01-02': 0,
			'2026-01-03': 2
		});
	});

	it('accepts ISO strings and epoch millisecond timestamps', () => {
		const buckets = bucketEventsByDay(
			[
				{ type: 'auth.login', createdAt: '2026-01-02T00:00:00.000Z' },
				{ type: 'auth.login', createdAt: Date.parse('2026-01-02T12:34:56.000Z') }
			],
			14,
			NOW
		);

		expect(buckets.find((bucket) => bucket.date === '2026-01-02')).toEqual({
			date: '2026-01-02',
			count: 2
		});
	});

	it('honours a custom window size', () => {
		const buckets = bucketEventsByDay(
			[
				{ type: 'auth.login', createdAt: new Date('2026-01-01T10:00:00.000Z') },
				{ type: 'auth.login', createdAt: new Date('2026-01-03T10:00:00.000Z') },
				// Outside the 3-day window.
				{ type: 'auth.login', createdAt: new Date('2025-12-31T10:00:00.000Z') }
			],
			3,
			NOW
		);

		expect(buckets).toEqual([
			{ date: '2026-01-01', count: 1 },
			{ date: '2026-01-02', count: 0 },
			{ date: '2026-01-03', count: 1 }
		]);
	});

	it('supports a single-day window', () => {
		const buckets = bucketEventsByDay(
			[
				{ type: 'auth.login', createdAt: new Date('2026-01-03T00:00:00.000Z') },
				{ type: 'auth.login', createdAt: new Date('2026-01-02T23:59:59.999Z') }
			],
			1,
			NOW
		);

		expect(buckets).toEqual([{ date: '2026-01-03', count: 1 }]);
	});
});

describe('countByType', () => {
	it('counts events per type and sorts the most frequent first', () => {
		const events = [
			{ type: 'auth.login', createdAt: 0 },
			{ type: 'game.created', createdAt: 0 },
			{ type: 'auth.login', createdAt: 0 },
			{ type: 'nation.updated', createdAt: 0 },
			{ type: 'auth.login', createdAt: 0 },
			{ type: 'nation.updated', createdAt: 0 }
		];

		expect(countByType(events)).toEqual([
			{ type: 'auth.login', count: 3 },
			{ type: 'nation.updated', count: 2 },
			{ type: 'game.created', count: 1 }
		]);
	});

	it('returns an empty list when there are no events', () => {
		expect(countByType([])).toEqual([]);
	});
});

type NationInput = Parameters<typeof summarizeNations>[0][number];

function nation(overrides: Partial<NationInput> & { id: string }): NationInput {
	return {
		name: 'Nation',
		tag: 'NTN',
		color: '#000000',
		playerId: null,
		manpower: null,
		politicalPower: null,
		civFactories: null,
		milFactories: null,
		stability: null,
		warSupport: null,
		equipmentStockpile: null,
		...overrides
	};
}

describe('summarizeNations', () => {
	const nations = [
		nation({
			id: 'n1',
			name: 'France',
			tag: 'FRA',
			color: '#0055a4',
			playerId: 'u1',
			manpower: 120,
			politicalPower: 45,
			civFactories: 4,
			milFactories: 3,
			stability: 0.6,
			warSupport: 0.5,
			equipmentStockpile: { infantry: 10, artillery: 5 }
		}),
		nation({
			id: 'n2',
			name: 'Germany',
			tag: 'GER',
			color: '#dd0000',
			playerId: null,
			equipmentStockpile: null
		}),
		nation({
			id: 'n3',
			name: 'Italy',
			tag: 'ITA',
			color: '#008c45',
			playerId: 'u-unknown',
			equipmentStockpile: { infantry: 1 }
		})
	];
	const provinces = [
		{ nationId: 'n1' },
		{ nationId: 'n1' },
		{ nationId: 'n2' },
		{ nationId: null }
	];
	const divisions = [{ nationId: 'n1' }, { nationId: 'n3' }, { nationId: null }];
	const training = [{ nationId: 'n1' }, { nationId: 'n1' }, { nationId: 'n2' }];
	const emailById = new Map([['u1', 'alice@example.com']]);

	it('maps nation stats and joins province, division and training counts', () => {
		const result = summarizeNations(nations, provinces, divisions, training, emailById);

		expect(result[0]).toEqual({
			id: 'n1',
			name: 'France',
			tag: 'FRA',
			color: '#0055a4',
			playerEmail: 'alice@example.com',
			provinces: 2,
			divisions: 1,
			training: 2,
			manpower: 120,
			politicalPower: 45,
			civFactories: 4,
			milFactories: 3,
			stability: 0.6,
			warSupport: 0.5,
			equipment: 15
		});
	});

	it('defaults missing numeric fields to zero', () => {
		const [, italy, germany] = summarizeNations(nations, provinces, divisions, training, emailById);

		expect(italy).toMatchObject({
			id: 'n3',
			manpower: 0,
			politicalPower: 0,
			civFactories: 0,
			milFactories: 0,
			stability: 0,
			warSupport: 0
		});
		expect(germany).toMatchObject({
			id: 'n2',
			provinces: 1,
			divisions: 0,
			training: 1,
			equipment: 0
		});
	});

	it('resolves player emails and keeps null for unknown players or emails', () => {
		const byId = new Map(
			summarizeNations(nations, provinces, divisions, training, emailById).map((row) => [
				row.id,
				row
			])
		);

		expect(byId.get('n1')?.playerEmail).toBe('alice@example.com');
		// No player assigned.
		expect(byId.get('n2')?.playerEmail).toBeNull();
		// Player assigned but missing from the email lookup.
		expect(byId.get('n3')?.playerEmail).toBeNull();
	});

	it('sorts nations by equipment, highest first', () => {
		const result = summarizeNations(nations, provinces, divisions, training, emailById);

		expect(result.map((row) => row.id)).toEqual(['n1', 'n3', 'n2']);
	});

	it('returns an empty list when there are no nations', () => {
		expect(summarizeNations([], [], [], [], new Map())).toEqual([]);
	});
});

describe('equipmentTotals', () => {
	it('sums each equipment type across nations and ignores null stockpiles', () => {
		const totals = equipmentTotals([
			{ equipmentStockpile: { infantry: 10, artillery: 2 } },
			{ equipmentStockpile: { infantry: 5, tanks: 1 } },
			{ equipmentStockpile: null }
		]);

		expect(totals).toEqual({ infantry: 15, artillery: 2, tanks: 1 });
	});

	it('returns an empty object when there is nothing to sum', () => {
		expect(equipmentTotals([])).toEqual({});
		expect(equipmentTotals([{ equipmentStockpile: null }])).toEqual({});
	});
});

describe('summarizeGames', () => {
	const createdAt = new Date('2025-12-01T08:00:00.000Z');
	const games = [
		{
			id: 'g1',
			name: 'Europe 1936',
			status: 'running',
			currentTick: 42,
			speed: 2,
			createdAt
		},
		// Every optional column missing.
		{ id: 'g2', name: 'Sandbox', status: null, currentTick: null, speed: null, createdAt: null }
	];
	const nations = [
		{ gameId: 'g1', playerId: 'u1', civFactories: 3, milFactories: 2 },
		{ gameId: 'g1', playerId: null, civFactories: 1, milFactories: null },
		{ gameId: 'g2', playerId: 'u2', civFactories: null, milFactories: null },
		// Not attached to any game.
		{ gameId: null, playerId: 'u3', civFactories: 9, milFactories: 9 }
	];
	const divisions = [{ gameId: 'g1' }, { gameId: 'g1' }, { gameId: 'g2' }, { gameId: null }];
	const training = [
		{ nationId: 'n1' },
		{ nationId: 'n1' },
		{ nationId: 'n2' },
		// Nation that is not part of any game.
		{ nationId: 'n-orphan' }
	];
	const nationGame = new Map([
		['n1', 'g1'],
		['n2', 'g2']
	]);

	it('summarizes a running game with nations, players, divisions, training and factories', () => {
		const [game] = summarizeGames(games, nations, divisions, training, nationGame);

		expect(game).toEqual({
			id: 'g1',
			name: 'Europe 1936',
			status: 'running',
			tick: 42,
			speed: 2,
			createdAt,
			nations: 2,
			humanPlayers: 1,
			divisions: 2,
			training: 2,
			factories: 6
		});
	});

	it('falls back to defaults when game columns are null', () => {
		const [, game] = summarizeGames(games, nations, divisions, training, nationGame);

		expect(game).toEqual({
			id: 'g2',
			name: 'Sandbox',
			status: 'unknown',
			tick: 0,
			speed: 1,
			createdAt: null,
			nations: 1,
			humanPlayers: 1,
			divisions: 1,
			training: 1,
			factories: 0
		});
	});

	it('returns an empty list when there are no games', () => {
		expect(summarizeGames([], [], [], [], new Map())).toEqual([]);
	});
});
