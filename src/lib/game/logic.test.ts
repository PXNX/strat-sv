import { describe, it, expect } from 'vitest';
import {
	DEFAULT_ALLOCATION,
	DEFAULT_STOCKPILE,
	DIVISION_TEMPLATES,
	getTemplate,
	computeEquipmentProduction,
	normalizeAllocation,
	totalAllocation,
	canAfford,
	ticksUntilAffordable,
	applyProduction,
	tickNation,
	reserveEquipment,
	formatNumber,
	formatTicks,
	formatMinutesRemaining,
	formatGameDate,
	pointsToPath,
	terrainColor,
	equipmentColor,
	equipmentLabel,
	provinceFill,
	computeAdjacency,
	isValidPath
} from './logic.ts';

describe('getTemplate', () => {
	it('returns the infantry template', () => {
		expect(getTemplate('infantry')).toEqual({ infantry_equipment: 1000, artillery: 50, tanks: 0 });
	});

	it('returns the motorized template', () => {
		expect(getTemplate('motorized')).toEqual({
			infantry_equipment: 1200,
			artillery: 60,
			tanks: 0
		});
	});

	it('returns the armored template', () => {
		expect(getTemplate('armored')).toEqual({ infantry_equipment: 500, artillery: 30, tanks: 50 });
	});

	it('falls back to infantry for unknown keys', () => {
		expect(getTemplate('nonsense')).toEqual(DIVISION_TEMPLATES.infantry);
		expect(getTemplate('')).toEqual(DIVISION_TEMPLATES.infantry);
	});
});

describe('computeEquipmentProduction', () => {
	it('computes per-tick, per-hour output and assigned factories for each type', () => {
		const result = computeEquipmentProduction(10, {
			infantry_equipment: 50,
			artillery: 20,
			tanks: 20,
			planes: 10,
			ships: 0
		});

		expect(result).toEqual({
			infantry_equipment: { perTick: 50, perHour: 3000, factories: 5 },
			artillery: { perTick: 4, perHour: 240, factories: 2 },
			tanks: { perTick: 2, perHour: 120, factories: 2 },
			planes: { perTick: 0, perHour: 0, factories: 1 },
			ships: { perTick: 0, perHour: 0, factories: 0 }
		});
	});

	it('floors fractional output', () => {
		// 3 factories * 50% = 1.5 assigned factories, artillery rate 2 => 3 exactly
		expect(computeEquipmentProduction(3, { artillery: 50 }).artillery).toEqual({
			perTick: 3,
			perHour: 180,
			factories: 1.5
		});
		// 1 factory * 50% = 0.5 assigned, tanks rate 1 => 0.5 floored to 0
		expect(computeEquipmentProduction(1, { tanks: 50 }).tanks).toEqual({
			perTick: 0,
			perHour: 0,
			factories: 0.5
		});
	});

	it('applies the slow rates for planes and ships', () => {
		expect(computeEquipmentProduction(10, { planes: 100 }).planes.perTick).toBe(5);
		expect(computeEquipmentProduction(10, { ships: 100 }).ships.perTick).toBe(2);
	});

	it('treats negative factory counts as zero', () => {
		const result = computeEquipmentProduction(-5, { infantry_equipment: 100 });
		expect(result.infantry_equipment).toEqual({ perTick: 0, perHour: 0, factories: 0 });
	});

	it('treats negative percentages as zero', () => {
		const result = computeEquipmentProduction(10, { infantry_equipment: -25 });
		expect(result.infantry_equipment).toEqual({ perTick: 0, perHour: 0, factories: 0 });
	});

	it('uses a rate of 1 for unknown equipment types', () => {
		expect(computeEquipmentProduction(10, { gold: 50 }).gold).toEqual({
			perTick: 5,
			perHour: 300,
			factories: 5
		});
	});

	it('returns an empty record for an empty allocation', () => {
		expect(computeEquipmentProduction(10, {})).toEqual({});
	});

	it('returns zero output with no factories', () => {
		const result = computeEquipmentProduction(0, { infantry_equipment: 100 });
		expect(result.infantry_equipment).toEqual({ perTick: 0, perHour: 0, factories: 0 });
	});
});

describe('normalizeAllocation', () => {
	it('sets the changed value and keeps the rest when the total stays at or below 100', () => {
		expect(normalizeAllocation({ a: 50, b: 30, c: 20 }, 'a', 40)).toEqual({ a: 40, b: 30, c: 20 });
	});

	it('rescales the other values proportionally when the total exceeds 100', () => {
		// total 130, remaining for b/c is 20, their total is 50 => 12 and 8
		expect(normalizeAllocation({ a: 50, b: 30, c: 20 }, 'a', 80)).toEqual({ a: 80, b: 12, c: 8 });
	});

	it('rescales evenly distributed others', () => {
		// total 140, remaining 50, others 90 => 25 each
		expect(normalizeAllocation({ a: 10, b: 45, c: 45 }, 'a', 50)).toEqual({
			a: 50,
			b: 25,
			c: 25
		});
	});

	it('never lets the rescaled total exceed 100', () => {
		const result = normalizeAllocation({ a: 0, b: 1, c: 1 }, 'a', 99);
		expect(totalAllocation(result)).toBeLessThanOrEqual(100);
		// flooring leaves the total below 100 rather than above it
		expect(result).toEqual({ a: 99, b: 0, c: 0 });
	});

	it('clamps percentages above 100', () => {
		expect(normalizeAllocation({ a: 50, b: 50 }, 'a', 150)).toEqual({ a: 100, b: 0 });
	});

	it('clamps negative percentages to 0', () => {
		expect(normalizeAllocation({ a: 50, b: 50 }, 'a', -10)).toEqual({ a: 0, b: 50 });
	});

	it('rounds percentages to the nearest integer', () => {
		expect(normalizeAllocation({ a: 0 }, 'a', 33.4)).toEqual({ a: 33 });
		expect(normalizeAllocation({ a: 0 }, 'a', 33.5)).toEqual({ a: 34 });
		expect(normalizeAllocation({ a: 0 }, 'a', 66.6)).toEqual({ a: 67 });
	});

	it('adds a key that is not part of the allocation yet', () => {
		// {a:50,b:60} totals 110 => a is rescaled to floor(50/50*40) = 40
		expect(normalizeAllocation({ a: 50 }, 'b', 60)).toEqual({ a: 40, b: 60 });
	});

	it('handles an empty allocation', () => {
		expect(normalizeAllocation({}, 'a', 25)).toEqual({ a: 25 });
	});

	it('does not mutate the input allocation', () => {
		const allocation = { a: 50, b: 50 };
		normalizeAllocation(allocation, 'a', 100);
		expect(allocation).toEqual({ a: 50, b: 50 });
	});
});

describe('totalAllocation', () => {
	it('returns 0 for an empty allocation', () => {
		expect(totalAllocation({})).toBe(0);
	});

	it('sums all values', () => {
		expect(totalAllocation({ a: 10, b: 20, c: 30 })).toBe(60);
	});

	it('sums fractional values', () => {
		expect(totalAllocation({ a: 1.5, b: 2.5 })).toBe(4);
	});

	it('totals the default allocation to exactly 100', () => {
		expect(totalAllocation(DEFAULT_ALLOCATION)).toBe(100);
	});
});

describe('canAfford', () => {
	it('returns true when the stockpile covers the template exactly', () => {
		const stock = {
			infantry_equipment: 1000,
			artillery: 50,
			tanks: 0,
			planes: 0,
			ships: 0
		};
		expect(canAfford(DIVISION_TEMPLATES.infantry, stock)).toBe(true);
	});

	it('returns true with a surplus', () => {
		expect(
			canAfford(DIVISION_TEMPLATES.infantry, {
				infantry_equipment: 5000,
				artillery: 500,
				tanks: 100,
				planes: 10,
				ships: 10
			})
		).toBe(true);
	});

	it('returns false when one equipment type is short', () => {
		expect(
			canAfford(DIVISION_TEMPLATES.infantry, {
				infantry_equipment: 1000,
				artillery: 49,
				tanks: 0,
				planes: 0,
				ships: 0
			})
		).toBe(false);
	});

	it('ignores template entries that need nothing', () => {
		// tanks are 0 in the infantry template, so a missing tanks stock is fine
		expect(
			canAfford(DIVISION_TEMPLATES.infantry, { infantry_equipment: 1000, artillery: 50 })
		).toBe(true);
	});

	it('treats missing stockpile keys as 0', () => {
		expect(canAfford(DIVISION_TEMPLATES.armored, { infantry_equipment: 500, artillery: 30 })).toBe(
			false
		);
	});

	it('returns true for an empty template', () => {
		expect(canAfford({} as never, {})).toBe(true);
	});
});

describe('ticksUntilAffordable', () => {
	it('returns 0 when already affordable', () => {
		expect(ticksUntilAffordable(100, 100, 10)).toBe(0);
		expect(ticksUntilAffordable(100, 150, 10)).toBe(0);
	});

	it('returns 0 when nothing is needed', () => {
		expect(ticksUntilAffordable(0, 0, 0)).toBe(0);
	});

	it('rounds the shortage up to whole ticks', () => {
		expect(ticksUntilAffordable(100, 40, 10)).toBe(6);
		expect(ticksUntilAffordable(10, 0, 3)).toBe(4);
		expect(ticksUntilAffordable(1, 0, 3)).toBe(1);
	});

	it('handles fractional production rates', () => {
		expect(ticksUntilAffordable(10, 0, 0.5)).toBe(20);
	});

	it('returns null when nothing is produced', () => {
		expect(ticksUntilAffordable(100, 40, 0)).toBeNull();
	});

	it('returns null for negative production', () => {
		expect(ticksUntilAffordable(100, 40, -5)).toBeNull();
	});

	it('returns 0 rather than null when affordable without production', () => {
		expect(ticksUntilAffordable(5, 10, 0)).toBe(0);
	});
});

describe('applyProduction', () => {
	it('adds production to the matching stockpile entries', () => {
		const stock = {
			infantry_equipment: 100,
			artillery: 5,
			tanks: 0,
			planes: 0,
			ships: 0
		};
		expect(applyProduction(stock, { infantry_equipment: 50 }, 10)).toEqual({
			infantry_equipment: 150,
			artillery: 5,
			tanks: 0,
			planes: 0,
			ships: 0
		});
	});

	it('does not mutate the input stockpile', () => {
		const stock = { ...DEFAULT_STOCKPILE };
		applyProduction(stock, { infantry_equipment: 50 }, 10);
		expect(stock).toEqual(DEFAULT_STOCKPILE);
	});

	it('leaves the stockpile unchanged with no factories', () => {
		const stock = {
			infantry_equipment: 7,
			artillery: 3,
			tanks: 1,
			planes: 2,
			ships: 4
		};
		expect(applyProduction(stock, DEFAULT_ALLOCATION, 0)).toEqual(stock);
	});

	it('leaves the stockpile unchanged with an empty allocation', () => {
		const stock = {
			infantry_equipment: 7,
			artillery: 3,
			tanks: 1,
			planes: 2,
			ships: 4
		};
		expect(applyProduction(stock, {}, 10)).toEqual(stock);
	});

	it('treats missing stockpile keys as 0', () => {
		const partial = { infantry_equipment: 0, artillery: 0, planes: 0, ships: 0 } as never;
		expect(applyProduction(partial, { tanks: 50 }, 10)).toMatchObject({ tanks: 5 });
	});
});

describe('tickNation', () => {
	it('adds political power, manpower per province and equipment production', () => {
		const result = tickNation(
			{
				politicalPower: 10,
				manpower: 500,
				milFactories: 10,
				equipmentStockpile: {
					infantry_equipment: 100,
					artillery: 0,
					tanks: 0,
					planes: 0,
					ships: 0
				},
				productionAllocation: { infantry_equipment: 50 }
			},
			3
		);

		expect(result.politicalPower).toBe(11);
		expect(result.manpower).toBe(800);
		expect(result.equipmentStockpile).toEqual({
			infantry_equipment: 150,
			artillery: 0,
			tanks: 0,
			planes: 0,
			ships: 0
		});
	});

	it('uses defaults for missing or null fields', () => {
		const result = tickNation(
			{
				politicalPower: null,
				manpower: null,
				milFactories: null,
				equipmentStockpile: null,
				productionAllocation: null
			},
			2
		);

		expect(result.politicalPower).toBe(1);
		expect(result.manpower).toBe(200);
		expect(result.equipmentStockpile).toEqual(DEFAULT_STOCKPILE);
	});

	it('handles an empty nation object', () => {
		const result = tickNation({}, 0);
		expect(result.politicalPower).toBe(1);
		expect(result.manpower).toBe(0);
		expect(result.equipmentStockpile).toEqual(DEFAULT_STOCKPILE);
	});

	it('falls back to the default allocation when none is set', () => {
		const result = tickNation({ milFactories: 10 }, 0);
		expect(result.equipmentStockpile).toEqual({
			infantry_equipment: 50,
			artillery: 4,
			tanks: 2,
			planes: 0,
			ships: 0
		});
	});

	it('does not mutate the shared default stockpile', () => {
		tickNation({ milFactories: 10 }, 0);
		expect(DEFAULT_STOCKPILE).toEqual({
			infantry_equipment: 0,
			artillery: 0,
			tanks: 0,
			planes: 0,
			ships: 0
		});
	});
});

describe('reserveEquipment', () => {
	const stock = {
		infantry_equipment: 2000,
		artillery: 100,
		tanks: 60,
		planes: 5,
		ships: 1
	};

	it('deducts the template from the stockpile', () => {
		expect(reserveEquipment(DIVISION_TEMPLATES.infantry, stock)).toEqual({
			infantry_equipment: 1000,
			artillery: 50,
			tanks: 60,
			planes: 5,
			ships: 1
		});
	});

	it('returns the exact remainder when the stockpile matches exactly', () => {
		expect(
			reserveEquipment(DIVISION_TEMPLATES.infantry, {
				infantry_equipment: 1000,
				artillery: 50,
				tanks: 0,
				planes: 0,
				ships: 0
			})
		).toEqual({ infantry_equipment: 0, artillery: 0, tanks: 0, planes: 0, ships: 0 });
	});

	it('returns null when unaffordable', () => {
		expect(
			reserveEquipment(DIVISION_TEMPLATES.armored, {
				infantry_equipment: 500,
				artillery: 30,
				tanks: 49,
				planes: 0,
				ships: 0
			})
		).toBeNull();
	});

	it('does not mutate the input stockpile', () => {
		const original = { ...stock };
		reserveEquipment(DIVISION_TEMPLATES.infantry, stock);
		expect(stock).toEqual(original);
	});

	it('handles a missing stockpile key for a zero-amount template entry', () => {
		const partial = { infantry_equipment: 1000, artillery: 50 } as never;
		expect(reserveEquipment(DIVISION_TEMPLATES.infantry, partial)).toEqual({
			infantry_equipment: 0,
			artillery: 0,
			tanks: 0
		});
	});
});

describe('formatNumber', () => {
	it('returns 0 for null, undefined and NaN', () => {
		expect(formatNumber(null)).toBe('0');
		expect(formatNumber(undefined)).toBe('0');
		expect(formatNumber(NaN)).toBe('0');
	});

	it('rounds numbers below 1000', () => {
		expect(formatNumber(0)).toBe('0');
		expect(formatNumber(999)).toBe('999');
		expect(formatNumber(42.4)).toBe('42');
		expect(formatNumber(42.5)).toBe('43');
	});

	it('formats thousands with a K suffix', () => {
		expect(formatNumber(1000)).toBe('1.0K');
		expect(formatNumber(1500)).toBe('1.5K');
		expect(formatNumber(1234)).toBe('1.2K');
	});

	it('formats millions with an M suffix', () => {
		expect(formatNumber(1_000_000)).toBe('1.0M');
		expect(formatNumber(1_234_567)).toBe('1.2M');
	});

	it('keeps the sign for negative numbers', () => {
		expect(formatNumber(-999)).toBe('-999');
		expect(formatNumber(-1500)).toBe('-1.5K');
		expect(formatNumber(-1_500_000)).toBe('-1.5M');
	});
});

describe('formatTicks', () => {
	it('returns Never for null and undefined', () => {
		expect(formatTicks(null)).toBe('Never');
		expect(formatTicks(undefined)).toBe('Never');
	});

	it('returns In stock for 0', () => {
		expect(formatTicks(0)).toBe('In stock');
	});

	it('returns Never for non-finite or very large values', () => {
		expect(formatTicks(NaN)).toBe('Never');
		expect(formatTicks(Infinity)).toBe('Never');
		expect(formatTicks(10_001)).toBe('Never');
	});

	it('formats less than an hour as minutes', () => {
		expect(formatTicks(1)).toBe('1m');
		expect(formatTicks(59)).toBe('59m');
	});

	it('formats whole hours without minutes', () => {
		expect(formatTicks(60)).toBe('1h');
		expect(formatTicks(1440)).toBe('24h');
	});

	it('formats hours and minutes together', () => {
		expect(formatTicks(61)).toBe('1h 1m');
		expect(formatTicks(125)).toBe('2h 5m');
		expect(formatTicks(90)).toBe('1h 30m');
	});

	it('formats exactly 10000 ticks', () => {
		expect(formatTicks(10_000)).toBe('166h 40m');
	});
});

describe('formatMinutesRemaining', () => {
	const now = Date.UTC(2026, 0, 1, 12, 0, 0);

	it('formats a future date as minutes remaining', () => {
		expect(formatMinutesRemaining(new Date(now + 10 * 60_000), now)).toBe('10m');
	});

	it('rounds partial minutes up', () => {
		expect(formatMinutesRemaining(new Date(now + 30_000), now)).toBe('1m');
	});

	it('accepts an ISO string', () => {
		expect(formatMinutesRemaining(new Date(now + 5 * 60_000).toISOString(), now)).toBe('5m');
	});

	it('returns Arriving for the current or a past date', () => {
		expect(formatMinutesRemaining(new Date(now), now)).toBe('Arriving');
		expect(formatMinutesRemaining(new Date(now - 60_000), now)).toBe('Arriving');
	});
});

describe('formatGameDate', () => {
	it('returns Unknown for missing values', () => {
		expect(formatGameDate(null)).toBe('Unknown');
		expect(formatGameDate(undefined)).toBe('Unknown');
	});

	it('formats a Date in en-US short form', () => {
		expect(formatGameDate(new Date(2024, 2, 15, 12))).toBe('Mar 15, 2024');
		expect(formatGameDate(new Date(2025, 6, 4, 12))).toBe('Jul 4, 2025');
	});

	it('formats a date string', () => {
		expect(formatGameDate('2024-12-01T12:00:00')).toBe('Dec 1, 2024');
	});
});

describe('pointsToPath', () => {
	it('returns an empty string for missing or empty points', () => {
		expect(pointsToPath(null)).toBe('');
		expect(pointsToPath(undefined)).toBe('');
		expect(pointsToPath([])).toBe('');
	});

	it('starts with a move command and closes the path', () => {
		expect(pointsToPath([[10, 20]])).toBe('M 10 20 Z');
	});

	it('chains line commands', () => {
		expect(
			pointsToPath([
				[0, 0],
				[5, 5],
				[10, 0]
			])
		).toBe('M 0 0 L 5 5 L 10 0 Z');
	});

	it('handles negative coordinates', () => {
		expect(
			pointsToPath([
				[-5, -10],
				[0, 0]
			])
		).toBe('M -5 -10 L 0 0 Z');
	});
});

describe('terrainColor', () => {
	it('maps known terrain types to colors', () => {
		expect(terrainColor('plains')).toBe('#90C090');
		expect(terrainColor('forest')).toBe('#4A7C4A');
		expect(terrainColor('mountains')).toBe('#8B7355');
		expect(terrainColor('urban')).toBe('#666666');
		expect(terrainColor('coastal')).toBe('#6BA3D4');
	});

	it('falls back to the plains color for unknown or missing terrain', () => {
		expect(terrainColor(null)).toBe('#90C090');
		expect(terrainColor(undefined)).toBe('#90C090');
		expect(terrainColor('desert')).toBe('#90C090');
		expect(terrainColor('Forest')).toBe('#90C090');
	});
});

describe('equipmentColor', () => {
	it('maps each equipment type to its color', () => {
		expect(equipmentColor('infantry_equipment')).toBe('#10b981');
		expect(equipmentColor('artillery')).toBe('#f97316');
		expect(equipmentColor('tanks')).toBe('#ef4444');
		expect(equipmentColor('planes')).toBe('#3b82f6');
		expect(equipmentColor('ships')).toBe('#06b6d4');
	});

	it('falls back to gray for unknown types', () => {
		expect(equipmentColor('gold')).toBe('#64748b');
		expect(equipmentColor('')).toBe('#64748b');
	});
});

describe('equipmentLabel', () => {
	it('turns snake_case into title case', () => {
		expect(equipmentLabel('infantry_equipment')).toBe('Infantry Equipment');
		expect(equipmentLabel('foo_bar_baz')).toBe('Foo Bar Baz');
	});

	it('capitalizes single words', () => {
		expect(equipmentLabel('tanks')).toBe('Tanks');
		expect(equipmentLabel('artillery')).toBe('Artillery');
		expect(equipmentLabel('planes')).toBe('Planes');
		expect(equipmentLabel('ships')).toBe('Ships');
	});

	it('handles empty and already spaced strings', () => {
		expect(equipmentLabel('')).toBe('');
		expect(equipmentLabel('already spaced')).toBe('Already Spaced');
	});
});

describe('provinceFill', () => {
	it('uses the terrain color in terrain view', () => {
		expect(provinceFill({ terrainType: 'forest' }, 'terrain', '#ff0000')).toBe('#4A7C4A');
		expect(provinceFill({ terrainType: 'coastal' }, 'terrain', '#ff0000')).toBe('#6BA3D4');
	});

	it('falls back to the plains color for missing terrain in terrain view', () => {
		expect(provinceFill({ terrainType: null }, 'terrain', '#ff0000')).toBe('#90C090');
		expect(provinceFill({}, 'terrain', '#ff0000')).toBe('#90C090');
	});

	it('uses the nation color in political view regardless of terrain', () => {
		expect(provinceFill({ terrainType: 'forest', nationId: 'n1' }, 'political', '#abcdef')).toBe(
			'#abcdef'
		);
		expect(provinceFill({ nationId: null }, 'political', '#123456')).toBe('#123456');
	});
});

describe('computeAdjacency', () => {
	it('returns an empty map for no provinces', () => {
		expect(computeAdjacency([])).toEqual(new Map());
	});

	it('gives a lone province an empty neighbour list', () => {
		const adjacency = computeAdjacency([{ id: 1, centerX: 0, centerY: 0 }]);
		expect(adjacency).toEqual(new Map([[1, []]]));
	});

	it('connects nearest neighbours within the distance limit', () => {
		const adjacency = computeAdjacency([
			{ id: 1, centerX: 0, centerY: 0 },
			{ id: 2, centerX: 10, centerY: 0 },
			{ id: 3, centerX: 0, centerY: 10 },
			{ id: 4, centerX: 100, centerY: 100 }
		]);

		expect(adjacency).toEqual(
			new Map([
				[1, [2, 3]],
				[2, [1, 3]],
				[3, [1, 2]],
				[4, []]
			])
		);
	});

	it('includes neighbours at exactly maxDistance and excludes those beyond it', () => {
		const atLimit = computeAdjacency([
			{ id: 1, centerX: 0, centerY: 0 },
			{ id: 2, centerX: 80, centerY: 0 }
		]);
		expect(atLimit.get(1)).toEqual([2]);
		expect(atLimit.get(2)).toEqual([1]);

		const beyondLimit = computeAdjacency([
			{ id: 1, centerX: 0, centerY: 0 },
			{ id: 2, centerX: 81, centerY: 0 }
		]);
		expect(beyondLimit.get(1)).toEqual([]);
		expect(beyondLimit.get(2)).toEqual([]);
	});

	it('respects a custom maxDistance', () => {
		const adjacency = computeAdjacency(
			[
				{ id: 1, centerX: 0, centerY: 0 },
				{ id: 2, centerX: 15, centerY: 0 }
			],
			10
		);
		expect(adjacency.get(1)).toEqual([]);
	});

	it('caps neighbour lists at maxNeighbors', () => {
		const adjacency = computeAdjacency(
			[
				{ id: 1, centerX: 0, centerY: 0 },
				{ id: 2, centerX: 10, centerY: 0 },
				{ id: 3, centerX: 1000, centerY: 0 },
				{ id: 4, centerX: 1010, centerY: 0 }
			],
			50,
			1
		);
		expect(adjacency).toEqual(
			new Map([
				[1, [2]],
				[2, [1]],
				[3, [4]],
				[4, [3]]
			])
		);
	});

	it('never lists a province as its own neighbour', () => {
		const adjacency = computeAdjacency([
			{ id: 1, centerX: 0, centerY: 0 },
			{ id: 2, centerX: 5, centerY: 5 },
			{ id: 3, centerX: 10, centerY: 0 }
		]);
		for (const [id, neighbours] of adjacency) {
			expect(neighbours).not.toContain(id);
		}
	});

	it('produces a symmetric graph even when the cap drops one direction', () => {
		// 0 and 2 are equidistant from 1; the cap keeps only 0 on 1's list,
		// so the symmetry pass has to add 2 back.
		const adjacency = computeAdjacency(
			[
				{ id: 0, centerX: 0, centerY: 0 },
				{ id: 1, centerX: 10, centerY: 0 },
				{ id: 2, centerX: 20, centerY: 0 }
			],
			100,
			1
		);

		for (const [id, neighbours] of adjacency) {
			for (const neighbour of neighbours) {
				expect(adjacency.get(neighbour)).toContain(id);
			}
		}
		expect(adjacency.get(1)).toContain(0);
		expect(adjacency.get(1)).toContain(2);
	});
});

describe('isValidPath', () => {
	const adjacency = new Map([
		[1, [2]],
		[2, [1, 3]],
		[3, [2, 4]],
		[4, [3]]
	]);

	it('accepts a multi-hop path along the graph', () => {
		expect(isValidPath(1, [2, 3, 4], adjacency)).toBe(true);
	});

	it('accepts a single-hop path', () => {
		expect(isValidPath(1, [2], adjacency)).toBe(true);
	});

	it('accepts a path that backtracks', () => {
		expect(isValidPath(1, [2, 1, 2], adjacency)).toBe(true);
	});

	it('accepts a path in the reverse direction', () => {
		expect(isValidPath(4, [3, 2, 1], adjacency)).toBe(true);
	});

	it('rejects a non-adjacent hop', () => {
		expect(isValidPath(1, [3], adjacency)).toBe(false);
		expect(isValidPath(1, [2, 4], adjacency)).toBe(false);
	});

	it('rejects an empty path', () => {
		expect(isValidPath(1, [], adjacency)).toBe(false);
	});

	it('rejects a null or undefined start', () => {
		expect(isValidPath(null, [2], adjacency)).toBe(false);
		expect(isValidPath(undefined, [2], adjacency)).toBe(false);
	});

	it('rejects a start that is not in the graph', () => {
		expect(isValidPath(99, [1], adjacency)).toBe(false);
	});

	it('rejects a path that leaves the graph', () => {
		expect(isValidPath(1, [2, 99], adjacency)).toBe(false);
	});
});
