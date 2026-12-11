import test from 'node:test';
import assert from 'node:assert/strict';
import { posterWallSequence, wallCellsForWidth } from '../../js/logic/wall.js';

test('dinding poster: urutan genap menutup marquee, mobile lebih sedikit', () => {
  const posters = Array.from({ length: 10 }, (_, i) => ({ url: `p${i}` }));
  assert.equal(posterWallSequence(posters, 0, 40).length, 40);
  assert.equal(posterWallSequence(posters, 1, 24).length, 40); // reps genap dari 10 poster
  assert.equal(posterWallSequence(posters.slice(0, 6), 0, 24).length, 24);
  assert.equal(wallCellsForWidth(390), 24);
  assert.equal(wallCellsForWidth(1440), 40);
});
