import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanOverview, overviewForDisplay } from '../../js/logic/overview.js';

test('cleanOverview: kosong dan whitespace jadi null', () => {
  assert.equal(cleanOverview(''), null);
  assert.equal(cleanOverview('   \n\t '), null);
  assert.equal(cleanOverview(null), null);
  assert.equal(cleanOverview(undefined), null);
  assert.equal(cleanOverview(42), null);
  assert.equal(cleanOverview('  Sinopsis asli  '), 'Sinopsis asli');
});

test('overviewForDisplay: tersimpan ada selalu menang', () => {
  assert.deepEqual(
    overviewForDisplay('Sinopsis Indonesia', { overview: 'English synopsis', overview_lang: 'en' }),
    { text: 'Sinopsis Indonesia', lang: null },
  );
});

test('overviewForDisplay: tersimpan kosong memakai fallback en berlabel', () => {
  assert.deepEqual(
    overviewForDisplay('', { overview: 'English synopsis', overview_lang: 'en' }),
    { text: 'English synopsis', lang: 'en' },
  );
  assert.deepEqual(
    overviewForDisplay('   ', { overview: 'Sinopsis Indonesia', overview_lang: 'id' }),
    { text: 'Sinopsis Indonesia', lang: 'id' },
  );
});

test('overviewForDisplay: dua-duanya kosong jadi null', () => {
  assert.deepEqual(overviewForDisplay('', { overview: '', overview_lang: null }), { text: null, lang: null });
  assert.deepEqual(overviewForDisplay(null, null), { text: null, lang: null });
});
