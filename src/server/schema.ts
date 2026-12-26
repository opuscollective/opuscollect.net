/**
 * Columns that newer migrations add, checked once per Worker instance, so the site keeps working on a database
 * the migration hasn't reached yet (previews and production get migrations only with Bogo's approval).
 */
let inWorld: Promise<boolean> | null = null;

/** Whether profiles.in_world exists (migration 0017: the "Show me in World" setting). */
export function hasInWorld(db: D1Database): Promise<boolean> {
  inWorld ??= db.prepare('PRAGMA table_info(profiles)').all<{ name: string }>()
    .then((r) => r.results.some((c) => c.name === 'in_world'))
    .catch(() => false);
  return inWorld;
}

const tables = new Map<string, Promise<boolean>>();
/** Whether a table exists yet (a migration the database may not have reached). Remembered once true. */
export function hasTable(db: D1Database, name: string): Promise<boolean> {
  let p = tables.get(name);
  if (!p) {
    p = db.prepare("SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = ?").bind(name).first().then((r) => !!r).catch(() => false);
    tables.set(name, p);
    void p.then((ok) => { if (!ok) tables.delete(name); });
  }
  return p;
}

let noteData: Promise<boolean> | null = null;
/** Whether notifications takes any kind and carries `data` (migration 0030). Before it, only connection notices are kept. */
export function hasOpenNotifications(db: D1Database): Promise<boolean> {
  noteData ??= db.prepare('PRAGMA table_info(notifications)').all<{ name: string }>()
    .then((r) => r.results.some((c) => c.name === 'data')).catch(() => false);
  void noteData.then((ok) => { if (!ok) noteData = null; });
  return noteData;
}

let mediums: Promise<boolean> | null = null;
/** Whether a work can be something other than music (migration 0054). */
export function mediumsReady(db: D1Database): Promise<boolean> {
  mediums ??= db.prepare('PRAGMA table_info(releases)').all<{ name: string }>()
    .then((r) => r.results.some((c) => c.name === 'medium')).catch(() => false);
  void mediums.then((ok) => { if (!ok) mediums = null; });
  return mediums;
}

/** `r.medium` in a query, or an empty one before migration 0054 is on the database. */
export const mediumCol = async (db: D1Database) => ((await mediumsReady(db)) ? 'r.medium' : "'' AS medium");

let credits: Promise<boolean> | null = null;
/** Whether credits carry their source and songs their ISRC (migration 0055). Before it, credits per song still work; importing them and suggesting corrections wait. */
export function creditsReady(db: D1Database): Promise<boolean> {
  credits ??= db.prepare('PRAGMA table_info(release_credits)').all<{ name: string }>()
    .then((r) => r.results.some((c) => c.name === 'was_name')).catch(() => false);
  void credits.then((ok) => { if (!ok) credits = null; });
  return credits;
}
