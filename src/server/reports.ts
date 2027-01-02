/**
 * Reporting (Bogo 2026-12-12: "trust needs to be fundamental"): a member can report a person, a studio, a work,
 * a Demo, a session or a post. One table (migration 0030), one queue on /account/moderation. Global Chat, direct
 * messages and listening parties keep their own message-level reports.
 * A report never hides anything by itself; a moderator decides. Copyright reports are always answered by a person.
 */
import { noticeMail, sendMail } from './email';
import { limit } from './ratelimit';
import { hasTable } from './schema';
import type { SessionUser } from './session';
import { track } from './track';
import { HttpError, audit, now, randomId, str } from './util';

export const REPORT_REASONS = {
  spam: 'Spam or a scam',
  harassment: 'Harassment or hate',
  impersonation: 'Pretending to be someone else',
  false_claims: 'Claims work that isn’t theirs',
  copyright: 'Uses my music or images without permission',
  inappropriate: 'Shouldn’t be on Opus',
  other: 'Something else',
} as const;
export type ReportReason = keyof typeof REPORT_REASONS;
export const REPORT_KINDS = ['profile', 'work', 'demo', 'session', 'post', 'comment'] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

interface Target { id: string; label: string; href: string; ownerId: string | null }

/** Finds what is being reported. Profiles and studios are named by handle; the rest by id. */
async function target(db: D1Database, kind: ReportKind, raw: string): Promise<Target | null> {
  const one = <T,>(q: string, ...b: unknown[]) => db.prepare(q).bind(...b).first<T>().catch(() => null);
  if (kind === 'profile') {
    const p = await one<{ id: string; handle: string; display_name: string; kind: string; owner_user_id: string }>('SELECT id, handle, display_name, kind, owner_user_id FROM profiles WHERE handle = ?1 OR id = ?1', raw.replace(/^@/, '').toLowerCase());
    return p ? { id: p.id, label: p.display_name, href: p.kind === 'studio' ? `/studios/${p.handle}` : `/${p.handle}`, ownerId: p.owner_user_id } : null;
  }
  if (kind === 'work') {
    const r = await one<{ id: string; title: string; owner_user_id: string }>('SELECT id, title, owner_user_id FROM releases WHERE id = ?', raw);
    return r ? { id: r.id, label: r.title, href: `/r/${r.id}`, ownerId: r.owner_user_id } : null;
  }
  if (kind === 'demo') {
    if (!(await hasTable(db, 'demos'))) return null;
    const r = await one<{ id: string; title: string; owner_user_id: string }>('SELECT id, title, owner_user_id FROM demos WHERE id = ?', raw);
    return r ? { id: r.id, label: r.title, href: `/sounds/${r.id}`, ownerId: r.owner_user_id } : null;
  }
  if (kind === 'session') {
    const r = await one<{ id: string; title: string; host_user_id: string }>('SELECT id, title, host_user_id FROM open_sessions WHERE id = ?', raw);
    return r ? { id: r.id, label: r.title, href: `/sessions/${r.id}`, ownerId: r.host_user_id } : null;
  }
  // What was said leads the label, so a moderator can judge from the queue (the post's own page follows the viewer's
  // blocks, and a hidden one is a 404).
  const quote = (words: string | null, what: string) => { const w = (words ?? '').replace(/\s+/g, ' ').trim(); return w ? what + ': “' + w.slice(0, 140) + (w.length > 140 ? '…' : '') + '”' : what; };
  if (kind === 'comment') {
    if (!(await hasTable(db, 'post_comments'))) return null;
    const c = await one<{ id: string; user_id: string; post_id: string; body: string }>("SELECT id, user_id, post_id, body FROM post_comments WHERE id = ? AND status = 'visible'", raw);
    return c ? { id: c.id, label: quote(c.body, 'A comment'), href: '/p/' + c.post_id, ownerId: c.user_id } : null;
  }
  const r = await one<{ id: string; user_id: string; body: string | null }>('SELECT id, user_id, body FROM posts WHERE id = ?', raw);
  return r ? { id: r.id, label: quote(r.body, 'A post'), href: '/p/' + r.id, ownerId: r.user_id } : null;
}

export async function report(env: Env, user: SessionUser, body: { kind?: unknown; id?: unknown; reason?: unknown; note?: unknown }, origin: string) {
  const db = env.DB;
  if (!(await hasTable(db, 'reports'))) throw new HttpError(503, 'Reporting isn’t available right now. Message Opus on Instagram @opuscollect_ in the meantime.');
  const kind = str(body.kind, 20) as ReportKind;
  const reason = str(body.reason, 30) as ReportReason;
  if (!REPORT_KINDS.includes(kind)) throw new HttpError(400, 'That can’t be reported here.');
  if (!(reason in REPORT_REASONS)) throw new HttpError(400, 'Choose a reason.', 'reason');
  const note = str(body.note, 1000);
  if (reason === 'copyright' && note.length < 10) throw new HttpError(400, 'Say what is yours and where it appears, so we can act on it.', 'note');
  await limit(db, `report:${user.id}`, 20, 24 * 3_600_000);
  const tg = await target(db, kind, str(body.id, 80));
  if (!tg) throw new HttpError(404, 'That is no longer here.');
  if (tg.ownerId === user.id) throw new HttpError(400, 'That one is yours. You can edit or remove it yourself.');
  const r = await db.prepare('INSERT OR IGNORE INTO reports (id, reporter_id, target_kind, target_id, reason, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(randomId(), user.id, kind, tg.id, reason, note, now()).run();
  if (r.meta.changes) {
    await audit(db, user.id, 'report.made', { kind, id: tg.id, reason });
    await track(env, user.id, 'report_made');
    await tellModerators(env, `New report: ${REPORT_REASONS[reason]}`, `"${tg.label}" (${kind}) was reported.${note ? ' ' + note.slice(0, 300) : ''}`, origin + '/account/moderation');
  }
  return { ok: true };
}

/** Emails the admins, a few times an hour at most, when email is set up. The queue page always has everything. */
export async function tellModerators(env: Env, subject: string, body: string, url: string) {
  try {
    if (!env.EMAIL && !env.RESEND_API_KEY) return;
    await limit(env.DB, 'mail:mods', 12, 3_600_000);
    const { results } = await env.DB.prepare("SELECT email FROM users WHERE role = 'admin' AND email_verified_at IS NOT NULL LIMIT 5").all<{ email: string }>();
    for (const a of results) await sendMail(env, noticeMail(a.email, subject, subject, body, 'Open the queue', url, 'Sent to Opus admins.'));
  } catch (e) { if (!(e instanceof HttpError)) console.error('tellModerators', e); }
}

export interface ReportRow { id: string; kind: ReportKind; targetId: string; label: string; href: string; reason: string; note: string; at: number; reporter: string; count: number }

export async function reportQueue(db: D1Database): Promise<ReportRow[]> {
  if (!(await hasTable(db, 'reports'))) return [];
  const { results } = await db.prepare(`SELECT r.id, r.target_kind, r.target_id, r.reason, r.note, r.created_at,
      (SELECT display_name FROM profiles p WHERE p.owner_user_id = r.reporter_id AND p.kind = 'musician') AS reporter,
      (SELECT COUNT(*) FROM reports x WHERE x.target_kind = r.target_kind AND x.target_id = r.target_id AND x.resolved_at IS NULL) AS n
    FROM reports r WHERE r.resolved_at IS NULL ORDER BY r.created_at LIMIT 100`).all<{ id: string; target_kind: ReportKind; target_id: string; reason: ReportReason; note: string; created_at: number; reporter: string | null; n: number }>();
  const out: ReportRow[] = [];
  for (const r of results) {
    const tg = await target(db, r.target_kind, r.target_id);
    out.push({ id: r.id, kind: r.target_kind, targetId: r.target_id, label: tg?.label ?? 'Removed', href: tg?.href ?? '', reason: REPORT_REASONS[r.reason] ?? r.reason, note: r.note, at: r.created_at, reporter: r.reporter ?? 'A member', count: r.n });
  }
  return out;
}

/** A moderator's answer. `hide` takes the thing out of public view (reversible in the database); `dismiss` keeps it. */
export async function resolveReport(env: Env, mod: SessionUser, id: string, action: unknown) {
  const db = env.DB;
  const r = await db.prepare('SELECT target_kind, target_id FROM reports WHERE id = ? AND resolved_at IS NULL').bind(id).first<{ target_kind: ReportKind; target_id: string }>();
  if (!r) throw new HttpError(404, 'That report is already answered.');
  if (action !== 'hide' && action !== 'dismiss') throw new HttpError(400, 'Unknown action.');
  if (action === 'hide') {
    const t = now();
    if (r.target_kind === 'profile') await db.prepare("UPDATE profiles SET status = 'hidden', updated_at = ? WHERE id = ?").bind(t, r.target_id).run();
    else if (r.target_kind === 'work') await db.prepare("UPDATE releases SET status = 'draft', updated_at = ? WHERE id = ?").bind(t, r.target_id).run();
    else if (r.target_kind === 'demo') await db.prepare("UPDATE demos SET status = 'removed' WHERE id = ?").bind(r.target_id).run();
    else if (r.target_kind === 'session') await db.prepare("UPDATE open_sessions SET status = 'canceled', updated_at = ? WHERE id = ?").bind(t, r.target_id).run();
    else if (r.target_kind === 'comment') {
      // The comment and its replies leave view (the words stay in the row for the record); the post's count is counted again.
      const c = await db.prepare('SELECT post_id FROM post_comments WHERE id = ?').bind(r.target_id).first<{ post_id: string }>();
      if (c) await db.batch([
        db.prepare("UPDATE post_comments SET status = 'removed' WHERE status = 'visible' AND (id = ?1 OR parent_id = ?1)").bind(r.target_id),
        db.prepare("UPDATE posts SET comment_count = (SELECT COUNT(*) FROM post_comments WHERE post_id = ?1 AND status = 'visible') WHERE id = ?1").bind(c.post_id),
      ]);
    }
    else await db.prepare("UPDATE posts SET status = 'removed' WHERE id = ?").bind(r.target_id).run();
  }
  // What is hidden is not kept in anyone's notifications either.
  if (action === 'hide') await db.prepare("DELETE FROM notifications WHERE kind IN ('conn_post', 'conn_release', 'conn_scheduled') AND ref_id = ?").bind(r.target_id).run().catch(() => undefined);
  // Every open report on the same thing is answered together.
  await db.prepare('UPDATE reports SET resolved_at = ?, resolved_by = ?, resolution = ? WHERE target_kind = ? AND target_id = ? AND resolved_at IS NULL').bind(now(), mod.id, action, r.target_kind, r.target_id).run();
  await audit(db, mod.id, 'report.' + action, { kind: r.target_kind, id: r.target_id });
  return { ok: true };
}
