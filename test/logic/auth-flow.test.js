import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAuthHash, resetRequestOutcome, canLeaveResetMode } from '../../js/logic/auth-flow.js';

test('hash recovery dan error token kedaluwarsa dibaca jujur', () => {
  assert.deepEqual(parseAuthHash('#access_token=x&type=recovery'), { kind: 'recovery' });
  const expired = parseAuthHash('#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired');
  assert.equal(expired.kind, 'error');
  assert.equal(expired.expired, true);
  assert.match(expired.message, /kedaluwarsa/);
  assert.equal(parseAuthHash('#daftar').kind, 'none');
  assert.equal(parseAuthHash('').kind, 'none');
});

test('error server reset tidak ditampilkan sebagai sukses terkirim', () => {
  assert.equal(resetRequestOutcome({ error: null }).ok, true);
  const smtp = resetRequestOutcome({ error: 'SMTP down', code: 'unexpected_failure' });
  assert.equal(smtp.ok, false);
  assert.match(smtp.message, /Gagal mengirim/);
  assert.match(resetRequestOutcome({ error: 'x', code: 'over_email_send_rate_limit' }).message, /Terlalu banyak/);
});

test('tab tidak bisa keluar diam-diam dari mode reset', () => {
  assert.equal(canLeaveResetMode('reset', 'masuk'), false);
  assert.equal(canLeaveResetMode('reset', 'daftar', { explicit: true }), false);
  assert.equal(canLeaveResetMode('reset', 'masuk', { explicit: true }), true);
  assert.equal(canLeaveResetMode('masuk', 'daftar'), true);
});

test('hash konfirmasi signup dan label error reset dibedakan', () => {
  const confirmed = parseAuthHash('#access_token=x&type=signup');
  assert.equal(confirmed.kind, 'confirmed');
  assert.match(confirmed.message, /terkonfirmasi/);
  assert.match(resetRequestOutcome({ error: 'x', code: 'validation_failed' }).message, /Format email/);
  assert.match(resetRequestOutcome({ error: 'x', code: 'captcha_failed' }).message, /keamanan/);
});
