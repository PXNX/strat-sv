import { validateSessionToken } from '$lib/server/auth';
import type { Handle } from '@sveltejs/kit';
// src/hooks.server.ts

export const handle: Handle = async ({ event, resolve }) => {
	const token = event.cookies.get('session');

	if (token) {
		const result = await validateSessionToken(token);
		if (result) {
			event.locals.user = result.user;
			event.locals.session = result.session;
		}
	}

	if (!event.locals.user) {
		event.locals.user = null;
		event.locals.session = null;
	}

	return resolve(event);
};

import { processAllActiveGames } from '$lib/server/gameTick';

// Run game ticks every minute
setInterval(() => {
	processAllActiveGames().catch((err) => {
		console.error('Error processing game ticks:', err);
	});
}, 60000); // 60 seconds
