// src/routes/api/game/status/+server.ts
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { db } from '$lib/server/db';
import { eq } from 'drizzle-orm';
import * as schema from '$lib/server/schema';

export const POST: RequestHandler = async ({ request, locals }) => {
	const user = locals.user!;

	const { gameId, status } = await request.json();

	try {
		const game = await db.query.games.findFirst({
			where: eq(schema.games.id, gameId)
		});

		if (!game || game.hostId !== user.id) {
			return json({ error: 'Not authorized' }, { status: 403 });
		}

		await db
			.update(schema.games)
			.set({ status, updatedAt: new Date() })
			.where(eq(schema.games.id, gameId));

		return json({ success: true });
	} catch (error) {
		console.error('Update status error:', error);
		return json({ error: 'Failed to update status' }, { status: 500 });
	}
};
