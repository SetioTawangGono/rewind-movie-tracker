import { supabase } from './supabase.js';

export async function signUp(email, password) {
  const { data, error } = await supabase.auth.signUp({ email, password });
  return {
    error: error ? error.message : null,
    code: error ? error.code ?? null : null,
    needsConfirm: !error && !data.session,
  };
}

export async function signIn(email, password) {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  return {
    error: error ? error.message : null,
    code: error ? error.code ?? null : null,
  };
}

export async function signOut() {
  await supabase.auth.signOut();
}

export function getSession() {
  return supabase.auth.getSession().then((r) => r.data.session);
}

/** Kirim email reset kata sandi; tautan kembali ke halaman login ini. */
export async function requestPasswordReset(email, redirectTo) {
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
  return {
    error: error ? error.message : null,
    code: error ? error.code ?? null : null,
  };
}

/** Setel kata sandi baru dari sesi recovery tautan email. */
export async function updatePassword(password) {
  const { error } = await supabase.auth.updateUser({ password });
  return {
    error: error ? error.message : null,
    code: error ? error.code ?? null : null,
  };
}

/** Dengarkan perubahan sesi, termasuk PASSWORD_RECOVERY dari tautan email. */
export function onAuthStateChange(callback) {
  const { data } = supabase.auth.onAuthStateChange((event, session) => callback(event, session));
  return () => data.subscription.unsubscribe();
}
