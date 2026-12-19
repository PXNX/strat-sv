// src/routes/(authorized)/api/game/move-division/+server.ts

import type { RequestHandler } from './$types';
import { db } from '#lib/server/db.ts';
import { divisions, provinces, nations } from '#lib/server/schema.ts';
import { eq } from 'drizzle-orm';
import { logEvent } from '#lib/server/telemetry.ts';

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

	const { gameId, divisionId, path } = await request.json();

	if (!Array.isArray(path) || path.length === 0) {
		return Response.json({ error: 'Invalid path' }, { status: 400 });
	}

	const [division] = await db.select().from(divisions).where(eq(divisions.id, divisionId)).limit(1);

	if (!division) {
		return Response.json({ error: 'Division not found' }, { status: 404 });
	}

	// Only the owner of the division's nation may move it.
	const [nation] = await db
		.select()
		.from(nations)
		.where(eq(nations.id, division.nationId!))
		.limit(1);

	if (!nation || nation.playerId !== locals.user.id) {
		return Response.json({ error: 'Not your division' }, { status: 403 });
	}

	if (division.moving) {
		return Response.json({ error: 'Division is already moving' }, { status: 409 });
	}

	// Validate the path against province adjacency.
	let currentProvinceId = division.provinceId;

	for (const nextProvinceId of path) {
		const [currentProvince] = await db
			.select()
			.from(provinces)
			.where(eq(provinces.id, currentProvinceId!))
			.limit(1);

		if (!currentProvince) {
			return Response.json({ error: 'Invalid province in path' }, { status: 400 });
		}

		const adjacentIds = currentProvince.adjacentProvinces ?? [];
		if (!adjacentIds.includes(nextProvinceId)) {
			return Response.json({ error: 'Invalid path - provinces not adjacent' }, { status: 400 });
		}

		currentProvinceId = nextProvinceId;
	}

	const targetProvinceId = path[path.length - 1];
	const movementTimeMinutes = path.length * 5;

	const now = new Date();
	const arrivalTime = new Date(now.getTime() + movementTimeMinutes * 60 * 1000);

	await db
		.update(divisions)
		.set({
			moving: true,
			targetProvinceId,
			movementStart: now,
			movementArrival: arrivalTime,
			movementPath: path,
			// Organization drains while marching.
			organization: Math.max(0, (division.organization ?? 100) - path.length * 2)
		})
		.where(eq(divisions.id, divisionId));

	await logEvent({
		type: 'division.moved',
		userId: locals.user.id,
		gameId,
		payload: { division: division.name, pathLength: path.length }
	});

	return Response.json({ success: true, arrivalTime, path });
};
