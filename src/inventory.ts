import Dexie, { type EntityTable } from 'dexie';

export const spaceTypes = ['Other', 'Room', 'Bedroom', 'Cabinet', 'Table', 'Drawer', 'Box', 'Shelf'] as const;
export type SpaceType = typeof spaceTypes[number];
export type Space = { id: string; name: string; parent: string | null; type?: SpaceType; code?: string };

export function nextSpaceCode(siblings: Space[], type: SpaceType) {
  const prefix = type[0];
  const used = new Set(siblings.map((space) => space.code));
  let number = 1;
  while (used.has(prefix + String(number).padStart(3, '0'))) number++;
  return prefix + String(number).padStart(3, '0');
}
export type Item = { id: string; name: string; minimum: number };
export type Lot = { id: string; item: string; space: string | null; quantity: number; expiry: string };
export type Entry = {
  id: string; date: string; item: string; name: string; quantity: number;
  action: 'Added' | 'Restocked' | 'Used' | 'Moved'; from: string | null; to: string | null;
};
export type Inventory = { spaces: Space[]; items: Item[]; lots: Lot[]; entries: Entry[] };

class InventoryDatabase extends Dexie {
  spaces!: EntityTable<Space, 'id'>;
  items!: EntityTable<Item, 'id'>;
  lots!: EntityTable<Lot, 'id'>;
  entries!: EntityTable<Entry, 'id'>;
  recovery!: EntityTable<{ id: string; backup: string }, 'id'>;

  constructor(name: string) {
    super(name);
    this.version(1).stores({ spaces: 'id, parent', items: 'id', lots: 'id, item', entries: 'id, date' });
    this.version(2).stores({ recovery: 'id' });
  }
}

const validQuantity = (value: number) => Number.isSafeInteger(value) && value > 0;
const validName = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.length <= 120;
const validDate = (value: unknown): value is string => {
  if (value === '') return true;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};
const identifier = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 128;
const record = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

export function readBackup(text: string): Inventory {
  const data: unknown = JSON.parse(text);
  if (!record(data) || data.format !== 'homestock' || data.version !== 1) {
    throw new Error('Choose a HomeStock version 1 backup.');
  }
  const { spaces, items, lots, entries } = data;
  if (!Array.isArray(spaces) || !Array.isArray(items) || !Array.isArray(lots) || !Array.isArray(entries)) {
    throw new Error('The backup is missing inventory tables.');
  }
  const unique = (rows: unknown[]) => {
    const ids = new Set<string>();
    for (const row of rows) {
      if (!record(row) || !identifier(row.id) || ids.has(row.id)) throw new Error('Invalid or duplicate record ID.');
      ids.add(row.id);
    }
    return ids;
  };
  const spaceIds = unique(spaces);
  const itemIds = unique(items);
  unique(lots);
  unique(entries);
  const location = (id: unknown) => id === null || (identifier(id) && spaceIds.has(id));
  const parents = new Map<string, string | null>();
  for (const space of spaces) {
    if (!validName(space.name) || !location(space.parent)) throw new Error('Invalid space or parent.');
    if (space.type !== undefined && !spaceTypes.includes(space.type)) throw new Error('Invalid location type.');
    if (space.code !== undefined && (typeof space.code !== 'string' || !/^[A-Z][0-9]{3,}$/.test(space.code))) {
      throw new Error('Invalid location code.');
    }
    parents.set(space.id, space.parent);
  }
  for (const id of spaceIds) {
    const visited = new Set([id]);
    let parent = parents.get(id);
    while (parent != null) {
      if (visited.has(parent)) throw new Error('The backup contains a circular space hierarchy.');
      visited.add(parent);
      parent = parents.get(parent);
    }
  }
  for (const item of items) {
    if (!validName(item.name) || !Number.isSafeInteger(item.minimum) || item.minimum < 0) throw new Error('Invalid item.');
  }
  for (const lot of lots) {
    if (!itemIds.has(lot.item) || !location(lot.space) || !validQuantity(lot.quantity) || !validDate(lot.expiry)) {
      throw new Error('Invalid lot, quantity, expiry date or location.');
    }
  }
  for (const entry of entries) {
    if (!itemIds.has(entry.item) || !validName(entry.name) || !validQuantity(entry.quantity) ||
        !['Added', 'Restocked', 'Used', 'Moved'].includes(entry.action) ||
        !location(entry.from) || !location(entry.to) ||
        typeof entry.date !== 'string' || !Number.isFinite(Date.parse(entry.date))) throw new Error('Invalid activity record.');
  }
  return {
    spaces: spaces.map(({ id, name, parent, type, code }) =>
      ({ id, name, parent, ...(type !== undefined ? { type } : {}), ...(code !== undefined ? { code } : {}) })),
    items: items.map(({ id, name, minimum }) => ({ id, name, minimum })),
    lots: lots.map(({ id, item, space, quantity, expiry }) => ({ id, item, space, quantity, expiry })),
    entries: entries.map(({ id, date, item, name, quantity, action, from, to }) =>
      ({ id, date, item, name, quantity, action, from, to })),
  };
}

export function backupText(data: Inventory) {
  return JSON.stringify({ format: 'homestock', version: 1, ...data }, null, 2);
}

export function createInventory(name = 'homestock-local') {
  const db = new InventoryDatabase(name);
  const tables = [db.spaces, db.items, db.lots, db.entries];
  const validateSpace = async (id: string | null) => {
    if (id !== null && !(await db.spaces.get(id))) throw new Error('Choose an existing space.');
  };
  const writeEntry = (item: Item, quantity: number, action: Entry['action'], from: string | null, to: string | null) =>
    db.entries.add({ id: crypto.randomUUID(), date: new Date().toISOString(), item: item.id, name: item.name, quantity, action, from, to });

  return {
    read: () => db.transaction('r', tables, async (): Promise<Inventory> => ({
      spaces: await db.spaces.toArray(), items: await db.items.toArray(), lots: await db.lots.toArray(),
      entries: await db.entries.orderBy('date').reverse().toArray(),
    })),
    async addSpace(name: string, parent: string | null, type: SpaceType = 'Other') {
      if (!validName(name)) throw new Error('Enter a space name.');
      if (!spaceTypes.includes(type)) throw new Error('Choose a valid location type.');
      await db.transaction('rw', tables, async () => {
        await validateSpace(parent);
        const siblings = await db.spaces.filter((space) => space.parent === parent).toArray();
        if (siblings.some((space) => space.name.toLowerCase() === name.trim().toLowerCase())) {
          throw new Error('A space with that name already exists here.');
        }
        await db.spaces.add({ id: crypto.randomUUID(), name: name.trim(), parent, type, code: nextSpaceCode(siblings, type) });
      });
    },
    async acquire(itemId: string | null, name: string, minimum: number, quantity: number, space: string | null, expiry: string) {
      if (!validQuantity(quantity) || !validDate(expiry)) throw new Error('Enter a positive whole quantity and a valid date.');
      if (itemId === null && (!validName(name) || !Number.isSafeInteger(minimum) || minimum < 0)) throw new Error('Check the name and low-stock threshold.');
      await db.transaction('rw', tables, async () => {
        await validateSpace(space);
        const item = itemId === null ? { id: crypto.randomUUID(), name: name.trim(), minimum } : await db.items.get(itemId);
        if (!item) throw new Error('Item no longer exists.');
        if (itemId === null) await db.items.add(item);
        await db.lots.add({ id: crypto.randomUUID(), item: item.id, space, quantity, expiry });
        await writeEntry(item, quantity, itemId === null ? 'Added' : 'Restocked', null, space);
      });
    },
    async change(lotId: string, quantity: number, action: 'Used' | 'Moved', destination: string | null) {
      if (!validQuantity(quantity)) throw new Error('Enter a positive whole quantity.');
      await db.transaction('rw', tables, async () => {
        const lot = await db.lots.get(lotId);
        if (!lot || quantity > lot.quantity) throw new Error('The batch has insufficient stock.');
        const item = await db.items.get(lot.item);
        if (!item) throw new Error('Item no longer exists.');
        if (action === 'Moved') {
          await validateSpace(destination);
          if (lot.space === destination) throw new Error('Choose a different destination.');
          await db.lots.add({ ...lot, id: crypto.randomUUID(), space: destination, quantity });
        }
        if (quantity === lot.quantity) await db.lots.delete(lot.id);
        else await db.lots.update(lot.id, { quantity: lot.quantity - quantity });
        await writeEntry(item, quantity, action, lot.space, action === 'Moved' ? destination : null);
      });
    },
    async restore(text: string) {
      const data = readBackup(text);
      return db.transaction('rw', [...tables, db.recovery], async () => {
        const previous: Inventory = {
          spaces: await db.spaces.toArray(), items: await db.items.toArray(),
          lots: await db.lots.toArray(), entries: await db.entries.toArray(),
        };
        const backup = backupText(previous);
        await db.recovery.put({ id: 'before-restore', backup });
        await Promise.all(tables.map((table) => table.clear()));
        await db.spaces.bulkAdd(data.spaces);
        await db.items.bulkAdd(data.items);
        await db.lots.bulkAdd(data.lots);
        await db.entries.bulkAdd(data.entries);
        return backup;
      });
    },
    readRecovery: async () => (await db.recovery.get('before-restore'))?.backup,
    deleteDatabase: () => db.delete(),
  };
}

export function spaceTrail(spaces: Space[], id: string | null): Space[] {
  const trail: Space[] = [];
  while (id !== null) {
    const space = spaces.find((candidate) => candidate.id === id);
    if (!space) break;
    trail.unshift(space);
    id = space.parent;
  }
  return trail;
}

export function spacePath(spaces: Space[], id: string | null): string {
  return spaceTrail(spaces, id).map((space) => space.name).join(' / ') || 'Unassigned';
}
