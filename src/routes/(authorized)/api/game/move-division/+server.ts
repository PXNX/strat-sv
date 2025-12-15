// src/routes/api/game/move-division/+server.ts
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '$lib/server/db';
import { divisions, provinces } from '$lib/server/schema';
import { eq, and } from 'drizzle-orm';

export const POST: RequestHandler = async ({ request, locals }) => {
	const { gameId, divisionId, path } = await request.json();

	if (!path || path.length === 0) {
		return json({ error: 'Invalid path' }, { status: 400 });
	}

	// Get division
	const [division] = await db.select().from(divisions).where(eq(divisions.id, divisionId)).limit(1);

	if (!division) {
		return json({ error: 'Division not found' }, { status: 404 });
	}

	// Validate path - check adjacency
	let currentProvinceId = division.provinceId;

	for (const nextProvinceId of path) {
		const [currentProvince] = await db
			.select()
			.from(provinces)
			.where(eq(provinces.id, currentProvinceId!))
			.limit(1);

		if (!currentProvince) {
			return json({ error: 'Invalid province in path' }, { status: 400 });
		}

		// Check if next province is adjacent
		const adjacentIds = currentProvince.adjacentProvinces || [];
		if (!adjacentIds.includes(nextProvinceId)) {
			return json({ error: 'Invalid path - provinces not adjacent' }, { status: 400 });
		}

		currentProvinceId = nextProvinceId;
	}

	// Calculate movement time based on path length and terrain
	const targetProvinceId = path[path.length - 1];
	const movementTimeMinutes = path.length * 5; // 5 minutes per province

	const now = new Date();
	const arrivalTime = new Date(now.getTime() + movementTimeMinutes * 60 * 1000);

	// Update division
	await db
		.update(divisions)
		.set({
			moving: true,
			targetProvinceId,
			movementStart: now,
			movementArrival: arrivalTime,
			movementPath: path,
			organization: Math.max(0, division.organization ?? 0 - path.length * 2) // Lose org during movement
		})
		.where(eq(divisions.id, divisionId));

	return json({
		success: true,
		arrivalTime,
		path
	});
};
