/**
 * Quick Actions, the member's side: what is true about them (Facts), and the order they pinned. The order is one small
 * private KV document (`qa:v1:<userId>`: { pins, at }), removed with the account. The rules are src/lib/quick-actions.ts.
 */
import { FEED_ENABLED } from '../lib/features';
import { AUDIENCE } from '../lib/demos';
import { cleanPins, canStart, resolve, MAX_PINS, type ActionKey, type Facts, type QuickState } from '../lib/quick-actions';
import { startFor } from '../lib/quick-start';
import { isSongKind, kindLabel } from '../lib/sounds';
import { demosReady, listMyDemos, soundsReady } from './demos';
import { linkOn } from './discord-link';
import { attachables, socialReady } from './feed';
import { invitesReady } from './open-sessions';
import { servicesReady } from './services';
import type { SessionUser } from './session';

const KEY = (userId: string) => 'qa:v1:' + userId;
interface Saved { pins: ActionKey[]; at: number }

/** The state a page draws from, with whose it is and when it was last changed, so a device can tell an older answer from a newer one. */
export interface QuickAnswer extends QuickState { uid: string; handle: string | null; at: number }

async function saved(env: Env, userId: string): Promise<Saved | null> {
  try {
    const v = await env.WAITLIST.get<{ pins?: unknown; at?: unknown }>(KEY(userId), 'json'), pins = cleanPins(v?.pins);
    return pins ? { pins, at: Number(v!.at) || 0 } : null;
  } catch { return null; }
}

interface Me { handle: string | null; status: string; specialty: string | null }
async function facts(env: Env, user: SessionUser): Promise<{ f: Facts; me: Me | null }> {
  const db = env.DB, no = () => false;
  const [me, feed, sounds, services, sessions, studio] = await Promise.all([
    db.prepare("SELECT handle, status, primary_specialty AS specialty FROM profiles WHERE owner_user_id = ? AND kind = 'musician'").bind(user.id).first<Me>().catch(() => null),
    FEED_ENABLED ? socialReady(db).catch(no) : false,
    demosReady(db).catch(no), servicesReady(env).catch(no), invitesReady(db).catch(no),
    // The same studios /studios lists: published, placed, with something to book. Labelled samples count on a preview only.
    env.SHOW_SAMPLE_DATA === '1' && env.SITE_ENV !== 'production' ? true
      : db.prepare("SELECT 1 FROM profiles p WHERE p.kind = 'studio' AND p.status = 'published' AND p.place_id IS NOT NULL AND EXISTS (SELECT 1 FROM services s WHERE s.profile_id = p.id AND s.active = 1) LIMIT 1").first().then((r) => !!r).catch(no),
  ]);
  const confirmed = !!user.emailVerified, published = me?.status === 'published';
  const shareable = feed && confirmed && published ? await attachables(env, user).then((a) => a.length).catch(() => 0) : 0;
  return { me, f: { confirmed, published, profile: !!me, feed, sounds, services, sessions, remote: linkOn(env), shareable, studios: studio ? 1 : 0 } };
}

const answer = (user: SessionUser, s: Saved | null, me: Me | null, f: Facts): QuickAnswer => ({ ...resolve(s?.pins ?? null, startFor(me?.specialty), f), uid: user.id, handle: me?.handle ?? null, at: s?.at ?? 0 });

export async function quickState(env: Env, user: SessionUser): Promise<QuickAnswer> {
  const [s, { f, me }] = await Promise.all([saved(env, user.id), facts(env, user)]);
  return answer(user, s, me, f);
}

/** Saves their order, or forgets it (null: back to where people like them start). Answers with the state that results. */
export async function savePins(env: Env, user: SessionUser, pins: ActionKey[] | null): Promise<QuickAnswer> {
  const [old, { f, me }] = await Promise.all([saved(env, user.id), facts(env, user)]);
  if (!pins) { await env.WAITLIST.delete(KEY(user.id)); return { ...answer(user, null, me, f), at: Date.now() }; }
  // A pin that isn't possible today is not on their screen, so it can't have been removed by them: it keeps a place if there is one.
  const waiting = (old?.pins ?? []).filter((k) => !canStart(k, f));
  const next: Saved = { pins: [...new Set([...pins.filter((k) => canStart(k, f)), ...waiting])].slice(0, MAX_PINS), at: Date.now() };
  await env.WAITLIST.put(KEY(user.id), JSON.stringify(next));
  return answer(user, next, me, f);
}

export interface FeedbackChoice { id: string; title: string; kind: string; art: string | null; audience: string; asking: boolean; href: string }
/** The member's own Sounds that feedback can be asked for: unfinished songs with something to hear. */
export async function feedbackChoices(env: Env, user: SessionUser): Promise<FeedbackChoice[]> {
  const [{ mine }, typed] = await Promise.all([listMyDemos(env.DB, user), soundsReady(env.DB)]);
  return mine.filter((d) => !d.finished && (d.current || d.link) && isSongKind(d.kind)).slice(0, 20).map((d) => ({
    id: d.id, title: d.title, kind: typed ? kindLabel(d.kind) : 'Demo', art: d.art, audience: AUDIENCE[d.audience].label,
    asking: d.needs.includes('feedback') && d.audience !== 'private', href: d.href + (d.href.includes('?') ? '&' : '?') + 'ask=feedback',
  }));
}
