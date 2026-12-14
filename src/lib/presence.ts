/** Words for Opus Presence, pure so the tests can read them (src/server/presence.ts has the rules). */
/** "Remote Session · 3 creatives", "In person · Studio 7 · 2 creatives". */
export function presenceLine(p: { remote: boolean; studio: string; city: string; people: number }): string {
  const who = `${p.people} ${p.people === 1 ? 'creative' : 'creatives'}`;
  return p.remote ? `Remote Session · ${who}` : [`In person`, p.studio || p.city, who].filter(Boolean).join(' · ');
}
