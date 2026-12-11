import { supabase } from './supabase.js';

let watching = false;

/** Sesi berakhir di tengah halaman: kembali ke login, bukan error generik. */
export function watchSession() {
  if (watching) return;
  watching = true;
  supabase.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT' && !location.pathname.endsWith('login.html')) {
      location.href = 'login.html';
    }
  });
}
