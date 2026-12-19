import { test, expect, loginAs } from './fixtures.ts';

test.describe('admin telemetry', () => {
	test('admins see KPIs, activity, games and users', async ({ page, context }) => {
		await loginAs(context, 'admin');
		await page.goto('/admin');

		await expect(page.getByRole('heading', { name: 'Admin telemetry' })).toBeVisible();
		await expect(page.getByText('Active sessions')).toBeVisible();
		await expect(page.getByText('Human players')).toBeVisible();
		await expect(page.getByText('Activity, last 14 days')).toBeVisible();
		await expect(page.getByText('Equipment economy (all nations)')).toBeVisible();
		await expect(page.getByRole('cell', { name: 'Europe 1939' })).toBeVisible();
		await expect(page.getByText('admin@strat.local').first()).toBeVisible();
		await expect(page.getByText('Recent events')).toBeVisible();
		await expect(page.getByText('auth.login').first()).toBeVisible();
	});

	test('non-admins are redirected away from the dashboard', async ({ page, context }) => {
		await loginAs(context, 'player');
		await page.goto('/admin');
		await expect(page).not.toHaveURL(/\/admin/);
		await expect(page.getByRole('application', { name: 'Europe strategy map' })).toBeVisible();
	});
});
