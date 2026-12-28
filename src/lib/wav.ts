/** A mono 16-bit WAV from microphone samples: a format the upload page and every browser can read. Pure; tests/quick-actions.test.ts. */
export function toInt16(x: Float32Array): Int16Array {
  const o = new Int16Array(x.length);
  for (let i = 0; i < x.length; i++) { const v = Math.max(-1, Math.min(1, x[i]!)); o[i] = Math.round(v < 0 ? v * 0x8000 : v * 0x7fff); }
  return o;
}
export function wavHeader(samples: number, rate: number): ArrayBuffer {
  const b = new ArrayBuffer(44), v = new DataView(b), text = (at: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i)); };
  text(0, 'RIFF'); v.setUint32(4, 36 + samples * 2, true); text(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); text(36, 'data'); v.setUint32(40, samples * 2, true);
  return b;
}
