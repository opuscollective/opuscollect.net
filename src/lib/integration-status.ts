/**
 * Which outside services are set up on this build, for staff (Settings, Administration). Names of what is missing
 * only, never a value: a key's name is in the repository already, its value never leaves the Worker's settings.
 * This is how "Discord: Not available" is diagnosed without the Cloudflare dashboard. Pure: tests/settings.test.ts.
 */
export interface IntegrationState { name: string; on: boolean; missing: string[]; note?: string }
type Keys = Partial<Record<'DISCORD_CLIENT_ID' | 'DISCORD_CLIENT_SECRET' | 'DISCORD_BOT_TOKEN' | 'SPOTIFY_CLIENT_ID' | 'SPOTIFY_CLIENT_SECRET' | 'SPOTIFY_LOGIN' | 'RESEND_API_KEY' | 'TURNSTILE_SITE_KEY' | 'TURNSTILE_SECRET_KEY', string | undefined>>;

export function integrationStatus(env: Keys): IntegrationState[] {
  const need = (keys: (keyof Keys)[], ok: Partial<Record<keyof Keys, (v: string) => boolean>> = {}) =>
    keys.filter((k) => { const v = env[k] ?? ''; return !v || (ok[k] ? !ok[k]!(v) : false); });
  const discord = need(['DISCORD_CLIENT_ID', 'DISCORD_CLIENT_SECRET', 'DISCORD_BOT_TOKEN'], { DISCORD_CLIENT_ID: (v) => /^\d{17,20}$/.test(v) });
  const spotify = need(['SPOTIFY_CLIENT_ID', 'SPOTIFY_CLIENT_SECRET'], { SPOTIFY_CLIENT_ID: (v) => /^[0-9a-f]{32}$/i.test(v) });
  const turnstile = need(['TURNSTILE_SITE_KEY', 'TURNSTILE_SECRET_KEY']);
  return [
    { name: 'Discord', on: !discord.length, missing: discord, note: 'Continue with Discord, connecting, Sessions in the Opus Discord' },
    { name: 'Spotify catalogue', on: !spotify.length, missing: spotify, note: 'Song search, artist pages, release details' },
    { name: 'Sign in with Spotify', on: !spotify.length && env.SPOTIFY_LOGIN === '1', missing: spotify.length ? spotify : env.SPOTIFY_LOGIN === '1' ? [] : ['SPOTIFY_LOGIN'], note: 'Off until its return address is registered' },
    { name: 'Email', on: !!env.RESEND_API_KEY, missing: env.RESEND_API_KEY ? [] : ['RESEND_API_KEY'], note: 'Codes, password links, notifications' },
    { name: 'Bot check on sign-up', on: !turnstile.length, missing: turnstile, note: 'Optional' },
  ];
}
