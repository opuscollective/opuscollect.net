// @ts-check
import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';
import { generate as writeCityList } from './scripts/gen-geo.mjs';

// World's city list (every town of 1,000+ people) is written to public/data/geo before dev and build start.
const cityList = { name: 'opus-city-list', hooks: { 'astro:config:setup': () => { writeCityList(); } } };

// Marketing pages and Opus World are prerendered (static, fast, cached).
// Account, profile and API routes opt out with `export const prerender = false`
// and run on the Cloudflare Worker with D1 (database) and R2 (photos).
export default defineConfig({
  site: 'https://opuscollect.net',
  output: 'static',
  adapter: cloudflare({
    imageService: 'passthrough',
    platformProxy: { enabled: true },
    // Custom entry so the Global Chat room (a Durable Object) ships with the Worker.
    workerEntryPoint: { path: 'src/worker.ts', namedExports: ['GlobalChat'] },
  }),
  integrations: [cityList],
  build: { format: 'directory' },
  trailingSlash: 'ignore',
  security: { checkOrigin: true },
  // A page's own script is always a file, never text inside the page: members move between places without a reload
  // (src/scripts/soft-nav.ts), and a file can be told apart from the shell and run again as a fresh copy.
  vite: { build: { assetsInlineLimit: (file) => (/\.m?js$/.test(file) ? false : undefined) } },
});
