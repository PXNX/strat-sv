// src/lib/server/gameTick.ts
import { db } from '$lib/server/db';
import { games, nations, divisions, trainingQueue, provinces } from '$lib/server/schema';
import { eq, and, lte } from 'drizzle-orm';

/**
 * Process a game tick - called periodically (e.g., every minute)
 * This handles:
 * - Equipment production
 * - Division training completion
 * - Division movement completion
 * - Manpower regeneration
 * - Political power generation
 */
export async function processGameTick(gameId: string) {
	console.log(`Processing tick for game ${gameId}`);

	// Get all nations in the game
	const nationsInGame = await db.select().from(nations).where(eq(nations.gameId, gameId));

	for (const nation of nationsInGame) {
		await processNationTick(nation);
	}

	// Process division movements
	await processDivisionMovements(gameId);

	// Process training queue
	await processTrainingQueue(gameId);

	// Increment game tick counter
	const [game] = await db.select().from(games).where(eq(games.id, gameId)).limit(1);

	if (game) {
		await db
			.update(games)
			.set({ currentTick: (game.currentTick || 0) + 1 })
			.where(eq(games.id, gameId));
	}
}

/**
 * Process nation-level updates
 */
async function processNationTick(nation: any) {
	const updates: any = {};

	// Generate political power (1 per tick)
	updates.politicalPower = nation.politicalPower + 1;

	// Generate manpower (100 per tick per owned province)
	const ownedProvinces = await db.select().from(provinces).where(eq(provinces.nationId, nation.id));

	updates.manpower = nation.manpower + ownedProvinces.length * 100;

	// Process equipment production
	const stockpile = nation.equipmentStockpile || {
		infantry_equipment: 0,
		artillery: 0,
		tanks: 0,
		planes: 0,
		ships: 0
	};

	const allocation = nation.productionAllocation || {
		infantry_equipment: 50,
		artillery: 20,
		tanks: 20,
		planes: 10,
		ships: 0
	};

	// Each military factory produces equipment based on allocation
	const totalMilFactories = nation.milFactories || 0;

	// Production rates (equipment per factory per tick)
	const productionRates: Record<string, number> = {
		infantry_equipment: 10, // Fast to produce
		artillery: 2,
		tanks: 1,
		planes: 0.5,
		ships: 0.2
	};

	const newStockpile = { ...stockpile };

	for (const [equipmentType, allocationPercent] of Object.entries(allocation)) {
		const factoriesAssigned = (totalMilFactories * allocationPercent) / 100;
		const productionRate = productionRates[equipmentType] || 1;
		const produced = Math.floor(factoriesAssigned * productionRate);

		newStockpile[equipmentType] = (newStockpile[equipmentType] || 0) + produced;
	}

	updates.equipmentStockpile = newStockpile;

	// Apply updates
	await db.update(nations).set(updates).where(eq(nations.id, nation.id));
}

/**
 * Process division movements
 */
async function processDivisionMovements(gameId: string) {
	const now = new Date();

	// Find divisions that have finished moving
	const movingDivisions = await db
		.select()
		.from(divisions)
		.where(
			and(
				eq(divisions.gameId, gameId),
				eq(divisions.moving, true),
				lte(divisions.movementArrival, now)
			)
		);

	for (const division of movingDivisions) {
		// Move to target province
		await db
			.update(divisions)
			.set({
				provinceId: division.targetProvinceId,
				moving: false,
				targetProvinceId: null,
				movementStart: null,
				movementArrival: null,
				movementPath: null,
				// Recover some organization after arriving
				organization: Math.min(100, (division.organization || 50) + 10)
			})
			.where(eq(divisions.id, division.id));

		console.log(`Division ${division.name} arrived at province ${division.targetProvinceId}`);
	}
}

/**
 * Process training queue
 */
async function processTrainingQueue(gameId: string) {
	// Get all nations in game
	const nationsInGame = await db.select().from(nations).where(eq(nations.gameId, gameId));

	for (const nation of nationsInGame) {
		// Get training queue for this nation
		const training = await db
			.select()
			.from(trainingQueue)
			.where(eq(trainingQueue.nationId, nation.id));

		for (const item of training) {
			// Increment progress (10% per tick = 10 ticks to complete)
			const newProgress = Math.min(100, (item.progress || 0) + 10);

			if (newProgress >= 100) {
				// Training complete - create division
				await db.insert(divisions).values({
					gameId,
					nationId: nation.id,
					name: item.divisionName,
					provinceId: item.provinceId,
					strength: 100,
					organization: 100,
					experience: 0,
					template: item.template,
					equipmentLevels: {
						infantry_equipment: 100,
						artillery: 100,
						tanks: 100
					},
					moving: false,
					training: false,
					trainingProgress: 0
				});

				// Remove from queue
				await db.delete(trainingQueue).where(eq(trainingQueue.id, item.id));

				console.log(`Division ${item.divisionName} training complete for nation ${nation.name}`);
			} else {
				// Update progress
				await db
					.update(trainingQueue)
					.set({ progress: newProgress })
					.where(eq(trainingQueue.id, item.id));
			}
		}
	}
}

/**
 * Start the game tick interval for a specific game
 * Call this when a game starts
 */
export function startGameTickInterval(gameId: string, intervalMs: number = 60000) {
	const interval = setInterval(() => {
		processGameTick(gameId).catch((err) => {
			console.error(`Error processing game tick for ${gameId}:`, err);
		});
	}, intervalMs);

	// Store interval so it can be stopped later
	return interval;
}

/**
 * Process all active games
 * Call this from a cron job or server startup
 */
export async function processAllActiveGames() {
	const activeGames = await db.select().from(games).where(eq(games.status, 'running'));

	for (const game of activeGames) {
		await processGameTick(game.id);
	}
}

/**
 * Get training queue for SSE streaming
 */
export async function getTrainingQueueForGame(gameId: string) {
	const nationsInGame = await db.select().from(nations).where(eq(nations.gameId, gameId));

	const allTraining = [];
	for (const nation of nationsInGame) {
		const training = await db
			.select()
			.from(trainingQueue)
			.where(eq(trainingQueue.nationId, nation.id));

		allTraining.push(...training);
	}

	return allTraining;
}
