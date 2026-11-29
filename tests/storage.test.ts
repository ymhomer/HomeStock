import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { expect, test } from 'vitest';

test('Dexie writes and reads a record across database instances', async () => {
  const db = new Dexie('homestock-environment-check');
  const reopened = new Dexie(db.name);
  for (const connection of [db, reopened]) {
    connection.version(1).stores({ sample: 'id' });
  }

  try {
    await db.table('sample').add({ id: 'example', name: 'Example' });
    db.close();
    expect(await reopened.table('sample').get('example')).toEqual({ id: 'example', name: 'Example' });
  } finally {
    reopened.close();
    await db.delete();
  }
});
