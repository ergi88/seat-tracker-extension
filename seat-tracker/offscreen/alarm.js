/* ------------------------------------------------------------------
 * Seat Tracker - the double-sale alarm's sound (offscreen page)
 *
 * bg/notify.js alarmSound() opens this hidden page and sends it
 * { target: 'sk-alarm', type: 'ring' } every minute while a sold ticket is
 * still on another listing. It plays two tones six times over (about a
 * second), made here as a WAV: no sound file to ship.
 * ------------------------------------------------------------------ */
'use strict';

(function () {
  const RATE = 22050;

  /* 16-bit mono WAV of square-ish tones: [hz, ms] with a short gap after each */
  function wav(parts) {
    const gap = Math.round(RATE * 0.02);
    const n = parts.reduce((s, [, ms]) => s + Math.round(RATE * ms / 1000) + gap, 0);
    const buf = new ArrayBuffer(44 + n * 2);
    const v = new DataView(buf);
    const str = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE');
    str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    str(36, 'data'); v.setUint32(40, n * 2, true);
    let o = 44;
    for (const [hz, ms] of parts) {
      const len = Math.round(RATE * ms / 1000);
      for (let i = 0; i < len; i++) {
        const fade = Math.min(1, i / 200, (len - i) / 200);
        const s = Math.sin(2 * Math.PI * hz * i / RATE);
        v.setInt16(o, Math.round((s > 0 ? 1 : -1) * 0.35 * fade * 32767), true);
        o += 2;
      }
      o += gap * 2;
    }
    return new Blob([buf], { type: 'audio/wav' });
  }

  let url = null;
  function ring() {
    if (!url) url = URL.createObjectURL(wav([[990, 160], [660, 160], [990, 160], [660, 160], [990, 160], [660, 160]]));
    const a = new Audio(url);
    a.volume = 1;
    a.play().catch(() => { /* the OS has sound off: the pop-up still shows */ });
  }

  chrome.runtime.onMessage.addListener(msg => {
    if (msg && msg.target === 'sk-alarm' && msg.type === 'ring') ring();
    return false;
  });
})();
