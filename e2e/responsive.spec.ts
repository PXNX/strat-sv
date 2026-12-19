import { test, expect, loginAs } from './fixtures.ts';

test.describe('responsive layout', () => {
	test('phone: nothing overflows horizontally and the panel is usable', async ({
		page,
		context
	}) => {
		await loginAs(context, 'admin');
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/');

		await expect(page.getByRole('application', { name: 'Europe strategy map' })).toBeVisible();

		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - window.innerWidth
		);
		expect(overflow).toBeLessThanOrEqual(1);

		await page.getByRole('button', { name: 'Production' }).click();
		await expect(page.getByText('Equipment stockpile')).toBeVisible();
	});

	test('desktop: the side panel is a fixed column next to the map', async ({ page, context }) => {
		await loginAs(context, 'admin');
		await page.setViewportSize({ width: 1280, height: 800 });
		await page.goto('/');

		const aside = page.locator('aside');
		await expect(aside).toBeVisible();
		const box = await aside.boundingBox();
		expect(box?.width).toBeGreaterThanOrEqual(380);
		expect(box?.height).toBeGreaterThan(700);
	});
});
