import test from 'node:test';
import assert from 'node:assert/strict';
import { lastActivityAt, sortByLastActivity } from '../../js/logic/activity.js';
import { posterSrc, safePosterUrl } from '../../js/logic/poster.js';
import { availabilityUpdatedLabel } from '../../js/logic/availability.js';

test('aktivitas terakhir: updated_at menang, lalu finished_on, lalu created_at', () => {
  const t = { updated_at: '2026-12-10T00:00:00Z', finished_on: '2026-12-11', created_at: '2026-12-01T00:00:00Z' };
  assert.equal(lastActivityAt(t), new Date(t.updated_at).getTime());
  delete t.updated_at;
  assert.equal(lastActivityAt(t), new Date('2026-12-11').getTime());
  delete t.finished_on;
  assert.equal(lastActivityAt(t), new Date(t.created_at).getTime());
  const sorted = sortByLastActivity([
    { title: 'lama', created_at: '2026-12-01T00:00:00Z' },
    { title: 'baru', updated_at: '2026-12-12T00:00:00Z', created_at: '2026-11-01T00:00:00Z' },
  ]);
  assert.equal(sorted[0].title, 'baru');
});

test('poster hanya https/data gambar/aset lokal', () => {
  assert.equal(posterSrc({ poster_url: 'https://image.tmdb.org/x.jpg' }), 'https://image.tmdb.org/x.jpg');
  assert.equal(posterSrc({ poster_url: 'http://example.com/x.jpg' }), 'img/no-poster.svg');
  assert.equal(posterSrc({ poster_url: 'javascript:alert(1)' }), 'img/no-poster.svg');
  assert.equal(safePosterUrl('data:image/webp;base64,abc'), 'data:image/webp;base64,abc');
});

test('label ketersediaan dari tanggal cache sebenarnya', () => {
  const now = new Date(2026, 11, 12, 12, 0);
  assert.equal(availabilityUpdatedLabel(new Date(2026, 11, 12, 1).toISOString(), now), 'Diperbarui hari ini');
  assert.equal(availabilityUpdatedLabel(new Date(2026, 11, 11, 23).toISOString(), now), 'Diperbarui kemarin');
  assert.match(availabilityUpdatedLabel(new Date(2026, 11, 1).toISOString(), now), /Diperbarui 1 Des 2026/);
  assert.equal(availabilityUpdatedLabel(null, now), null);
});
