/** Keputusan flow auth yang bisa dites tanpa DOM/Supabase. */

/** Baca hash tautan email: recovery, error token, atau kosong. */
export function parseAuthHash(hash) {
  const params = new URLSearchParams(String(hash ?? '').replace(/^#/, ''));
  const error = params.get('error');
  const errorCode = params.get('error_code');
  if (error || errorCode) {
    const expired = /expired|otp_expired/i.test(`${errorCode ?? ''} ${params.get('error_description') ?? ''}`);
    return {
      kind: 'error',
      expired,
      message: expired
        ? 'Tautan reset sudah kedaluwarsa atau sudah dipakai. Minta tautan baru dari Lupa kata sandi.'
        : 'Tautan dari email tidak valid. Minta tautan reset baru dari Lupa kata sandi.',
    };
  }
  if (params.get('type') === 'recovery') return { kind: 'recovery' };
  if (params.get('type') === 'signup' || params.get('type') === 'email') {
    return { kind: 'confirmed', message: 'Email terkonfirmasi. Masuk dengan email dan kata sandimu.' };
  }
  return { kind: 'none' };
}

/**
 * Hasil minta reset: sukses hanya bila server benar-benar menerima.
 * Error server/SMTP tidak boleh ditampilkan sebagai tautan terkirim.
 */
export function resetRequestOutcome(result) {
  if (!result?.error) {
    return {
      ok: true,
      message: 'Kalau email itu terdaftar, tautan reset sudah dikirim. Cek kotak masuk dan folder spam, lalu klik tautannya.',
    };
  }
  if (result.code === 'over_request_rate_limit' || result.code === 'over_email_send_rate_limit') {
    return { ok: false, message: 'Terlalu banyak percobaan. Tunggu sebentar, lalu coba lagi.' };
  }
  if (result.code === 'validation_failed' || result.code === 'email_address_invalid') {
    return { ok: false, message: 'Format email tidak valid. Periksa lagi alamat emailmu.' };
  }
  if (result.code === 'captcha_failed') {
    return { ok: false, message: 'Verifikasi keamanan gagal. Muat ulang halaman, lalu coba lagi.' };
  }
  return {
    ok: false,
    message: 'Gagal mengirim tautan reset, server email sedang bermasalah. Coba lagi sebentar.',
  };
}

/** Tab Masuk/Daftar tidak boleh keluar diam-diam dari mode reset. */
export function canLeaveResetMode(currentMode, targetMode, { explicit = false } = {}) {
  if (currentMode !== 'reset') return true;
  return explicit && targetMode === 'masuk';
}
