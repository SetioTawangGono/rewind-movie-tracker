import test from 'node:test';
import assert from 'node:assert/strict';
import { getProfileWith, updateProfileWith } from '../../js/logic/profile.js';

/** Mock Supabase stateful: tabel profiles Map, query chain select/insert/update. */
function mockClient({ user = { id: 'u1', user_metadata: {} }, rows = [], selectError = null, insertError = null, raceRow = null } = {}) {
  const table = new Map(rows.map((r) => [r.id, { ...r }]));
  const calls = { insert: 0, select: 0, update: 0 };
  function query(op, payload) {
    const filters = {};
    const q = {
      eq(col, val) { filters[col] = val; return q; },
      select() { return q; },
      async maybeSingle() {
        calls.select += 1;
        if (selectError) return { data: null, error: selectError };
        const row = table.get(filters.id);
        return { data: row ? { display_name: row.display_name, country: row.country } : null, error: null };
      },
      async single() {
        if (op !== 'insert') throw new Error('single hanya untuk insert di mock ini');
        calls.insert += 1;
        if (raceRow) {
          table.set(raceRow.id, { ...raceRow });
          return { data: null, error: { code: '23505', message: 'duplicate key' } };
        }
        if (insertError) return { data: null, error: insertError };
        if (table.has(payload.id)) return { data: null, error: { code: '23505', message: 'duplicate key' } };
        table.set(payload.id, { ...payload });
        return { data: { display_name: payload.display_name, country: payload.country }, error: null };
      },
      then(resolve, reject) {
        calls.update += 1;
        const row = table.get(filters.id);
        if (!row) return Promise.resolve({ data: [], error: null }).then(resolve, reject);
        Object.assign(row, payload);
        return Promise.resolve({ data: [{ id: row.id }], error: null }).then(resolve, reject);
      },
    };
    return q;
  }
  return {
    table,
    calls,
    auth: { getUser: async () => ({ data: { user }, error: null }) },
    from() {
      return {
        select: () => query('select'),
        insert: (row) => query('insert', row),
        update: (patch) => query('update', patch),
      };
    },
  };
}

test('profil ada: dikembalikan apa adanya, tidak insert', async () => {
  const client = mockClient({ rows: [{ id: 'u1', display_name: 'Kim', country: 'SG' }] });
  assert.deepEqual(await getProfileWith(client), { display_name: 'Kim', country: 'SG' });
  assert.equal(client.calls.insert, 0);
});

test('profil kosong: dibuat sendiri dari metadata, negara ID', async () => {
  const client = mockClient({ user: { id: 'u1', user_metadata: { display_name: '  Setio  ' } } });
  assert.deepEqual(await getProfileWith(client), { display_name: 'Setio', country: 'ID' });
  assert.deepEqual(client.table.get('u1'), { id: 'u1', display_name: 'Setio', country: 'ID' });
});

test('profil kosong tanpa metadata: display_name null, tetap dibuat', async () => {
  const client = mockClient({ user: { id: 'u1', user_metadata: { full_name: 'Nama OAuth' } } });
  assert.deepEqual(await getProfileWith(client), { display_name: 'Nama OAuth', country: 'ID' });
  const bare = mockClient();
  assert.deepEqual(await getProfileWith(bare), { display_name: null, country: 'ID' });
});

test('race insert 23505: baca ulang baris pemenang', async () => {
  const client = mockClient({ raceRow: { id: 'u1', display_name: 'Dari Trigger', country: 'ID' } });
  assert.deepEqual(await getProfileWith(client), { display_name: 'Dari Trigger', country: 'ID' });
  assert.equal(client.calls.insert, 1);
  assert.equal(client.calls.select, 2);
});

test('error asli select dan insert tetap throw, tidak ditelan', async () => {
  const selectBoom = { code: '42501', message: 'permission denied' };
  await assert.rejects(getProfileWith(mockClient({ selectError: selectBoom })), (e) => e === selectBoom);
  const insertBoom = { code: '42501', message: 'rls violation' };
  await assert.rejects(getProfileWith(mockClient({ insertError: insertBoom })), (e) => e === insertBoom);
});

test('tanpa sesi: throw, tidak menyentuh tabel', async () => {
  const client = mockClient({ user: null });
  await assert.rejects(getProfileWith(client), /Sesi tidak ditemukan/);
  assert.equal(client.calls.select, 0);
});

test('updateProfile: 0 baris jujur throw, baris ada tersimpan', async () => {
  await assert.rejects(updateProfileWith(mockClient(), { country: 'MY' }), /tidak ada yang tersimpan/);
  const client = mockClient({ rows: [{ id: 'u1', display_name: 'Kim', country: 'ID' }] });
  await updateProfileWith(client, { country: 'MY' });
  assert.equal(client.table.get('u1').country, 'MY');
});
