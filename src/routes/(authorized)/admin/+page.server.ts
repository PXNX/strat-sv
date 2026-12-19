// src/routes/(authorized)/admin/+page.server.ts
import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { getAdminTelemetry } from '#lib/server/telemetry.ts';

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) throw redirect(303, '/auth/login');
	if (!locals.user.isAdmin) throw redirect(303, '/');

	return { telemetry: await getAdminTelemetry() };
};
