import { defineConfig, devices } from '@playwright/test';

const PORT = 3021;

export default defineConfig({
	testDir: 'e2e',
	fullyParallel: false,
	workers: 2,
	timeout: 30_000,
	expect: { timeout: 7_000 },
	reporter: [['list'], ['html', { open: 'never' }]],
	globalSetup: './e2e/global-setup.ts',
	use: {
		baseURL: `http://localhost:${PORT}`,
		trace: 'retain-on-failure',
		screenshot: 'only-on-failure'
	},
	projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
	webServer: [
		{
			command: 'bun scripts/dev-db.ts',
			port: 54329,
			reuseExistingServer: true,
			timeout: 180_000
		},
		{
			command: `bun --smol x vite dev --host --port ${PORT}`,
			url: `http://localhost:${PORT}/auth/login`,
			reuseExistingServer: true,
			timeout: 120_000
		}
	]
});
