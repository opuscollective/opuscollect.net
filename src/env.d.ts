/// <reference types="astro/client" />

// Cloudflare binding types, imported by name so they don't replace the browser DOM types.
type D1Database = import('@cloudflare/workers-types').D1Database;
type R2Bucket = import('@cloudflare/workers-types').R2Bucket;
type KVNamespace = import('@cloudflare/workers-types').KVNamespace;
type Fetcher = import('@cloudflare/workers-types').Fetcher;
type D1PreparedStatement = import('@cloudflare/workers-types').D1PreparedStatement;
type DurableObjectNamespace = import('@cloudflare/workers-types').DurableObjectNamespace;

interface Env {
  DB: D1Database;
  MEDIA: R2Bucket;
  WAITLIST: KVNamespace;
  ASSETS: Fetcher;
  /** The Global Chat room (src/server/chat-room.ts). */
  CHAT: DurableObjectNamespace;
  /** Cloudflare Email Service binding (optional until the domain is onboarded). */
  EMAIL?: { send(msg: { from: string; to: string; subject: string; html: string; text: string }): Promise<{ messageId: string }> };
  /** Resend API key (optional alternative to Cloudflare Email Service). Set with `wrangler secret put`. */
  RESEND_API_KEY?: string;
  EXPORT_KEY?: string;
  /** Cloudflare Turnstile (bot check on sign-up). Optional: with both set, sign-up requires a passed check. Site key is public; the secret is set with `wrangler secret put TURNSTILE_SECRET_KEY`. */
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  /** Discord servers connected by members (src/server/discord.ts). Optional: off until the app's id, its client secret and the bot token are all set (the last two as secrets, `wrangler secret put`). */
  DISCORD_CLIENT_ID?: string;
  DISCORD_CLIENT_SECRET?: string;
  /** Spotify developer app (Bogo 2026-12-07): song search asks Spotify first when both are set. */
  SPOTIFY_CLIENT_ID?: string;
  SPOTIFY_CLIENT_SECRET?: string;
  /** "1" = Continue with Spotify and connecting Spotify are on (src/server/connected.ts). Set only once `<site>/api/connect/spotify/return` is a Redirect URI in the Spotify app. */
  SPOTIFY_LOGIN?: string;
  /** "1" = credits may be looked up in MusicBrainz on production (its data is free; its service asks companies for a licence). Always on elsewhere. */
  MUSICBRAINZ?: string;
  DISCORD_BOT_TOKEN?: string;
  /** Optional: the Opus app's public key (Developer Portal, General Information). Not a secret. Without it the bot asks Discord once. */
  DISCORD_PUBLIC_KEY?: string;
  /** The official Opus Discord server's id: its busy voice channels show as live sessions (syncVoice in src/server/discord.ts). Needs the server's Widget switched on. */
  DISCORD_VOICE_GUILD_ID?: string;
  /** Optional: the category on the Opus server that session voice channels are made under. */
  DISCORD_SESSIONS_CATEGORY_ID?: string;
  /** The Lobby voice channel people wait in before the bot moves them into a session. */
  DISCORD_LOBBY_CHANNEL_ID?: string;
  /** Local testing only: a loopback address of a stand-in for Discord's API (scripts/qa-sessions/mock-discord.mjs). Ignored unless it is http://127.0.0.1:<port> or localhost. */
  DISCORD_API_MOCK?: string;
  /** "0" switches the Discord listener (src/server/gateway-room.ts) off; the call list then asks Discord every ten seconds. */
  DISCORD_GATEWAY?: string;
  /** "0" switches automatic status from Discord off (src/server/studio.ts). */
  DISCORD_PRESENCE?: string;
  /** "1" = accounts can only be created with an invitation (src/server/access.ts). */
  EARLY_ACCESS?: string;
  /** "1" shows confirmation and sign-in codes on screen when no email provider is set. Local only; never production. */
  DEV_CODES?: string;
  /** Comma-separated addresses that may join without an invitation and become admins once confirmed. Set in Cloudflare, not in the repo. */
  ADMIN_EMAILS?: string;
  /** Services on production: "1" only with Bogo's OK (src/server/services.ts). Previews and local work don't need it. */
  SERVICES_LIVE?: string;
  /** Payments for Services (src/server/pay.ts): unset = off; "mock" = the labelled test page (never production); "stripe" = Stripe test mode. */
  PAY_MODE?: string;
  /** Stripe secret key, TEST MODE only (`sk_test_...`); a live key is refused in code. Secret: `wrangler secret put`, never in the repo or chat. */
  STRIPE_SECRET_KEY?: string;
  /** The signing secret of the Stripe webhook endpoint (`whsec_...`). Secret. */
  STRIPE_WEBHOOK_SECRET?: string;
  /** Platform fee in basis points (1000 = 10%). A proposal, never shown publicly. */
  PLATFORM_MIN_FEE_CENTS?: string;
  /** Local testing only, with PAY_MODE=mock: steps the test payment service should fail ("release", "refund"). */
  MOCK_PAY_FAIL?: string;
  PLATFORM_FEE_BPS?: string;
  SITE_ENV: 'production' | 'preview' | 'development';
  SHOW_SAMPLE_DATA: string;
  EMAIL_FROM: string;
}

type Runtime = import('@astrojs/cloudflare').Runtime<Env>;

declare namespace App {
  interface Locals extends Runtime {
    user: import('./server/session').SessionUser | null;
  }
}
