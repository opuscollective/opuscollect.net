/**
 * Which first set of Quick Actions fits what a member does, from their Primary Specialty. Kept apart from
 * quick-actions.ts so that browsers never load the list of specialties for it.
 */
import { SPECIALTY_BY_ID } from '../data/taxonomy.ts';
import type { Start } from './quick-actions.ts';

const VOICE = new Set(['vocalist', 'songwriter']);

export function startFor(specialty: string | null | undefined): Start {
  const s = specialty ? SPECIALTY_BY_ID.get(specialty) : undefined;
  if (!s) return 'none';
  const family = s.parent ?? s.id, home = s.disciplines[0];
  if (family === 'producer') return 'producer';
  if (VOICE.has(family)) return 'voice';
  if (home === 'music') return 'music';
  if (home === 'audio') return 'audio';
  if (home === 'business' || home === 'direction' || home === 'events' || home === 'spaces') return 'business';
  return 'visual';
}
