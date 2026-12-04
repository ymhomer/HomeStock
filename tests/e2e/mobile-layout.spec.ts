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

test('browser Back unwinds the location picker without clearing the item draft', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto('./');
  await page.getByRole('button', { name: 'Browse spaces' }).click();
  await page.getByRole('button', { name: 'Add location' }).click();
  await page.getByLabel('Location name').fill('Kitchen');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: 'Add item' }).click();
  const add = page.getByRole('dialog', { name: 'Add item' });
  await add.getByLabel('Item name').fill('Tea');
  await add.getByRole('button', { name: 'Unassigned' }).click();
  const picker = page.getByRole('dialog', { name: 'Choose location' });
  await picker.getByRole('button', { name: 'Kitchen' }).click();
  await page.goBack();
  await expect(picker.getByText('All spaces')).toBeVisible();
  await page.goBack();
  await expect(picker).toHaveCount(0);
  await expect(add.getByLabel('Item name')).toHaveValue('Tea');
  await expect(add.getByRole('button', { name: 'Unassigned' })).toBeVisible();

  await add.getByRole('button', { name: 'Unassigned' }).click();
  await picker.getByRole('button', { name: 'Kitchen' }).click();
  await picker.getByRole('button', { name: 'Select this space' }).click();
  await expect(add.getByRole('button', { name: 'Kitchen' })).toBeVisible();
  await expect(add.getByLabel('Item name')).toHaveValue('Tea');
  await page.setViewportSize({ width: 320, height: 360 });
  await expect(add.getByRole('button', { name: 'Save', exact: true })).toBeInViewport();
  await add.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(add).toHaveCount(0);
  await page.getByRole('button', { name: /^Kitchen/ }).click();
  await expect(page.getByRole('button', { name: /Tea/ })).toBeVisible();
});

test('Back visits pages and stays on the initial Home entry', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto('./');
  const heading = page.locator('h1');
  const navigation = page.getByRole('navigation', { name: 'Main navigation' });
  await navigation.getByRole('button', { name: 'Items' }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(heading).toHaveText('Settings');
  await page.getByRole('button', { name: 'Back from settings' }).click();
  await expect(heading).toHaveText('Items');
  await page.goForward();
  await expect(heading).toHaveText('Settings');
  await page.goBack();
  await expect(heading).toHaveText('Items');
  await page.goBack();
  await expect(heading).toHaveText('My home');
  for (let attempt = 0; attempt < 2; attempt++) {
    await page.goBack();
    await expect.poll(() => page.evaluate(() => history.state?.homestockRoute?.page)).toBe('Home');
    await expect(heading).toHaveText('My home');
  }
  await navigation.getByRole('button', { name: 'Activity' }).click();
  await page.goBack();
  await expect(heading).toHaveText('My home');
});

test('Back returns from a subspace and from a search result', async ({ page }) => {
  await page.goto('./');
  const heading = page.locator('h1');
  await page.getByRole('button', { name: 'Browse spaces' }).click();
  for (const name of ['Kitchen', 'Pantry']) {
    await page.getByRole('button', { name: 'Add location' }).click();
    await page.getByLabel('Location name').fill(name);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByRole('button', { name: new RegExp('^' + name) }).click();
    await expect(heading).toHaveText(name);
  }
  await page.goBack();
  await expect(heading).toHaveText('Kitchen');
  await page.goBack();
  await expect(heading).toHaveText('Spaces');
  await page.getByRole('button', { name: 'Global search' }).click();
  const search = page.getByRole('dialog');
  await search.locator('input').fill('Pantry');
  await search.getByRole('button', { name: /Pantry/ }).click();
  await expect(heading).toHaveText('Pantry');
  await page.goBack();
  await expect(heading).toHaveText('Spaces');
  await expect(search).toHaveCount(0);
});
