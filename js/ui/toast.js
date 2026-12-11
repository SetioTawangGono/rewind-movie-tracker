import { playToastSuccess, playError } from './sound.js';

let toastEl = null;
let hideTimer = null;

/**
 * Toast melayang kecil dengan tombol Urungkan opsional.
 * @param {string} message
 * @param {{undoLabel?: string, onUndo?: () => void, duration?: number}} [opts]
 */
export function showUndoToast(message, { undoLabel = 'Urungkan', onUndo, duration = 5000, actions = [] } = {}) {
  // Bunyi pendamping: gagal = tumpul rendah, selain itu dua not lembut.
  // Throttle di modul suara menahannya bila aksi utama baru berbunyi.
  if (/^Gagal/.test(message)) playError(); else playToastSuccess();
  if (!toastEl) {
    toastEl = document.createElement('div');
    toastEl.className = 'toast-float';
    toastEl.setAttribute('role', 'status');
    toastEl.setAttribute('aria-live', 'polite');
    document.body.appendChild(toastEl);
  }
  if (hideTimer) clearTimeout(hideTimer);
  toastEl.hidden = false;
  toastEl.innerHTML = '';
  const text = document.createElement('span');
  text.textContent = message;
  toastEl.appendChild(text);
  for (const action of actions) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = action.label;
    btn.addEventListener('click', () => {
      toastEl.hidden = true;
      action.onClick?.();
    });
    toastEl.appendChild(btn);
  }
  if (onUndo) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = undoLabel;
    btn.addEventListener('click', () => {
      toastEl.hidden = true;
      onUndo();
    });
    toastEl.appendChild(btn);
  }
  // Restart animasi masuk.
  toastEl.style.animation = 'none';
  void toastEl.offsetWidth;
  toastEl.style.animation = '';
  hideTimer = setTimeout(() => { toastEl.hidden = true; }, duration);
}
