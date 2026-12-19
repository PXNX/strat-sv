import { test, expect } from './fixtures.ts';

test.describe('authentication', () => {
	test('redirects anonymous visitors to the login page', async ({ page }) => {
		await page.goto('/');
		await expect(page).toHaveURL(/\/auth\/login/);
	});

	test('login page shows branding, Google sign-in and the privacy link', async ({ page }) => {
		await page.goto('/auth/login');

		await expect(page.getByRole('heading', { name: 'Strat' })).toBeVisible();
		await expect(page.getByRole('link', { name: /Continue with Google/ })).toBeVisible();
		await expect(page.getByRole('link', { name: 'privacy policy' })).toHaveAttribute(
			'href',
			'/privacy-policy'
		);
	});

	test('privacy policy page renders', async ({ page }) => {
		await page.goto('/privacy-policy');
		await expect(page.getByRole('heading', { name: 'Privacy Policy' })).toBeVisible();
	});
});
