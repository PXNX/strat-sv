import { beforeEach, describe, expect, it, vi } from 'vitest';

const dbMock = vi.hoisted(() => {
	type UpdateCall = { table: unknown; values: Record<string, unknown> };

	const state: {
		selectQueue: unknown[][];
		selectTables: unknown[];
		updates: UpdateCall[];
	} = { selectQueue: [], selectTables: [], updates: [] };

	type SelectChain = {
		from(table: unknown): SelectChain;
		where(...args: unknown[]): SelectChain;
		limit(count?: number): Promise<unknown[]>;
	};

	const db = {
		select() {
			let table: unknown;
			const chain: SelectChain = {
				from(nextTable) {
					table = nextTable;
					return chain;
				},
				where() {
					return chain;
				},
				async limit() {
					state.selectTables.push(table);
					return state.selectQueue.shift() ?? [];
				}
			};
			return chain;
		},
		update(table: unknown) {
			return {
				set(values: Record<string, unknown>) {
					return {
						async where() {
							state.updates.push({ table, values });
						}
					};
				}
			};
		}
	};

	const reset = () => {
		state.selectQueue.length = 0;
		state.selectTables.length = 0;
		state.updates.length = 0;
	};

	return { db, state, reset };
});

const telemetryMock = vi.hoisted(() => ({ logEvent: vi.fn() }));

vi.mock('#lib/server/db.ts', () => ({ db: dbMock.db }));
vi.mock('#lib/server/telemetry.ts', () => ({ logEvent: telemetryMock.logEvent }));

import { POST } from './+server.ts';

type RouteEvent = Parameters<typeof POST>[0];

const USER = { id: 'user-1' };

const DEFAULT_ALLOCATION = {
	infantry_equipment: 50,
	artillery: 20,
	tanks: 20,
	planes: 10,
	ships: 0
};

function makeEvent(body: unknown, user: { id: string } | null = USER): RouteEvent {
	return {
		request: new Request('http://localhost/api/game/update-production', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(body)
		}),
		locals: { user }
	} as unknown as RouteEvent;
}

async function post(body: unknown, user: { id: string } | null = USER) {
	const response = await POST(makeEvent(body, user));
	return { response, json: (await response.json()) as Record<string, unknown> };
}

function nationRow(overrides: Record<string, unknown> = {}) {
	return {
		id: 'nation-1',
		name: 'Testland',
		playerId: USER.id,
		productionAllocation: DEFAULT_ALLOCATION,
		...overrides
	};
}

const validBody = {
	gameId: 'game-1',
	nationId: 'nation-1',
	equipmentType: 'tanks',
	percentage: 10
};

beforeEach(() => {
	dbMock.reset();
	telemetryMock.logEvent.mockClear();
});

describe('POST /api/game/update-production', () => {
	it('returns 401 without a user and does not touch the database', async () => {
		const { response, json } = await post(validBody, null);

		expect(response.status).toBe(401);
		expect(json).toEqual({ error: 'Unauthorized' });
		expect(dbMock.state.selectTables).toHaveLength(0);
		expect(dbMock.state.updates).toHaveLength(0);
		expect(telemetryMock.logEvent).not.toHaveBeenCalled();
	});

	it('returns 400 for an unknown equipment type', async () => {
		const { response, json } = await post({ ...validBody, equipmentType: 'lasers' });

		expect(response.status).toBe(400);
		expect(json).toEqual({ error: 'Unknown equipment type' });
		expect(dbMock.state.selectTables).toHaveLength(0);
	});

	it.each([
		['negative', -1],
		['above 100', 101],
		['a string', '50'],
		['null', null]
	])('returns 400 for an invalid percentage (%s)', async (_label, percentage) => {
		const { response, json } = await post({ ...validBody, percentage });

		expect(response.status).toBe(400);
		expect(json).toEqual({ error: 'Invalid percentage' });
		expect(dbMock.state.selectTables).toHaveLength(0);
	});

	it('returns 404 when the nation does not exist', async () => {
		dbMock.state.selectQueue.push([]);

		const { response, json } = await post(validBody);

		expect(response.status).toBe(404);
		expect(json).toEqual({ error: 'Nation not found' });
		expect(dbMock.state.updates).toHaveLength(0);
	});

	it('returns 403 when the nation belongs to another player', async () => {
		dbMock.state.selectQueue.push([nationRow({ playerId: 'someone-else' })]);

		const { response, json } = await post(validBody);

		expect(response.status).toBe(403);
		expect(json).toEqual({ error: 'Not your nation' });
		expect(dbMock.state.updates).toHaveLength(0);
		expect(telemetryMock.logEvent).not.toHaveBeenCalled();
	});

	it('updates the allocation and returns it on success', async () => {
		dbMock.state.selectQueue.push([nationRow()]);

		const { response, json } = await post(validBody);

		expect(response.status).toBe(200);
		expect(json).toEqual({
			success: true,
			allocation: { ...DEFAULT_ALLOCATION, tanks: 10 }
		});

		expect(dbMock.state.updates).toHaveLength(1);
		expect(dbMock.state.updates[0].values).toEqual({
			productionAllocation: { ...DEFAULT_ALLOCATION, tanks: 10 }
		});

		expect(telemetryMock.logEvent).toHaveBeenCalledTimes(1);
		expect(telemetryMock.logEvent).toHaveBeenCalledWith({
			type: 'production.updated',
			userId: USER.id,
			gameId: 'game-1',
			payload: { equipmentType: 'tanks', percentage: 10, nation: 'Testland' }
		});
	});

	it('falls back to the default allocation when the nation has none', async () => {
		dbMock.state.selectQueue.push([nationRow({ productionAllocation: null })]);

		const { response, json } = await post({
			...validBody,
			equipmentType: 'infantry_equipment',
			percentage: 40
		});

		expect(response.status).toBe(200);
		expect(json).toEqual({
			success: true,
			allocation: { ...DEFAULT_ALLOCATION, infantry_equipment: 40 }
		});
	});

	it('normalizes the other allocations when the total exceeds 100%', async () => {
		dbMock.state.selectQueue.push([nationRow()]);

		const { response, json } = await post({
			...validBody,
			equipmentType: 'infantry_equipment',
			percentage: 80
		});

		// infantry 80 + remaining 20 split proportionally over 20/20/10/0 (of 50).
		const expected = {
			infantry_equipment: 80,
			artillery: 8,
			tanks: 8,
			planes: 4,
			ships: 0
		};

		expect(response.status).toBe(200);
		expect(json).toEqual({ success: true, allocation: expected });
		expect(dbMock.state.updates[0].values).toEqual({ productionAllocation: expected });

		const allocation = json.allocation as Record<string, number>;
		const total = Object.values(allocation).reduce((sum, value) => sum + value, 0);
		expect(total).toBeLessThanOrEqual(100);
	});

	it('zeroes the other allocations when one type takes 100%', async () => {
		dbMock.state.selectQueue.push([nationRow()]);

		const { response, json } = await post({
			...validBody,
			equipmentType: 'planes',
			percentage: 100
		});

		expect(response.status).toBe(200);
		expect(json).toEqual({
			success: true,
			allocation: {
				infantry_equipment: 0,
				artillery: 0,
				tanks: 0,
				planes: 100,
				ships: 0
			}
		});
	});
});
