// src/routes/(authorized)/+page.server.ts
import type { PageServerLoad } from './$types';
import { db } from '$lib/server/db';
import { eq } from 'drizzle-orm';
import * as schema from '$lib/server/schema';
import { EUROPE_PROVINCES, NATION_COLORS } from '$lib/data/europeMap';

export const load: PageServerLoad = async ({ locals }) => {
	const user = locals.user;

	if (!user) {
		return {
			game: null,
			playerNation: null,
			user: null
		};
	}

	// Check if user has an active game
	const userGames = await db
		.select()
		.from(schema.games)
		.where(eq(schema.games.hostId, user.id))
		.limit(1);

	let game;
	let playerNation;

	if (userGames.length === 0) {
		// Create a new game with Europe scenario
		game = await createEuropeGame(user.id);

		// Assign the user to Germany by default
		const nations = await db
			.select()
			.from(schema.nations)
			.where(eq(schema.nations.gameId, game.id));

		playerNation = nations.find((n) => n.tag === 'GER');

		if (playerNation) {
			await db
				.update(schema.nations)
				.set({ playerId: user.id })
				.where(eq(schema.nations.id, playerNation.id));
		}
	} else {
		game = userGames[0];

		// Find player's nation
		const nations = await db
			.select()
			.from(schema.nations)
			.where(eq(schema.nations.gameId, game.id));

		playerNation = nations.find((n) => n.playerId === user.id);

		// If user doesn't have a nation, assign them to an available one
		if (!playerNation) {
			const availableNation = nations.find((n) => n.playerId === null);
			if (availableNation) {
				await db
					.update(schema.nations)
					.set({ playerId: user.id })
					.where(eq(schema.nations.id, availableNation.id));
				playerNation = availableNation;
			}
		}
	}

	// Load full game state
	const gameState = await loadGameState(game.id);

	return {
		game: gameState,
		playerNation,
		user: {
			id: user.id,
			email: user.email,
			name: user.name
		}
	};
};

async function createEuropeGame(hostId: string) {
	// Create the game
	const [game] = await db
		.insert(schema.games)
		.values({
			name: 'Europe 1939',
			hostId,
			currentTick: 0,
			speed: 1,
			startDate: new Date('1939-09-01'),
			status: 'running'
		})
		.returning();

	// Create nations with default equipment stockpile
	const nationData = [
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

	const nations = await db
		.insert(schema.nations)
		.values(
			nationData.map((n) => ({
				gameId: game.id,
				name: n.name,
				tag: n.tag,
				color: n.color,
				politicalPower: 50,
				stability: 70,
				warSupport: 50,
				manpower: n.manpower,
				civFactories: n.civFactories,
				milFactories: n.milFactories,
				resources: {},
				equipmentStockpile: {
					infantry_equipment: 5000,
					artillery: 500,
					tanks: 200,
					planes: 100,
					ships: 50
				},
				productionAllocation: {
					infantry_equipment: 50,
					artillery: 20,
					tanks: 20,
					planes: 10,
					ships: 0
				}
			}))
		)
		.returning();

	// Create a map for quick nation lookup
	const nationMap = new Map(nations.map((n) => [n.name, n]));

	// Create provinces with enhanced data
	const provinceData = EUROPE_PROVINCES.map((p) => {
		const nation = nationMap.get(p.nation);
		const terrainTypes = ['plains', 'forest', 'mountains', 'urban', 'coastal'];
		const randomTerrain = terrainTypes[Math.floor(Math.random() * terrainTypes.length)];

		return {
			gameId: game.id,
			name: p.name,
			nationId: nation?.id || null,
			coordinates: p.coords,
			centerX: p.centerX,
			centerY: p.centerY,
			industry: p.vp > 5 ? Math.floor(p.vp / 2) : Math.floor(Math.random() * 3),
			infrastructure: Math.min(10, 3 + Math.floor(p.vp / 3)),
			manpower: 1000 + p.vp * 500,
			vp: p.vp,
			adjacentProvinces: [],
			terrainType: p.vp > 8 ? 'urban' : randomTerrain
		};
	});

	await db.insert(schema.provinces).values(provinceData);

	// Create initial divisions for major powers
	const majorPowers = ['Germany', 'France', 'United Kingdom', 'Soviet Union', 'Italy'];
	const provinces = await db
		.select()
		.from(schema.provinces)
		.where(eq(schema.provinces.gameId, game.id));

	for (const powerName of majorPowers) {
		const nation = nationMap.get(powerName);
		if (!nation) continue;

		const nationProvinces = provinces.filter((p) => p.nationId === nation.id);
		const capitalProvince = nationProvinces.find((p) => p.vp >= 10) || nationProvinces[0];

		if (capitalProvince) {
			// Create 3-5 divisions per major power
			const divisionCount = 3 + Math.floor(Math.random() * 3);
			const divisionData = [];

			for (let i = 0; i < divisionCount; i++) {
				const provinceForDivision = nationProvinces[i % nationProvinces.length];
				divisionData.push({
					gameId: game.id,
					nationId: nation.id,
					name: `${i + 1}. ${powerName} Infantry`,
					provinceId: provinceForDivision.id,
					strength: 100,
					organization: 100,
					experience: 0,
					template: {
						infantry_equipment: 1000,
						artillery: 50,
						tanks: 0
					},
					equipmentLevels: {
						infantry_equipment: 100,
						artillery: 100,
						tanks: 100
					},
					moving: false,
					targetProvinceId: null,
					movementStart: null,
					movementArrival: null,
					movementPath: null,
					training: false,
					trainingProgress: 0
				});
			}

			await db.insert(schema.divisions).values(divisionData);
		}
	}

	return game;
}

async function loadGameState(gameId: string) {
	const [game] = await db.select().from(schema.games).where(eq(schema.games.id, gameId));

	const nations = await db.select().from(schema.nations).where(eq(schema.nations.gameId, gameId));

	const provinces = await db
		.select()
		.from(schema.provinces)
		.where(eq(schema.provinces.gameId, gameId));

	const divisions = await db
		.select()
		.from(schema.divisions)
		.where(eq(schema.divisions.gameId, gameId));

	// Group provinces and divisions by nation
	const nationsWithData = nations.map((nation) => ({
		...nation,
		provinces: provinces.filter((p) => p.nationId === nation.id),
		divisions: divisions.filter((d) => d.nationId === nation.id)
	}));

	return {
		...game,
		nations: nationsWithData
	};
}
