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
import { nations, provinces } from '#lib/server/schema.ts';

type RouteEvent = Parameters<typeof POST>[0];

const USER = { id: 'user-1' };

const validBody = {
	gameId: 'game-1',
	nationId: 'nation-1',
	provinceId: 7,
	type: 'civ'
};

function makeEvent(body: unknown, user: { id: string } | null = USER): RouteEvent {
	return {
		request: new Request('http://localhost/api/game/build-factory', {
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
		politicalPower: 25,
		civFactories: 4,
		milFactories: 1,
		...overrides
	};
}

function provinceRow(overrides: Record<string, unknown> = {}) {
	return {
		id: 7,
		nationId: 'nation-1',
		industry: 3,
		...overrides
	};
}

beforeEach(() => {
	dbMock.reset();
	telemetryMock.logEvent.mockClear();
});

describe('POST /api/game/build-factory', () => {
	it('returns 401 without a user and does not touch the database', async () => {
		const { response, json } = await post(validBody, null);

		expect(response.status).toBe(401);
		expect(json).toEqual({ error: 'Unauthorized' });
		expect(dbMock.state.selectTables).toHaveLength(0);
		expect(dbMock.state.updates).toHaveLength(0);
		expect(telemetryMock.logEvent).not.toHaveBeenCalled();
	});

	it('returns 400 for an invalid factory type before querying', async () => {
		const { response, json } = await post({ ...validBody, type: 'nuclear' });

		expect(response.status).toBe(400);
		expect(json).toEqual({ error: 'Invalid factory type' });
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

	it('returns 400 when the province does not exist', async () => {
		dbMock.state.selectQueue.push([nationRow()], []);

		const { response, json } = await post(validBody);

		expect(response.status).toBe(400);
		expect(json).toEqual({ error: 'Invalid province' });
		expect(dbMock.state.updates).toHaveLength(0);
	});

	it('returns 400 when the province belongs to another nation', async () => {
		dbMock.state.selectQueue.push([nationRow()], [provinceRow({ nationId: 'nation-2' })]);

		const { response, json } = await post(validBody);

		expect(response.status).toBe(400);
		expect(json).toEqual({ error: 'Invalid province' });
		expect(dbMock.state.updates).toHaveLength(0);
	});

	it('returns 400 when political power is insufficient', async () => {
		dbMock.state.selectQueue.push([nationRow({ politicalPower: 9 })], [provinceRow()]);

		const { response, json } = await post(validBody);

		expect(response.status).toBe(400);
		expect(json).toEqual({ error: 'Not enough political power' });
		expect(dbMock.state.updates).toHaveLength(0);
		expect(telemetryMock.logEvent).not.toHaveBeenCalled();
	});

	it('treats a missing political power value as zero', async () => {
		dbMock.state.selectQueue.push([nationRow({ politicalPower: null })], [provinceRow()]);

		const { response, json } = await post(validBody);

		expect(response.status).toBe(400);
		expect(json).toEqual({ error: 'Not enough political power' });
		expect(dbMock.state.updates).toHaveLength(0);
	});

	it('builds a civilian factory on success', async () => {
		dbMock.state.selectQueue.push([nationRow()], [provinceRow()]);

		const { response, json } = await post(validBody);

		expect(response.status).toBe(200);
		expect(json).toEqual({ success: true, newFactoryCount: 5 });

		expect(dbMock.state.updates).toHaveLength(2);
		expect(dbMock.state.updates[0]).toEqual({
			table: provinces,
			values: { industry: 4 }
		});
		expect(dbMock.state.updates[1]).toEqual({
			table: nations,
			values: { politicalPower: 15, civFactories: 5, milFactories: 1 }
		});

		expect(telemetryMock.logEvent).toHaveBeenCalledTimes(1);
		expect(telemetryMock.logEvent).toHaveBeenCalledWith({
			type: 'factory.built',
			userId: USER.id,
			gameId: 'game-1',
			payload: { type: 'civ', provinceId: 7, nation: 'Testland' }
		});
	});

	it('builds a military factory on success and defaults missing counters', async () => {
		dbMock.state.selectQueue.push(
			[nationRow({ politicalPower: 10, civFactories: 2, milFactories: 3 })],
			[provinceRow({ industry: null })]
		);

		const { response, json } = await post({ ...validBody, type: 'mil' });

		expect(response.status).toBe(200);
		expect(json).toEqual({ success: true, newFactoryCount: 4 });

		expect(dbMock.state.updates[0]).toEqual({
			table: provinces,
			values: { industry: 1 }
		});
		expect(dbMock.state.updates[1]).toEqual({
			table: nations,
			values: { politicalPower: 0, civFactories: 2, milFactories: 4 }
		});

		expect(telemetryMock.logEvent).toHaveBeenCalledWith(
			expect.objectContaining({
				type: 'factory.built',
				payload: { type: 'mil', provinceId: 7, nation: 'Testland' }
			})
		);
	});
});
