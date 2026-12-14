/**
 * Metadata stripping for uploaded photos (EXIF, XMP, GPS), as pure functions so the parsers can be tested
 * (tests/image-strip.test.ts). src/server/profiles.ts calls them on every upload and turns a thrown
 * ImageFileError into a 400. Every chunk length is read as unsigned and checked against the file, so a crafted
 * length can never move the reader backwards or past the end (which looped forever before 2026-12-14).
 */
export class ImageFileError extends Error {}

/** Removes metadata (including GPS location) from a JPEG by dropping APPn (except JFIF APP0) and COM segments. */
export function stripJpeg(buf: Uint8Array): Uint8Array {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) throw new ImageFileError('That file isn’t a valid JPEG.');
  const out: Uint8Array[] = [buf.subarray(0, 2)];
  let i = 2;
  while (i + 4 <= buf.length) {
    if (buf[i] !== 0xff) throw new ImageFileError('That image file is damaged.');
    const marker = buf[i + 1]!;
    if (marker === 0xda) { out.push(buf.subarray(i)); break; } // start of scan: rest is image data
    const len = (buf[i + 2]! << 8) | buf[i + 3]!;
    // A segment length counts its own two bytes, so anything under 2 is damage, and a segment can't run past the end.
    if (len < 2 || i + 2 + len > buf.length) throw new ImageFileError('That image file is damaged.');
    const isApp = marker >= 0xe1 && marker <= 0xef; // APP1..APP15 (EXIF, XMP, ICC...)
    if (!isApp && marker !== 0xfe) out.push(buf.subarray(i, i + 2 + len));
    i += 2 + len;
  }
  const total = out.reduce((n, a) => n + a.length, 0);
  const res = new Uint8Array(total);
  let o = 0; for (const a of out) { res.set(a, o); o += a.length; }
  return res;
}

/** Removes EXIF and XMP chunks from a WebP (RIFF) file. */
export function stripWebp(buf: Uint8Array): Uint8Array {
  const tag = (o: number) => String.fromCharCode(buf[o]!, buf[o + 1]!, buf[o + 2]!, buf[o + 3]!);
  if (buf.length < 12 || tag(0) !== 'RIFF' || tag(8) !== 'WEBP') throw new ImageFileError('That file isn’t a valid WebP image.');
  const parts: Uint8Array[] = [];
  let i = 12;
  while (i + 8 <= buf.length) {
    const id = tag(i);
    // Unsigned: a size with the top bit set must not turn negative.
    const size = (buf[i + 4]! | (buf[i + 5]! << 8) | (buf[i + 6]! << 16) | (buf[i + 7]! << 24)) >>> 0;
    if (i + 8 + size > buf.length) throw new ImageFileError('That image file is damaged.');
    // The pad byte after an odd-sized chunk may be missing at the very end of a file.
    const end = Math.min(buf.length, i + 8 + size + (size & 1));
    if (id === 'VP8X') {
      const c = buf.slice(i, end); c[8] = c[8]! & ~0x0c; // clear EXIF and XMP flags
      parts.push(c);
    } else if (id !== 'EXIF' && id !== 'XMP ') parts.push(buf.subarray(i, end));
    i = end;
  }
  const bodyLen = parts.reduce((n, a) => n + a.length, 0);
  const res = new Uint8Array(12 + bodyLen);
  res.set(buf.subarray(0, 12));
  const size = 4 + bodyLen;
  res[4] = size & 255; res[5] = (size >> 8) & 255; res[6] = (size >> 16) & 255; res[7] = (size >> 24) & 255;
  let o = 12; for (const a of parts) { res.set(a, o); o += a.length; }
  return res;
}
