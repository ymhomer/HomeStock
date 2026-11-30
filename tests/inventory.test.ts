import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { backupText, createInventory, computeExpiry, spacePath } from '../src/inventory';

test('stock changes stay atomic and preserve expiry across a transfer', async () => {
  const repository = createInventory('inventory-test');
  try {
    await repository.addSpace('Kitchen', null);
    const parent = (await repository.read()).spaces[0];
    await repository.addSpace('Drawer', parent.id);
    const destination = (await repository.read()).spaces.find((space) => space.parent === parent.id)!;
    await repository.acquire(null, 'Tea', 1, 4, parent.id, '2027-02-28');
    const original = (await repository.read()).lots[0];
    await expect(repository.change(original.id, 5, 'Used', null)).rejects.toThrow('insufficient');
    await repository.change(original.id, 2, 'Moved', destination.id);
    const contents = await repository.read();
    expect(contents.lots).toHaveLength(2);
    expect(contents.lots.every((lot) => lot.quantity === 2 && lot.expiry === original.expiry)).toBe(true);
    expect(contents.entries).toHaveLength(2);
    const invalid = { ...contents, spaces: [{ ...parent, parent: parent.id }, destination] };
    await expect(repository.restore(backupText(invalid))).rejects.toThrow('circular');
    expect(await repository.read()).toEqual(contents);
    const previous = await repository.restore(backupText({ spaces: [], items: [], lots: [], entries: [] }));
    expect((await repository.read()).items).toEqual([]);
    expect(await repository.readRecovery()).toBe(previous);
    await repository.restore(previous);
    expect(await repository.read()).toEqual(contents);
  } finally {
    await repository.deleteDatabase();
  }
});

test('moving a container preserves its stock and excludes circular destinations', async () => {
  const repository = createInventory('container-move-test');
  try {
    await repository.addSpace('Kitchen', null, 'Room');
    await repository.addSpace('Storage', null, 'Room');
    const { spaces } = await repository.read();
    const kitchen = spaces.find((space) => space.name === 'Kitchen')!;
    const storage = spaces.find((space) => space.name === 'Storage')!;
    await repository.addSpace('Toolbox', kitchen.id, 'Box');
    const box = (await repository.read()).spaces.find((space) => space.name === 'Toolbox')!;
    await repository.addSpace('Top tray', box.id, 'Shelf');
    const tray = (await repository.read()).spaces.find((space) => space.name === 'Top tray')!;
    await repository.acquire(null, 'Wrench', 0, 1, tray.id, '');
    await repository.addSpace('Supplies', storage.id, 'Box');

    const before = await repository.read();
    await expect(repository.updateSpace(box.id, box.name, tray.id, 'Box', {})).rejects.toThrow('outside');
    expect(await repository.read()).toEqual(before);
    await repository.updateSpace(box.id, 'Tool case', storage.id, 'Box', {
      alias: 'Toolbox', note: 'Portable tools', movable: true,
    });
    const moved = await repository.read();
    expect(spacePath(moved.spaces, tray.id)).toBe('Storage / Tool case / Top tray');
    expect(moved.spaces.find((space) => space.id === box.id)).toMatchObject({ code: 'B002', alias: 'Toolbox', movable: true });
    expect(moved.lots).toEqual(before.lots);
    expect(moved.entries).toEqual(before.entries);
    await repository.restore(backupText(moved));
    expect(await repository.read()).toEqual(moved);
  } finally {
    await repository.deleteDatabase();
  }
});

test('estimated expiry clamps calendar months and preserves batch rules in backups', async () => {
  const rule = { mode: 'estimate', amount: 1, period: 'months' } as const;
  expect(computeExpiry(rule, '', '2028-01-31')).toBe('2028-02-29');
  const repository = createInventory('expiry-rule-test');
  try {
    const details = { category: 'Food', unit: 'bottles', alias: 'Yogurt drink', notes: '', rule };
    await repository.acquire(null, 'Yogurt', 1, 2, null, '', { details, rule, acquired: '2027-01-31' });
    const first = await repository.read();
    await repository.acquire(first.items[0].id, '', 0, 1, null, '', { rule, acquired: '2027-03-31' });
    const actual = await repository.read();
    expect(actual.lots.map((lot) => lot.expiry).sort()).toEqual(['2027-02-28', '2027-04-30']);
    await repository.restore(backupText(actual));
    expect(await repository.read()).toEqual(actual);
  } finally {
    await repository.deleteDatabase();
  }
});

test('bulk rows require an explicit duplicate decision and fail atomically', async () => {
  const repository = createInventory('bulk-acquire-test');
  const newRow = { name: 'New supply', quantity: 2, category: 'General', decision: '' };
  try {
    const rule = { mode: 'estimate', amount: 1, period: 'months' } as const;
    const details = { category: 'Food', unit: 'pcs', alias: 'Existing alias', notes: '', rule };
    await repository.acquire(null, 'Existing stock', 0, 1, null, '', { details, rule, acquired: '2027-01-01' });
    const original = await repository.read();
    const item = original.items[0];
    await expect(repository.acquireBulk([newRow, { ...newRow, name: 'No quantity', quantity: 0 }], null, '2027-03-31')).rejects.toThrow('Row 2');
    await expect(repository.acquireBulk([newRow, { ...newRow, name: 'Existing alias' }], null, '2027-03-31')).rejects.toThrow('Choose whether');
    const restock = { ...newRow, name: 'Existing alias', quantity: 3, decision: `item:${item.id}` };
    await expect(repository.acquireBulk([newRow, restock], null, '9999-12-31')).rejects.toThrow('outside the supported');
    expect(await repository.read()).toEqual(original);

    await repository.acquireBulk([newRow, restock, { ...restock, decision: 'new' }], null, '2027-03-31');
    const result = await repository.read();
    expect(result.items).toHaveLength(3);
    expect(result.lots.filter((lot) => lot.item === item.id).map((lot) => [lot.quantity, lot.expiry])).toEqual(
      expect.arrayContaining([[1, '2027-02-01'], [3, '2027-04-30']]),
    );
    expect(result.entries.filter((entry) => entry.action === 'Restocked')).toHaveLength(1);
  } finally {
    await repository.deleteDatabase();
  }
});
