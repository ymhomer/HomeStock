import Dexie, { type EntityTable } from 'dexie';

export const spaceTypes = ['Other', 'Room', 'Bedroom', 'Cabinet', 'Table', 'Drawer', 'Box', 'Shelf'] as const;
export type SpaceType = typeof spaceTypes[number];
export type SpaceDetails = { alias?: string; note?: string; movable?: boolean };
export type Space = SpaceDetails & { id: string; name: string; parent: string | null; type?: SpaceType; code?: string };

export function nextSpaceCode(siblings: Space[], type: SpaceType) {
  const prefix = type[0];
  const used = new Set(siblings.map((space) => space.code));
  let number = 1;
  while (used.has(prefix + String(number).padStart(3, '0'))) number++;
  return prefix + String(number).padStart(3, '0');
}
export const itemCategories = ['General', 'Food', 'Household supplies', 'Tools', 'Electronics', 'Accessories', 'Documents', 'Medicine', 'Clothing', 'Collectibles'] as const;
export const dateLabels = ['Best before', 'Use by', 'Expiry date'] as const;
export type ExpiryRule = { mode: 'none' | 'unknown' }
  | { mode: 'specific'; label: typeof dateLabels[number] }
  | { mode: 'estimate'; amount: number; period: 'days' | 'weeks' | 'months' };
export type ItemDetails = { category: string; unit: string; alias: string; notes: string; rule: ExpiryRule };
export type Item = { id: string; name: string; minimum: number; details?: ItemDetails };
export type Lot = { id: string; item: string; space: string | null; quantity: number; expiry: string; rule?: ExpiryRule; acquired?: string };
export type BulkRow = { name: string; quantity: number; category: string; decision: string };

const normalizeName = (name: string) => name.trim().toLowerCase();
export function bulkMatches(items: Item[], name: string) {
  const normalized = normalizeName(name);
  return normalized ? items.filter((item) => normalizeName(item.name) === normalized ||
    normalizeName(item.details?.alias ?? '') === normalized) : [];
}

export function bulkIssues(rows: BulkRow[], items: Item[]) {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const key = normalizeName(row.name);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return rows.map((row) => {
    const matches = bulkMatches(items, row.name);
    const repeated = (counts.get(normalizeName(row.name)) ?? 0) > 1;
    return {
      name: !validName(row.name) ? 'Enter a name of up to 120 characters.' : '',
      quantity: !validQuantity(row.quantity) ? 'Enter a positive whole quantity.' : '',
      decision: row.decision.startsWith('item:')
        ? matches.some((item) => `item:${item.id}` === row.decision) ? '' : 'Choose an existing match again.'
        : row.decision === 'new' || (!row.decision && !matches.length && !repeated) ? ''
        : 'Choose whether to restock or create a separate item.',
      category: !itemCategories.some((category) => category === row.category) ? 'Choose a valid category.' : '',
    };
  });
}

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
const validDetails = ({ alias, note, movable }: SpaceDetails) =>
  (alias === undefined || (typeof alias === 'string' && alias.length <= 120)) &&
  (note === undefined || (typeof note === 'string' && note.length <= 500)) &&
  (movable === undefined || typeof movable === 'boolean');
const identifier = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 128;
const record = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

function readRule(value: unknown): ExpiryRule {
  if (record(value)) {
    if (value.mode === 'none' || value.mode === 'unknown') return { mode: value.mode };
    if (value.mode === 'specific' && dateLabels.some((label) => label === value.label)) {
      return { mode: value.mode, label: value.label as typeof dateLabels[number] };
    }
    if (value.mode === 'estimate' && typeof value.amount === 'number' && validQuantity(value.amount) && value.amount <= 999 &&
        (value.period === 'days' || value.period === 'weeks' || value.period === 'months')) {
      return { mode: value.mode, amount: value.amount, period: value.period };
    }
  }
  throw new Error('Check the expiry rule.');
}

function readItemDetails(value: unknown): ItemDetails {
  if (!record(value) || !validName(value.category) || !validName(value.unit) || value.unit.length > 24 ||
      typeof value.alias !== 'string' || value.alias.length > 120 ||
      typeof value.notes !== 'string' || value.notes.length > 500) throw new Error('Check the item details.');
  return { category: value.category, unit: value.unit, alias: value.alias, notes: value.notes, rule: readRule(value.rule) };
}

export function computeExpiry(rule: ExpiryRule, specific: string, acquired: string) {
  if (rule.mode === 'specific') {
    if (!validDate(specific)) throw new Error('Enter a valid expiry date.');
    return specific;
  }
  if (rule.mode !== 'estimate') return '';
  if (!acquired || !validDate(acquired)) throw new Error('Enter an acquisition date.');
  const date = new Date(acquired);
  if (rule.period === 'months') {
    const day = date.getUTCDate();
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + rule.amount);
    const last = new Date(date);
    last.setUTCMonth(last.getUTCMonth() + 1, 0);
    date.setUTCDate(Math.min(day, last.getUTCDate()));
  } else {
    date.setUTCDate(date.getUTCDate() + rule.amount * (rule.period === 'weeks' ? 7 : 1));
  }
  const expiry = date.toISOString().slice(0, 10);
  if (!validDate(expiry)) throw new Error('The estimated expiry is outside the supported date range.');
  return expiry;
}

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
    if (!validDetails(space)) throw new Error('Invalid location details.');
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
    spaces: spaces.map(({ id, name, parent, type, code, alias, note, movable }) => ({
      id, name, parent, ...(type !== undefined ? { type } : {}), ...(code !== undefined ? { code } : {}),
      ...(alias !== undefined ? { alias } : {}), ...(note !== undefined ? { note } : {}),
      ...(movable !== undefined ? { movable } : {}),
    })),
    items: items.map(({ id, name, minimum, details }) => ({
      id, name, minimum, ...(details === undefined ? {} : { details: readItemDetails(details) }),
    })),
    lots: lots.map(({ id, item, space, quantity, expiry, rule, acquired }) => {
      if (acquired !== undefined && !validDate(acquired)) throw new Error('Invalid acquisition date.');
      return { id, item, space, quantity, expiry, ...(rule === undefined ? {} : { rule: readRule(rule) }),
        ...(acquired === undefined ? {} : { acquired }) };
    }),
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

  async function saveSpace(id: string | null, name: string, parent: string | null, type: SpaceType, details: SpaceDetails) {
    if (!validName(name)) throw new Error('Enter a space name.');
    if (!spaceTypes.includes(type)) throw new Error('Choose a valid location type.');
    if (!validDetails(details)) throw new Error('Check the location details.');
    await db.transaction('rw', db.spaces, async () => {
      await validateSpace(parent);
      const spaces = await db.spaces.toArray();
      const current = id === null ? undefined : spaces.find((space) => space.id === id);
      if (id !== null && !current) throw new Error('The location no longer exists.');
      if (current && spaceTrail(spaces, parent).some((space) => space.id === current.id)) {
        throw new Error('Choose a parent outside this location and its subspaces.');
      }
      const siblings = spaces.filter((space) => space.parent === parent && space.id !== id);
      if (siblings.some((space) => space.name.toLowerCase() === name.trim().toLowerCase())) {
        throw new Error('A space with that name already exists here.');
      }
      const code = current?.parent === parent && current?.type === type && current.code
        ? current.code : nextSpaceCode(siblings, type);
      await db.spaces.put({ id: id ?? crypto.randomUUID(), name: name.trim(), parent, type, code, ...details });
    });
  }

  async function acquire(itemId: string | null, name: string, minimum: number, quantity: number, space: string | null, expiry: string,
    options?: { details?: ItemDetails; rule: ExpiryRule; acquired: string }) {
    if (!validQuantity(quantity) || !validDate(expiry)) throw new Error('Enter a positive whole quantity and a valid date.');
    if (itemId === null && (!validName(name) || !Number.isSafeInteger(minimum) || minimum < 0)) throw new Error('Check the name and low-stock threshold.');
    const rule = options ? readRule(options.rule) : undefined;
    const details = options?.details ? readItemDetails(options.details) : undefined;
    const due = rule && options ? computeExpiry(rule, expiry, options.acquired) : expiry;
    await db.transaction('rw', tables, async () => {
      await validateSpace(space);
      const item = itemId === null ? { id: crypto.randomUUID(), name: name.trim(), minimum, ...(details ? { details } : {}) } : await db.items.get(itemId);
      if (!item) throw new Error('Item no longer exists.');
      if (itemId === null) await db.items.add(item);
      await db.lots.add({ id: crypto.randomUUID(), item: item.id, space, quantity, expiry: due,
        ...(rule ? { rule } : {}), ...(rule?.mode === 'estimate' && options ? { acquired: options.acquired } : {}) });
      await writeEntry(item, quantity, itemId === null ? 'Added' : 'Restocked', null, space);
    });
  }

  return {
    read: () => db.transaction('r', tables, async (): Promise<Inventory> => ({
      spaces: await db.spaces.toArray(), items: await db.items.toArray(), lots: await db.lots.toArray(),
      entries: await db.entries.orderBy('date').reverse().toArray(),
    })),
    async addSpace(name: string, parent: string | null, type: SpaceType = 'Other', details: SpaceDetails = {}) {
      await saveSpace(null, name, parent, type, details);
    },
    async updateSpace(id: string, name: string, parent: string | null, type: SpaceType, details: SpaceDetails) {
      await saveSpace(id, name, parent, type, details);
    },
    acquire,
    async acquireBulk(rows: BulkRow[], space: string | null, acquired: string) {
      if (!rows.length || rows.length > 50) throw new Error('Enter 1 to 50 rows.');
      if (!acquired || !validDate(acquired)) throw new Error('Enter a valid acquisition date.');
      await db.transaction('rw', tables, async () => {
        await validateSpace(space);
        const items = await db.items.toArray();
        const issues = bulkIssues(rows, items);
        const invalid = issues.findIndex((row) => Object.values(row).some(Boolean));
        if (invalid !== -1) {
          throw new Error(`Row ${invalid + 1}: ${Object.values(issues[invalid]).find(Boolean)}`);
        }
        for (const row of rows) {
          const id = row.decision.startsWith('item:') ? row.decision.slice(5) : null;
          const existing = id ? items.find((item) => item.id === id) : undefined;
          const rule: ExpiryRule = existing?.details?.rule ?? { mode: 'unknown' };
          const details = id === null ? { category: row.category, unit: 'pcs', alias: '', notes: '', rule } : undefined;
          await acquire(id, row.name, 0, row.quantity, space, '', { rule, acquired, details });
        }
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
