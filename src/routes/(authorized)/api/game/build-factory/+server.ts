// src/routes/(authorized)/api/game/build-factory/+server.ts

import type { RequestHandler } from './$types';
import { db } from '#lib/server/db.ts';
import { nations, provinces } from '#lib/server/schema.ts';
import { eq } from 'drizzle-orm';
import { logEvent } from '#lib/server/telemetry.ts';

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

	const { gameId, nationId, provinceId, type } = await request.json();

	if (type !== 'civ' && type !== 'mil') {
		return Response.json({ error: 'Invalid factory type' }, { status: 400 });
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

	const cost = 10;
	if ((nation.politicalPower ?? 0) < cost) {
		return Response.json({ error: 'Not enough political power' }, { status: 400 });
	}

	await db
		.update(provinces)
		.set({ industry: (province.industry ?? 0) + 1 })
		.where(eq(provinces.id, provinceId));

	const updates = {
		politicalPower: (nation.politicalPower ?? 0) - cost,
		civFactories: type === 'civ' ? (nation.civFactories ?? 0) + 1 : nation.civFactories,
		milFactories: type === 'mil' ? (nation.milFactories ?? 0) + 1 : nation.milFactories
	};

	await db.update(nations).set(updates).where(eq(nations.id, nationId));

	await logEvent({
		type: 'factory.built',
		userId: locals.user.id,
		gameId,
		payload: { type, provinceId, nation: nation.name }
	});

	return Response.json({
		success: true,
		newFactoryCount: type === 'civ' ? updates.civFactories : updates.milFactories
	});
};
