// src/routes/(authorized)/api/game/start-training/+server.ts

import type { RequestHandler } from './$types';
import { db } from '#lib/server/db.ts';
import { nations, trainingQueue, provinces } from '#lib/server/schema.ts';
import { eq } from 'drizzle-orm';
import {
	reserveEquipment,
	canAfford,
	type DivisionTemplate,
	type EquipmentSummary
} from '#lib/game/logic.ts';
import { logEvent } from '#lib/server/telemetry.ts';

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

	const { gameId, nationId, template, provinceId } = await request.json();

	if (!template || typeof template !== 'object') {
		return Response.json({ error: 'Invalid template' }, { status: 400 });
	}

	const [nation] = await db.select().from(nations).where(eq(nations.id, nationId)).limit(1);

	if (!nation) {
		return Response.json({ error: 'Nation not found' }, { status: 404 });
	}

	if (nation.playerId !== locals.user.id) {
		return Response.json({ error: 'Not your nation' }, { status: 403 });
	}

	const [province] = await db.select().from(provinces).where(eq(provinces.id, provinceId)).limit(1);

	if (!province || province.nationId !== nationId) {
		return Response.json({ error: 'Invalid province' }, { status: 400 });
	}

	const stockpile = (nation.equipmentStockpile ?? {}) as EquipmentSummary;
	const needs = template as DivisionTemplate;

	if (!canAfford(needs, stockpile)) {
		const missing = Object.entries(needs)
			.filter(([type, needed]) => (stockpile[type as keyof EquipmentSummary] ?? 0) < needed)
			.map(
				([type, needed]) =>
					`${type} (need ${needed}, have ${stockpile[type as keyof EquipmentSummary] ?? 0})`
			)
			.join(', ');
		return Response.json({ error: `Not enough equipment: ${missing}` }, { status: 400 });
	}

	const newStockpile = reserveEquipment(needs, stockpile)!;

	await db
		.update(nations)
		.set({ equipmentStockpile: newStockpile })
		.where(eq(nations.id, nationId));

	const divisionName = `${province.name} Division`;

	await db.insert(trainingQueue).values({
		nationId,
		divisionName,
		template: needs,
		provinceId,
		progress: 0
	});

	await logEvent({
		type: 'training.started',
		userId: locals.user.id,
		gameId,
		payload: { division: divisionName, nation: nation.name }
	});

	return Response.json({ success: true, divisionName, remainingStockpile: newStockpile });
};
