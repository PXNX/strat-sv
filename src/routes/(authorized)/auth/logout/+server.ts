// src/routes/(authorized)/auth/logout/+server.ts
import { redirect } from '@sveltejs/kit';
import { invalidateSession } from '#lib/server/auth.ts';
import { logEvent } from '#lib/server/telemetry.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, cookies }) => {
	if (locals.session) {
		await invalidateSession(locals.session.id);
		if (locals.user) {
			await logEvent({ type: 'auth.logout', userId: locals.user.id });
		}
	}

	cookies.delete('session', { path: '/' });
	redirect(302, '/auth/login');
};
