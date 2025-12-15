// src/routes/api/game/start-training/+server.ts
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '$lib/server/db';
import { nations, trainingQueue, provinces } from '$lib/server/schema';
import { eq } from 'drizzle-orm';

export const POST: RequestHandler = async ({ request, locals }) => {
	const { gameId, nationId, template, provinceId } = await request.json();

	// Get nation
	const [nation] = await db.select().from(nations).where(eq(nations.id, nationId)).limit(1);

	if (!nation) {
		return json({ error: 'Nation not found' }, { status: 404 });
	}

	// Check authorization
	if (nation.playerId !== locals.user!.id) {
		return json({ error: 'Not your nation' }, { status: 403 });
	}

	// Verify province ownership
	const [province] = await db.select().from(provinces).where(eq(provinces.id, provinceId)).limit(1);

	if (!province || province.nationId !== nationId) {
		return json({ error: 'Invalid province' }, { status: 400 });
	}

	// Check if we have enough equipment
	const stockpile = nation.equipmentStockpile || {
		infantry_equipment: 0,
		artillery: 0,
		tanks: 0,
		planes: 0,
		ships: 0
	};

	const templateNeeds = template as {
		infantry_equipment: number;
		artillery: number;
		tanks: number;
	};

	for (const [equipmentType, needed] of Object.entries(templateNeeds)) {
		if ((stockpile[equipmentType] || 0) < needed) {
			return json(
				{
					error: `Not enough ${equipmentType}. Need: ${needed}, Have: ${stockpile[equipmentType] || 0}`
				},
				{ status: 400 }
			);
		}
	}

	// Reserve equipment (deduct from stockpile)
	const newStockpile = { ...stockpile };
	for (const [equipmentType, needed] of Object.entries(templateNeeds)) {
		newStockpile[equipmentType] = (newStockpile[equipmentType] || 0) - needed;
	}

	await db
		.update(nations)
		.set({ equipmentStockpile: newStockpile })
		.where(eq(nations.id, nationId));

	// Add to training queue
	const divisionName = `${province.name} Division`;

	await db.insert(trainingQueue).values({
		nationId,
		divisionName,
		template: templateNeeds,
		provinceId,
		progress: 0
	});

	return json({
		success: true,
		divisionName,
		remainingStockpile: newStockpile
	});
};
