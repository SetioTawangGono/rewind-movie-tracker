import { test } from 'node:test';
import assert from 'node:assert/strict';
import { requireSession, redirectIfSignedIn, handleAuthError, isAuthError } from '../js/guard.js';

test('requireSession tanpa sesi mengalihkan ke login', async () => {
  let to = null;
  const redirect = (u) => { to = u; };
  assert.equal(await requireSession({ getSession: async () => null, redirect }), null);
  assert.equal(to, 'login.html');
});

test('requireSession dengan sesi mengembalikan sesi', async () => {
  let to = null;
  const s = { user: { id: 'x' } };
  assert.equal(await requireSession({ getSession: async () => s, redirect: (u) => { to = u; } }), s);
  assert.equal(to, null);
});

test('redirectIfSignedIn mengalihkan ke dashboard bila ada sesi', async () => {
  let to = null;
  const s = { user: { id: 'x' } };
  assert.equal(await redirectIfSignedIn({ getSession: async () => s, redirect: (u) => { to = u; } }), s);
  assert.equal(to, 'dashboard.html');
});

test('handleAuthError 401 true + redirect', () => {
  let to = null;
  assert.equal(handleAuthError({ status: 401 }, (u) => { to = u; }), true);
  assert.equal(to, 'login.html');
});

test('handleAuthError selain 401 false', () => {
  let to = null;
  assert.equal(handleAuthError({ status: 500 }, (u) => { to = u; }), false);
  assert.equal(handleAuthError(null, (u) => { to = u; }), false);
  assert.equal(to, null);
});

test('isAuthError mengenali bentuk PostgREST tanpa status', () => {
  assert.equal(isAuthError({ message: 'JWT expired', code: 'PGRST301' }), true);
  assert.equal(isAuthError({ message: 'Invalid JWT', code: 'PGRST301' }), true);
  assert.equal(isAuthError({ message: 'duplicate key', code: '23505' }), false);
  let to = null;
  assert.equal(handleAuthError({ message: 'JWT expired', code: 'PGRST301' }, (u) => { to = u; }), true);
  assert.equal(to, 'login.html');
});

test('requireSession getSession reject tetap redirect login', async () => {
  let to = null;
  const result = await requireSession({
    getSession: async () => { throw new Error('network'); },
    redirect: (u) => { to = u; },
  });
  assert.equal(result, null);
  assert.equal(to, 'login.html');
});
