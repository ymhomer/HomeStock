import { expect, test } from '@playwright/test';

for (const width of [320, 360, 390, 430]) {
  test(`Items filters and navigation fit at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 720 });
    await page.goto('./');
    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    await nav.getByRole('button', { name: 'Items' }).click();
    const filters = page.getByRole('region', { name: 'Stock filters' });
    await expect(filters.getByRole('button')).toHaveCount(5);
    const geometry = await filters.evaluate((row) => {
      const buttons = [...row.querySelectorAll('button')];
      return {
        pageFits: document.documentElement.scrollWidth <= innerWidth && row.getBoundingClientRect().right <= innerWidth,
        labelsFit: buttons.every((button) => button.scrollWidth <= button.clientWidth && button.getBoundingClientRect().height >= 44),
        separated: buttons.slice(1).every((button, index) =>
          button.getBoundingClientRect().left - buttons[index].getBoundingClientRect().right >= 5),
      };
    });
    expect(geometry).toEqual({ pageFits: true, labelsFit: true, separated: true });
    const position = await nav.boundingBox();
    const unassigned = filters.getByRole('button', { name: 'Unassigned' });
    await unassigned.click();
    await expect(unassigned).toHaveAttribute('aria-pressed', 'true');
    expect(await nav.boundingBox()).toEqual(position);
    await expect(nav).toBeInViewport();
  });
}
