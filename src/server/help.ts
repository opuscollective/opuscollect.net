/**
 * "Tell us" (Bogo 2026-12-12: a simple way to report problems and give feedback): a member writes one note from any
 * page; the browser can also report a script error it hit. Kept in member_feedback (migration 0030) and read by
 * admins on /account/access. Not the Feedback feature for songs (src/server/feedback.ts).
 */
import { limit } from './ratelimit';
import { tellModerators } from './reports';
import { hasTable } from './schema';
import { track } from './track';
import { HttpError, now, randomId, str } from './util';

const KINDS = ['problem', 'idea', 'other'];

export async function sendNote(env: Env, userId: string, body: { kind?: unknown; body?: unknown; page?: unknown }, origin: string) {
  if (!(await hasTable(env.DB, 'member_feedback'))) throw new HttpError(503, 'This isn’t available right now. Message Opus on Instagram @opuscollect_ in the meantime.');
  const text = str(body.body, 2000);
  if (text.length < 5) throw new HttpError(400, 'Say a little more so we can act on it.', 'body');
  await limit(env.DB, `note:${userId}`, 15, 24 * 3_600_000);
  const kind = KINDS.includes(str(body.kind, 12)) ? str(body.kind, 12) : 'other';
  await env.DB.prepare('INSERT INTO member_feedback (id, user_id, kind, body, page, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(randomId(), userId, kind, text, str(body.page, 200), now()).run();
  await track(env, userId, 'feedback_sent');
  await tellModerators(env, kind === 'problem' ? 'A member reported a problem' : 'A member sent feedback', text.slice(0, 400), origin + '/account/access/manage#feedback');
  return { ok: true };
}

/** A script error from a member's browser: the message and the page, nothing else. The same error is kept once a day. */
export async function logClientError(env: Env, userId: string | null, body: { message?: unknown; page?: unknown }, ip: string) {
  try {
    if (!(await hasTable(env.DB, 'member_feedback'))) return;
    const msg = str(body.message, 300), page = str(body.page, 200).split('?')[0] ?? '';
    if (msg.length < 3 || /^Script error\.?$/i.test(msg)) return;
    await limit(env.DB, `cerr:${userId ?? ip}`, 10, 3_600_000);
    const since = now() - 86_400_000;
    const seen = await env.DB.prepare("SELECT 1 AS ok FROM member_feedback WHERE kind = 'error' AND body = ? AND page = ? AND created_at > ?").bind(msg, page, since).first();
    if (!seen) await env.DB.prepare("INSERT INTO member_feedback (id, user_id, kind, body, page, created_at) VALUES (?, ?, 'error', ?, ?, ?)").bind(randomId(), userId, msg, page, now()).run();
  } catch { /* over the limit or the table is away: drop it */ }
}

export interface NoteRow { id: string; kind: string; body: string; page: string; at: number; who: string | null; handle: string | null }
export async function openNotes(db: D1Database): Promise<NoteRow[]> {
  if (!(await hasTable(db, 'member_feedback'))) return [];
  const { results } = await db.prepare(`SELECT f.id, f.kind, f.body, f.page, f.created_at AS at,
      (SELECT display_name FROM profiles p WHERE p.owner_user_id = f.user_id AND p.kind = 'musician') AS who,
      (SELECT handle FROM profiles p WHERE p.owner_user_id = f.user_id AND p.kind = 'musician') AS handle
    FROM member_feedback f WHERE f.resolved_at IS NULL ORDER BY (f.kind = 'error'), f.created_at DESC LIMIT 100`).all<NoteRow>();
  return results;
}
export async function closeNote(db: D1Database, id: string) {
  await db.prepare('UPDATE member_feedback SET resolved_at = ? WHERE id = ? AND resolved_at IS NULL').bind(now(), id).run();
  return { ok: true };
}
