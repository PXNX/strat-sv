// src/routes/(authorized)/api/game/status/+server.ts

import type { RequestHandler } from './$types';
import { db } from '#lib/server/db.ts';
import { eq } from 'drizzle-orm';
import * as schema from '#lib/server/schema.ts';
import { logEvent } from '#lib/server/telemetry.ts';

const VALID_STATUSES = ['lobby', 'running', 'paused', 'finished'];

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

	const { gameId, status } = await request.json();

	if (!VALID_STATUSES.includes(status)) {
		return Response.json({ error: 'Invalid status' }, { status: 400 });
	}

	try {
		const [game] = await db.select().from(schema.games).where(eq(schema.games.id, gameId)).limit(1);

		if (!game || (game.hostId !== locals.user.id && !locals.user.isAdmin)) {
			return Response.json({ error: 'Not authorized' }, { status: 403 });
		}

		await db
			.update(schema.games)
			.set({ status, updatedAt: new Date() })
			.where(eq(schema.games.id, gameId));

		await logEvent({
			type: 'game.status',
			userId: locals.user.id,
			gameId,
			payload: { status }
		});

		return Response.json({ success: true });
	} catch (error) {
		console.error('Update status error:', error);
		return Response.json({ error: 'Failed to update status' }, { status: 500 });
	}
};
