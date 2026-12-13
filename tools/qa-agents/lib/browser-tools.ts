// A real browser the agent drives as a visitor. It can only ever be on the one target site:
// a local dev server or a Cloudflare preview. Production is refused outright.
import { createRequire } from "node:module";
import type Anthropic from "@anthropic-ai/sdk";

export type ToolOutput = string | Anthropic.Beta.BetaToolResultBlockParam["content"];
type Viewport = { width: number; height: number; mobile?: boolean };

export function checkTarget(target: string): URL {
  const u = new URL(target);
  const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
  const preview = u.protocol === "https:" && u.hostname.endsWith("-opuscollect-net.mbogoleny.workers.dev");
  if (!local && !preview) throw new Error("Target must be a local dev server or an Opus preview URL, never the live site.");
  return u;
}

export const browserToolDefs: Anthropic.Beta.BetaTool[] = [
  {
    name: "goto",
    description: "Open a path on the site, for example / or /sign-up. Returns what is on the page afterwards.",
    input_schema: { type: "object", properties: { path: { type: "string" } }, required: ["path"], additionalProperties: false },
  },
  {
    name: "look",
    description: "Read the current page again: its visible text and a numbered list of things you can tap or type into. scroll moves the page first.",
    input_schema: { type: "object", properties: { scroll: { type: "string", enum: ["none", "down", "up"] } }, additionalProperties: false },
  },
  {
    name: "tap",
    description: "Tap the numbered element from the latest page reading.",
    input_schema: { type: "object", properties: { n: { type: "integer" } }, required: ["n"], additionalProperties: false },
  },
  {
    name: "type",
    description: "Type text into the numbered field from the latest page reading (replaces what is there). Set enter to submit.",
    input_schema: {
      type: "object",
      properties: { n: { type: "integer" }, text: { type: "string" }, enter: { type: "boolean" } },
      required: ["n", "text"], additionalProperties: false,
    },
  },
  {
    name: "screenshot",
    description: "See the current screen as an image. Use it to judge layout and looks; use look for reading and acting.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
];

const READ_PAGE = `(() => {
  const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el);
    return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none' && r.bottom > 0 && r.top < innerHeight; };
  document.querySelectorAll('[data-qa-n]').forEach((el) => el.removeAttribute('data-qa-n'));
  const els = [...document.querySelectorAll('a[href],button,input,textarea,select,[role=button],[role=tab],[role=link],summary')].filter(vis).slice(0, 80);
  const items = els.map((el, i) => { el.setAttribute('data-qa-n', String(i + 1)); const r = el.getBoundingClientRect();
    const label = (el.getAttribute('aria-label') || el.innerText || el.getAttribute('placeholder') || el.getAttribute('name') || el.value || '').trim().replace(/\\s+/g, ' ').slice(0, 70);
    const kind = el.tagName === 'A' ? 'link' : (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') ? 'field' + (el.type ? ':' + el.type : '') : 'button';
    return (i + 1) + ' [' + kind + '] ' + (label || '(no label)') + ' (' + Math.round(r.width) + 'x' + Math.round(r.height) + ')' + (el.disabled ? ' disabled' : ''); });
  const text = document.body.innerText.replace(/\\n{3,}/g, '\\n\\n').slice(0, 3500);
  const overflow = document.documentElement.scrollWidth > innerWidth + 1 ? ' | PAGE SCROLLS SIDEWAYS (' + document.documentElement.scrollWidth + 'px wide)' : '';
  return 'Scrolled ' + Math.round(scrollY) + ' of ' + Math.max(0, document.documentElement.scrollHeight - innerHeight) + 'px' + overflow + '\\n--- text ---\\n' + text + '\\n--- can tap or type (visible now; size in px) ---\\n' + items.join('\\n');
})()`;

export async function makeBrowserTools(target: string, viewport: Viewport) {
  const origin = checkTarget(target).origin;
  const { chromium } = createRequire(import.meta.url)("playwright");
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    isMobile: !!viewport.mobile, hasTouch: !!viewport.mobile, deviceScaleFactor: 1,
  });
  // No page may navigate anywhere but the target site.
  await context.route("**/*", (route: any) => {
    const req = route.request();
    if (req.isNavigationRequest() && new URL(req.url()).origin !== origin) return route.abort();
    return route.continue();
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e: Error) => errors.push("script error: " + e.message.slice(0, 200)));
  page.on("response", (r: any) => { if (r.status() >= 500) errors.push(r.status() + " from " + new URL(r.url()).pathname); });

  const read = async () => {
    await page.waitForLoadState("domcontentloaded").catch(() => {});
    await page.waitForTimeout(600);
    let left = "";
    if (!page.url().startsWith(origin)) {
      left = "That led outside this site, which is blocked in testing. You are back on the page before.\n";
      await page.goBack({ waitUntil: "domcontentloaded" }).catch(() => {});
      if (!page.url().startsWith(origin)) await page.goto(origin + "/", { waitUntil: "domcontentloaded" });
    }
    const errs = errors.splice(0).slice(0, 5);
    return left + `URL: ${page.url().replace(origin, "")} | Title: ${await page.title()}\n` +
      (errs.length ? "Problems seen: " + errs.join("; ") + "\n" : "") + (await page.evaluate(READ_PAGE));
  };
  const el = (n: unknown) => page.locator(`[data-qa-n="${Number(n)}"]`).first();

  async function run(name: string, input: any): Promise<ToolOutput> {
    if (name === "goto") {
      const p = String(input.path || "/");
      if (!p.startsWith("/") || p.startsWith("//")) throw new Error("Give a path on this site, starting with /.");
      await page.goto(origin + p, { waitUntil: "domcontentloaded", timeout: 30_000 });
      return read();
    }
    if (name === "look") {
      if (input.scroll === "down") await page.mouse.wheel(0, viewport.height * 0.8);
      if (input.scroll === "up") await page.mouse.wheel(0, -viewport.height * 0.8);
      return read();
    }
    if (name === "tap") { await el(input.n).click({ timeout: 8000 }); return read(); }
    if (name === "type") {
      await el(input.n).fill(String(input.text), { timeout: 8000 });
      if (input.enter) await el(input.n).press("Enter");
      return read();
    }
    if (name === "screenshot") {
      const data = (await page.screenshot({ type: "jpeg", quality: 60 })).toString("base64");
      return [{ type: "image", source: { type: "base64", media_type: "image/jpeg", data } }];
    }
    throw new Error("Unknown tool " + name);
  }
  return { run, close: () => browser.close() };
}
