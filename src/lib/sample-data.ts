/** Sample rows are shown only where the environment says so, and never on production (one rule for people, studios and groups). */
export const sampleAllowed = (env: { SHOW_SAMPLE_DATA?: string; SITE_ENV?: string }): boolean =>
  env.SHOW_SAMPLE_DATA === '1' && env.SITE_ENV !== 'production';

/** SQL fragment for Clan listings: sample groups (clan_details.is_sample) are excluded unless samples are allowed. */
export const clanSampleClause = (allowed: boolean): string => (allowed ? '' : 'AND d.is_sample = 0');
