// src/routes/api/game/update-production/+server.ts
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '$lib/server/db';
import { nations } from '$lib/server/schema';
import { eq } from 'drizzle-orm';

export const POST: RequestHandler = async ({ request, locals }) => {
	const { gameId, nationId, equipmentType, percentage } = await request.json();

	// Validate percentage
	if (percentage < 0 || percentage > 100) {
		return json({ error: 'Invalid percentage' }, { status: 400 });
	}

	// Get nation
	const [nation] = await db.select().from(nations).where(eq(nations.id, nationId)).limit(1);

	if (!nation) {
		return json({ error: 'Nation not found' }, { status: 404 });
	}

	// Check authorization
	if (nation.playerId !== locals.user.id) {
		return json({ error: 'Not your nation' }, { status: 403 });
	}

	// Update production allocation
	const currentAllocation = nation.productionAllocation || {
		infantry_equipment: 50,
		artillery: 20,
		tanks: 20,
		planes: 10,
		ships: 0
	};

	const newAllocation = {
		...currentAllocation,
		[equipmentType]: percentage
	};

	// Normalize to 100% if needed
	const total = Object.values(newAllocation).reduce((sum, val) => sum + val, 0);
	if (total > 100) {
		const scale = 100 / total;
		Object.keys(newAllocation).forEach((key) => {
			newAllocation[key] = Math.floor(newAllocation[key] * scale);
		});
	}

	await db
		.update(nations)
		.set({ productionAllocation: newAllocation })
		.where(eq(nations.id, nationId));

	return json({
		success: true,
		allocation: newAllocation
	});
};
