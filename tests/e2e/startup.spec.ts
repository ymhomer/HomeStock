import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 320, height: 720 } });

test('empty inventory, nested location, stock use, search and offline reload', async ({ page, context }) => {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Home inventory' })).toBeVisible();
  await expect(page.getByText('No items yet.', { exact: false })).toBeVisible();
  await expect(page.locator('ion-content')).toHaveClass(/hydrated/);
  await page.getByRole('button', { name: 'Browse spaces' }).click();
  await expect(page.getByText('No spaces yet.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Add space' }).click();
  await page.getByLabel('Space name').fill('Kitchen');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: 'Kitchen' }).click();
  await expect(page.getByRole('heading', { name: 'Kitchen', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Add subspace' }).click();
  await expect(page.getByText('Inside: Kitchen')).toBeVisible();
  const dialogBounds = await page.getByRole('dialog').boundingBox();
  const inputBounds = await page.getByLabel('Space name').boundingBox();
  expect(dialogBounds).not.toBeNull();
  expect(inputBounds).not.toBeNull();
  expect(inputBounds!.x - dialogBounds!.x).toBeGreaterThan(10);
  expect(dialogBounds!.x + dialogBounds!.width - inputBounds!.x - inputBounds!.width).toBeGreaterThan(10);
  await page.getByLabel('Space name').fill('Upper shelf');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: 'Upper shelf' }).click();
  const path = page.getByRole('navigation', { name: 'Space path' });
  await expect(path.locator('[aria-current=page]')).toHaveText('Upper shelf');
  await expect(page.getByText('No items stored directly here.')).toBeVisible();
  await path.getByRole('button', { name: 'Kitchen' }).click();
  await expect(page.getByRole('heading', { name: 'Kitchen', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Upper shelf' }).click();
  await page.getByRole('button', { name: 'Add item here' }).click();
  await page.getByLabel('Item name').fill('Tea');
  await page.getByLabel('Quantity').fill('3');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Home' }).click();
  await page.getByRole('searchbox').fill('Upper shelf');
  await page.getByRole('button', { name: 'Tea 3 in stock' }).click();
  await page.getByRole('button', { name: 'Use', exact: true }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Tea 2 in stock' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Home inventory' })).toBeVisible();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Items' }).click();
  await expect(page.getByRole('button', { name: 'Tea 2 in stock' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('backup restore previews the replacement and retains the original snapshot', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Add item' }).click();
  await page.getByLabel('Item name').fill('Existing item');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: 'Settings' }).click();

  await page.getByLabel('Import HomeStock backup').setInputFiles('tests/fixtures/empty-backup.json');
  await expect(page.getByRole('dialog', { name: 'Restore backup' })).toBeVisible();
  await page.getByRole('button', { name: 'Replace inventory' }).click();
  await expect(page.getByRole('status')).toContainText('Backup restored.');
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export pre-restore backup' }).click();
  expect((await downloaded).suggestedFilename()).toBe('homestock-before-restore.json');
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Items' }).click();
  await expect(page.getByText('No items yet.')).toBeVisible();
});
