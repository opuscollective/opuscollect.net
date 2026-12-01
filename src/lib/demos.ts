/** Demos: shared limits and names, used by the forms and the server. See src/server/demos.ts. */
export const DEMOS = {
  titleMax: 80,
  needsMax: 60,
  noteMax: 1000,
  /** Demos one member can post in a week. */
  perWeek: 5,
  /** An uploaded demo: a bounce or a voice memo, not a master. Keeps storage near nothing. */
  maxBytes: 25 * 1024 * 1024,
  maxMinutes: 12,
} as const;

/** Uploading audio files. Off = demos are links only (the pages and the server both read this). */
export const DEMO_UPLOADS = true;

export type DemoStage = 'demo' | 'progress' | 'finished';
/** Where a demo is on its way to a finished product. Working copy. */
export const STAGES: Record<DemoStage, string> = { demo: 'Demo', progress: 'In progress', finished: 'Finished' };
export const isStage = (v: unknown): v is DemoStage => v === 'demo' || v === 'progress' || v === 'finished';

/** "2:07" */
export const clock = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
