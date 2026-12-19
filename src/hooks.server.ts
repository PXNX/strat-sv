import type { Handle } from '@sveltejs/kit/hooks';
import { validateSessionToken } from '#lib/server/auth.ts';
import { processAllActiveGames } from '#lib/server/gameTick.ts';

// Run game ticks every minute.
// Guard against duplicate intervals when Vite reloads this module in dev.
const globalForTicks = globalThis as typeof globalThis & {
	__stratTickInterval?: ReturnType<typeof setInterval>;
};

if (!globalForTicks.__stratTickInterval) {
	globalForTicks.__stratTickInterval = setInterval(() => {
		processAllActiveGames().catch((err) => {
			console.error('Error processing game ticks:', err);
		});
	}, 60000);
}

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
