/**
 * The true shape of stored photos, for collages that show every picture whole. Read once from the first bytes in R2
 * (no decoding, no service) and remembered in KV under `imgdim:<key>`; a key's bytes never change (keys are random and
 * immutable), so the answer never expires. Anything unreadable is remembered as unknown and laid out at 4:3.
 */
import { imageSize } from '../lib/image-size.ts';

type Dim = { w: number; h: number } | null;

export async function imageDims(env: Env, keys: string[]): Promise<Map<string, Dim>> {
  const out = new Map<string, Dim>();
  await Promise.all(keys.map(async (key) => {
    const kv = `imgdim:${key}`;
    try {
      const known = await env.WAITLIST.get(kv);
      if (known !== null) { out.set(key, known ? (JSON.parse(known) as Dim) : null); return; }
      const obj = await env.MEDIA.get(key, { range: { offset: 0, length: 65536 } });
      const dim = obj ? imageSize(new Uint8Array(await obj.arrayBuffer())) : null;
      out.set(key, dim);
      if (obj) await env.WAITLIST.put(kv, dim ? JSON.stringify(dim) : '');
    } catch { out.set(key, null); }
  }));
  return out;
}
