import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { backupText, createInventory } from '../src/inventory';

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
