/**
 * Sesi pratinjau kartu bagikan anti-race privasi.
 * Toggle catatan bisa berubah saat render async berjalan; hanya render
 * urutan terakhir yang boleh jadi canvas aktif, dan aksi bagikan/unduh
 * menggambar ulang bila canvas aktif bukan untuk toggle terakhir.
 */
export function createShareCardSession({ draw, share, initialCanvas = null, initialIncludeNotes = false, onPaint, onBusy }) {
  let includeNotes = Boolean(initialIncludeNotes);
  let canvas = initialCanvas;
  let canvasFor = initialCanvas ? includeNotes : null;
  let seq = 0;
  let busy = false;
  let rendering = null;

  async function render() {
    const mySeq = ++seq;
    const wanted = includeNotes;
    const job = (async () => {
      const next = await draw(wanted);
      if (mySeq === seq && wanted === includeNotes) {
        canvas = next;
        canvasFor = wanted;
        onPaint?.(canvas, wanted);
      }
      return next;
    })();
    rendering = job;
    try { return await job; } finally { if (rendering === job) rendering = null; }
  }

  async function ensureCanvas() {
    while (canvasFor !== includeNotes || rendering) {
      if (rendering) {
        await rendering.catch(() => {});
        continue;
      }
      await render();
    }
    return canvas;
  }

  return {
    setIncludeNotes(value) {
      includeNotes = Boolean(value);
      return render();
    },
    async act(forceDownload = false) {
      if (busy) return 'busy';
      busy = true;
      onBusy?.(true);
      try {
        const ready = await ensureCanvas();
        return await share(ready, includeNotes, forceDownload);
      } finally {
        busy = false;
        onBusy?.(false);
      }
    },
    get includeNotes() { return includeNotes; },
    get canvas() { return canvas; },
    get canvasFor() { return canvasFor; },
    get busy() { return busy; },
  };
}
