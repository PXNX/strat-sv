import { seedDatabase } from '../scripts/seed.ts';

// Runs after Playwright has started the dev database (webServer) and before
// the tests, so every run starts from the same fixtures.
export default async function globalSetup() {
	await seedDatabase();
}
