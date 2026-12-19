import { test as base, expect, type BrowserContext } from '@playwright/test';

/** Raw session tokens seeded by scripts/seed.ts. */
export const SEED_SESSIONS = {
	admin: 'admin-session-token',
	player: 'player-session-token',
	// Destroyed by the sign-out test, so it is never reused elsewhere.
	leaver: 'leaver-session-token'
} as const;

export async function loginAs(context: BrowserContext, role: keyof typeof SEED_SESSIONS) {
	await context.addCookies([
		{
			name: 'session',
			value: SEED_SESSIONS[role],
			url: 'http://localhost:3021'
		}
	]);
}

export const test = base;
export { expect };
