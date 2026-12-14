/**
 * Width and height from the first bytes of a JPEG, PNG or WebP, without decoding it. Used to lay photo collages out at
 * each picture's true shape (src/lib/collage.ts). Returns null for anything it cannot read; callers fall back to 4:3.
 */
export function imageSize(b: Uint8Array): { w: number; h: number } | null {
  const u16 = (i: number) => (b[i]! << 8) | b[i + 1]!;
  const le16 = (i: number) => b[i]! | (b[i + 1]! << 8);
  const le24 = (i: number) => b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16);
  const ok = (w: number, h: number) => (w > 0 && h > 0 ? { w, h } : null);
  if (b.length < 24) return null;
  // PNG: signature, then IHDR width and height (big-endian 32-bit).
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    const be32 = (i: number) => ((b[i]! << 24) >>> 0) + (b[i + 1]! << 16) + (b[i + 2]! << 8) + b[i + 3]!;
    return ok(be32(16), be32(20));
  }
  // WebP: RIFF....WEBP then VP8 / VP8L / VP8X.
  if (b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45 && b.length >= 30) {
    const kind = String.fromCharCode(b[12]!, b[13]!, b[14]!, b[15]!);
    if (kind === 'VP8 ') return ok(le16(26) & 0x3fff, le16(28) & 0x3fff);
    if (kind === 'VP8L') { const x = b[21]! | (b[22]! << 8) | (b[23]! << 16) | (b[24]! << 24); return ok((x & 0x3fff) + 1, ((x >>> 14) & 0x3fff) + 1); }
    if (kind === 'VP8X') return ok(le24(24) + 1, le24(27) + 1);
    return null;
  }
  // JPEG: walk the segments to the first start-of-frame marker.
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1]!;
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return ok(u16(i + 7), u16(i + 5));
      i += 2 + u16(i + 2);
    }
  }
  return null;
}
