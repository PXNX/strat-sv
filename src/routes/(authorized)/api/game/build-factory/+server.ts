// src/routes/api/game/build-factory/+server.ts
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '$lib/server/db';
import { nations, provinces } from '$lib/server/schema';
import { eq } from 'drizzle-orm';

export const POST: RequestHandler = async ({ request, locals }) => {
	const { gameId, nationId, provinceId, type } = await request.json();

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

	// Check political power cost (10 PP per factory)
	const cost = 10;
	if (nation.politicalPower < cost) {
		return json({ error: 'Not enough political power' }, { status: 400 });
	}

	// Update province and nation
	await db
		.update(provinces)
		.set({ industry: province.industry + 1 })
		.where(eq(provinces.id, provinceId));

	const updates: any = { politicalPower: nation.politicalPower - cost };

	if (type === 'civ') {
		updates.civFactories = nation.civFactories + 1;
	} else {
		updates.milFactories = nation.milFactories + 1;
	}

	await db.update(nations).set(updates).where(eq(nations.id, nationId));

	return json({
		success: true,
		newFactoryCount: type === 'civ' ? updates.civFactories : updates.milFactories
	});
};
