// src/lib/server/gameSeeds.ts
//
// Pure scenario data for a new game. No database or SvelteKit imports, so
// scripts and tests can build the same scenario without the app runtime.
import { EUROPE_PROVINCES, NATION_COLORS } from '#lib/data/europeMap.ts';
import { computeAdjacency, DEFAULT_STOCKPILE } from '#lib/game/logic.ts';

export type NationSeed = {
	name: string;
	tag: string;
	color: string;
	manpower: number;
	civFactories: number;
	milFactories: number;
};

export const NATION_SEEDS: NationSeed[] = [
	{
		name: 'Germany',
		tag: 'GER',
		color: NATION_COLORS.Germany,
		manpower: 500000,
		civFactories: 50,
		milFactories: 40
	},
	{
		name: 'France',
		tag: 'FRA',
		color: NATION_COLORS.France,
		manpower: 400000,
		civFactories: 35,
		milFactories: 25
	},
	{
		name: 'United Kingdom',
		tag: 'UK',
		color: NATION_COLORS.UK,
		manpower: 350000,
		civFactories: 45,
		milFactories: 30
	},
	{
		name: 'Soviet Union',
		tag: 'USSR',
		color: NATION_COLORS.USSR,
		manpower: 1000000,
		civFactories: 60,
		milFactories: 50
	},
	{
		name: 'Italy',
		tag: 'ITA',
		color: NATION_COLORS.Italy,
		manpower: 300000,
		civFactories: 30,
		milFactories: 20
	},
	{
		name: 'Spain',
		tag: 'SPA',
		color: NATION_COLORS.Spain,
		manpower: 200000,
		civFactories: 20,
		milFactories: 10
	},
	{
		name: 'Poland',
		tag: 'POL',
		color: NATION_COLORS.Poland,
		manpower: 250000,
		civFactories: 25,
		milFactories: 15
	},
	{
		name: 'Netherlands',
		tag: 'HOL',
		color: NATION_COLORS.Netherlands,
		manpower: 100000,
		civFactories: 15,
		milFactories: 8
	},
	{
		name: 'Belgium',
		tag: 'BEL',
		color: NATION_COLORS.Belgium,
		manpower: 100000,
		civFactories: 12,
		milFactories: 7
	},
	{
		name: 'Austria',
		tag: 'AUS',
		color: NATION_COLORS.Austria,
		manpower: 80000,
		civFactories: 10,
		milFactories: 5
	},
	{
		name: 'Czechoslovakia',
		tag: 'CZE',
		color: NATION_COLORS.Czechoslovakia,
		manpower: 120000,
		civFactories: 15,
		milFactories: 10
	},
	{
		name: 'Hungary',
		tag: 'HUN',
		color: NATION_COLORS.Hungary,
		manpower: 100000,
		civFactories: 10,
		milFactories: 8
	},
	{
		name: 'Romania',
		tag: 'ROM',
		color: NATION_COLORS.Romania,
		manpower: 150000,
		civFactories: 12,
		milFactories: 8
	},
	{
		name: 'Yugoslavia',
		tag: 'YUG',
		color: NATION_COLORS.Yugoslavia,
		manpower: 120000,
		civFactories: 10,
		milFactories: 7
	},
	{
		name: 'Greece',
		tag: 'GRE',
		color: NATION_COLORS.Greece,
		manpower: 100000,
		civFactories: 8,
		milFactories: 5
	},
	{
		name: 'Turkey',
		tag: 'TUR',
		color: NATION_COLORS.Turkey,
		manpower: 200000,
		civFactories: 15,
		milFactories: 10
	},
	{
		name: 'Sweden',
		tag: 'SWE',
		color: NATION_COLORS.Sweden,
		manpower: 80000,
		civFactories: 12,
		milFactories: 6
	},
	{
		name: 'Norway',
		tag: 'NOR',
		color: NATION_COLORS.Norway,
		manpower: 60000,
		civFactories: 8,
		milFactories: 4
	},
	{
		name: 'Denmark',
		tag: 'DEN',
		color: NATION_COLORS.Denmark,
		manpower: 50000,
		civFactories: 8,
		milFactories: 4
	},
	{
		name: 'Switzerland',
		tag: 'SWI',
		color: NATION_COLORS.Switzerland,
		manpower: 60000,
		civFactories: 10,
		milFactories: 5
	},
	{
		name: 'Portugal',
		tag: 'POR',
		color: NATION_COLORS.Portugal,
		manpower: 80000,
		civFactories: 8,
		milFactories: 4
	},
	{
		name: 'Bulgaria',
		tag: 'BUL',
		color: NATION_COLORS.Bulgaria,
		manpower: 80000,
		civFactories: 8,
		milFactories: 5
	},
	{
		name: 'Finland',
		tag: 'FIN',
		color: NATION_COLORS.Finland,
		manpower: 70000,
		civFactories: 8,
		milFactories: 5
	}
];

const TERRAIN_TYPES = ['plains', 'forest', 'mountains', 'coastal'] as const;

/**
 * Turns the static map data into province rows. Terrain is derived from the
 * data instead of randomness so every game (and every test) is reproducible.
 */
export function buildProvinceSeeds(gameId: string, nationIdByName: Map<string, string>) {
	const mapProvinces = EUROPE_PROVINCES.map((p) => ({
		id: p.id,
		name: p.name,
		centerX: p.centerX,
		centerY: p.centerY
	}));
	const adjacency = computeAdjacency(mapProvinces);

	return EUROPE_PROVINCES.map((p, index) => {
		const terrain = p.vp > 8 ? 'urban' : TERRAIN_TYPES[(index + p.vp) % TERRAIN_TYPES.length];

		return {
			gameId,
			name: p.name,
			nationId: nationIdByName.get(p.nation) ?? null,
			coordinates: p.coords as [number, number][],
			centerX: p.centerX,
			centerY: p.centerY,
			industry: p.vp > 5 ? Math.floor(p.vp / 2) : index % 3,
			infrastructure: Math.min(10, 3 + Math.floor(p.vp / 3)),
			manpower: 1000 + p.vp * 500,
			vp: p.vp,
			adjacentProvinces: adjacency.get(p.id) ?? [],
			terrainType: terrain,
			supplyHub: p.vp >= 8,
			supplyValue: 5 + Math.floor(p.vp / 2)
		};
	});
}

/** Initial stockpile for every nation of a fresh game. */
export function initialStockpile() {
	return {
		...DEFAULT_STOCKPILE,
		infantry_equipment: 5000,
		artillery: 500,
		tanks: 200,
		planes: 100,
		ships: 50
	};
}
