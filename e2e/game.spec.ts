import { test, expect, loginAs } from './fixtures.ts';

test.describe('game screen', () => {
	test.beforeEach(async ({ context }) => {
		await loginAs(context, 'admin');
	});

	test('renders the map, top bar and nation overview without console errors', async ({ page }) => {
		const errors: string[] = [];
		page.on('pageerror', (error) => errors.push(error.message));

		await page.goto('/');

		await expect(page.getByText('Europe 1939')).toBeVisible();
		await expect(page.getByRole('application', { name: 'Europe strategy map' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Select Berlin' })).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Germany' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Nation' })).toBeVisible();

		expect(errors).toEqual([]);
	});

	test('province panel shows owner, stats and stationed divisions', async ({ page }) => {
		await page.goto('/');
		await page.getByRole('button', { name: 'Select Berlin' }).click();

		const panel = page.locator('aside');
		await expect(panel.getByRole('heading', { name: 'Berlin' })).toBeVisible();
		await expect(panel.getByText('Industry')).toBeVisible();
		await expect(panel.getByText('Stationed divisions')).toBeVisible();
		await expect(panel.getByRole('button', { name: /Infantry/ }).first()).toBeVisible();
	});

	test('division panel opens and movement planning can be cancelled', async ({ page }) => {
		await page.goto('/');
		await page.getByRole('button', { name: 'Select Berlin' }).click();
		await page
			.getByRole('button', { name: /Infantry/ })
			.first()
			.click();

		const panel = page.locator('aside');
		await expect(panel.getByText('Strength')).toBeVisible();
		await expect(panel.getByText('Organization')).toBeVisible();

		await panel.getByRole('button', { name: 'Plan movement' }).click();
		await expect(page.getByText('Plan route for')).toBeVisible();
		await page.getByRole('button', { name: 'Cancel' }).click();
		await expect(page.getByText('Plan route for')).toBeHidden();
	});

	test('production sliders persist their value', async ({ page }) => {
		await page.goto('/');
		await page.getByRole('button', { name: 'Production' }).click();

		await expect(page.getByText('Equipment stockpile')).toBeVisible();
		const slider = page.getByRole('slider', { name: 'Infantry Equipment production allocation' });
		const initial = await slider.inputValue();
		const next = initial === '60' ? '55' : '60';

		const response = page.waitForResponse(
			(res) => res.url().includes('/api/game/update-production') && res.status() === 200
		);
		await slider.evaluate((element, value) => {
			const input = element as HTMLInputElement;
			input.value = value;
			input.dispatchEvent(new Event('input', { bubbles: true }));
			input.dispatchEvent(new Event('change', { bubbles: true }));
		}, next);
		await response;

		await expect(slider).toHaveValue(next);
	});

	test('training tab shows the queue and a province picker', async ({ page }) => {
		await page.goto('/');
		await page.getByRole('button', { name: 'Training' }).click();

		await expect(page.getByText('Train new division')).toBeVisible();
		await expect(page.getByText('Training queue')).toBeVisible();
		await expect(page.getByText('Click one of your provinces')).toBeVisible();

		await page.getByRole('button', { name: 'Select Berlin' }).click();
		await expect(page.getByText('Berlin', { exact: true }).first()).toBeVisible();
		await expect(page.getByRole('button', { name: /Start training/ })).toBeEnabled();
	});

	test('signing out returns to the login page and clears the session', async ({
		page,
		context
	}) => {
		// Use a throwaway account: signing out invalidates the session server-side.
		await loginAs(context, 'leaver');
		await page.goto('/');
		await page.getByRole('link', { name: 'Sign out' }).click();

		await expect(page).toHaveURL(/\/auth\/login/);

		const cookies = await page.context().cookies();
		expect(cookies.find((cookie) => cookie.name === 'session')).toBeUndefined();
	});
});
