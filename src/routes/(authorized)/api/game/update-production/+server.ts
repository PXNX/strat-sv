// src/routes/(authorized)/api/game/update-production/+server.ts

import type { RequestHandler } from './$types';
import { db } from '#lib/server/db.ts';
import { nations } from '#lib/server/schema.ts';
import { eq } from 'drizzle-orm';
import { EQUIPMENT_TYPES, normalizeAllocation, DEFAULT_ALLOCATION } from '#lib/game/logic.ts';
import { logEvent } from '#lib/server/telemetry.ts';

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

	const { gameId, nationId, equipmentType, percentage } = await request.json();

	if (!EQUIPMENT_TYPES.includes(equipmentType)) {
		return Response.json({ error: 'Unknown equipment type' }, { status: 400 });
	}

	if (typeof percentage !== 'number' || percentage < 0 || percentage > 100) {
		return Response.json({ error: 'Invalid percentage' }, { status: 400 });
	}

	const [nation] = await db.select().from(nations).where(eq(nations.id, nationId)).limit(1);

	if (!nation) {
		return Response.json({ error: 'Nation not found' }, { status: 404 });
	}

	if (nation.playerId !== locals.user.id) {
		return Response.json({ error: 'Not your nation' }, { status: 403 });
	}

	const newAllocation = normalizeAllocation(
		(nation.productionAllocation as Record<string, number>) ?? DEFAULT_ALLOCATION,
		equipmentType,
		percentage
	) as typeof nation.productionAllocation;

	await db
		.update(nations)
		.set({ productionAllocation: newAllocation })
		.where(eq(nations.id, nationId));

	await logEvent({
		type: 'production.updated',
		userId: locals.user.id,
		gameId,
		payload: { equipmentType, percentage, nation: nation.name }
	});

	return Response.json({ success: true, allocation: newAllocation });
};
