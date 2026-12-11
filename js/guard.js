// Penjaga halaman. Dep di-inject agar bisa diuji tanpa Supabase.
export async function requireSession(deps) {
  const { getSession, redirect } = deps;
  let session;
  try {
    session = await getSession();
  } catch {
    redirect('login.html');
    return null;
  }
  if (!session) { redirect('login.html'); return null; }
  return session;
}

export async function redirectIfSignedIn(deps) {
  const { getSession, redirect } = deps;
  let session;
  try {
    session = await getSession();
  } catch {
    return null;
  }
  if (session) { redirect('dashboard.html'); return session; }
  return null;
}

/**
 * Sesi kedaluwarsa dari berbagai bentuk error: AuthError ber-status 401,
 * error PostgREST {message, code} tanpa status (PGRST301 = JWT kedaluwarsa),
 * dan pesan JWT expired/invalid.
 */
export function isAuthError(err) {
  if (!err || typeof err !== 'object') return false;
  if (err.status === 401 || err.statusCode === 401 || err.code === 401) return true;
  if (err.code === 'PGRST301' || err.code === 'PGRST302') return true;
  const message = String(err.message ?? '');
  return /jwt (expired|invalid)|invalid jwt|refresh token.*(expired|invalid|not found)|session.*expired/i.test(message);
}

export function handleAuthError(err, redirect) {
  if (isAuthError(err)) { redirect('login.html'); return true; }
  return false;
}
