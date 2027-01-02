/**
 * A wave of personal invitations (src/server/access.ts createWave): what was asked for, checked, and how invitations
 * made together are grouped again on /account/access/manage. Pure, tests/invite-wave.test.ts.
 */
export const WAVE_MAX = 100;
const SEP = ' · ';
const line = (v: unknown, max: number) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

export function planWave(body: { wave?: unknown; people?: unknown; names?: unknown; days?: unknown }): { wave: string; notes: string[]; days: number } | { error: string; field: string } {
  // "Discord: …" is how the bot finds its own invitations (access.ts), so a wave can't be called that.
  const wave = line(body.wave, 30).replaceAll('·', '-').replace(/^(discord\s*:\s*)+/i, '');
  if (!wave) return { error: 'Name this wave, for example January 3.', field: 'wave' };
  const names = String(body.names ?? '').split(/\r?\n/).map((n) => line(n, 44)).filter(Boolean);
  const n = names.length || Math.round(Number(body.people));
  if (!Number.isFinite(n) || n < 2) return { error: 'A wave is two people or more.', field: 'people' };
  if (n > WAVE_MAX) return { error: `A wave is at most ${WAVE_MAX} people.`, field: names.length ? 'names' : 'people' };
  const d = Math.round(Number(body.days) || 14), pad = String(n).length;
  return { wave, days: Math.min(90, Math.max(1, d)), notes: Array.from({ length: n }, (_, i) => wave + SEP + (names[i] ?? String(i + 1).padStart(pad, '0'))) };
}

export interface Grouped<T> { at: number; wave: string; items: (T & { who: string })[] }
/** Invitations made in the same moment with the same first words are one wave; everything else stays on its own. */
export function groupWaves<T extends { note: string; createdAt: number; maxUses: number }>(all: T[]): { waves: Grouped<T>[]; single: T[] } {
  const by = new Map<string, T[]>();
  for (const i of all) { const k = i.maxUses === 1 && i.note.includes(SEP) ? i.createdAt + i.note.split(SEP)[0]! : ''; if (k) by.set(k, [...(by.get(k) ?? []), i]); }
  const waves = [...by.values()].filter((g) => g.length > 1).map((g) => ({ at: g[0]!.createdAt, wave: g[0]!.note.split(SEP)[0]!, items: g.map((i) => ({ ...i, who: i.note.split(SEP).slice(1).join(SEP) })) }));
  const held = new Set(waves.flatMap((w) => w.items.map((i) => i.note + i.createdAt)));
  return { waves: waves.sort((a, b) => b.at - a.at), single: all.filter((i) => !held.has(i.note + i.createdAt)) };
}
