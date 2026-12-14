import type { APIRoute } from 'astro';
import { actOnProject, attachDemo, inquire, mockPay, proposeOnOpportunity, retryRelease, saveOpportunity, saveService, setOpportunityStatus, setServiceStatus, startCheckout, startPayouts } from '@/server/services';
import { HttpError, fail, json, readJson } from '@/server/util';

export const prerender = false;

/**
 * POST /api/services/<action>, signed in only. Every rule (who, when, how much) is checked in src/server/services.ts.
 *   service · service-state · opportunity · opportunity-state        listings
 *   inquire · propose                                                start a project
 *   act ({ id, action, ... }) · workroom ({ id, demoId })            a project's steps
 *   payouts · checkout ({ id }) · test-pay ({ id, ref }) · release   payment (only when payments are configured)
 */
export const POST: APIRoute = async ({ locals, request, params, url }) => {
  try {
    const user = locals.user;
    if (!user) throw new HttpError(401, 'Please sign in first.');
    const env = locals.runtime.env;
    const body = await readJson<Record<string, unknown>>(request);
    switch (params.action) {
      case 'service': return json(await saveService(env, user, body));
      case 'service-state': return json(await setServiceStatus(env, user, body.id, body.to));
      case 'opportunity': return json(await saveOpportunity(env, user, body));
      case 'opportunity-state': return json(await setOpportunityStatus(env, user, body.id, body.to));
      case 'inquire': return json(await inquire(env, user, body, url.origin));
      case 'propose': return json(await proposeOnOpportunity(env, user, body, url.origin));
      case 'act': return json(await actOnProject(env, user, body.id, body, url.origin));
      case 'workroom': return json(await attachDemo(env, user, body.id, body.demoId));
      case 'payouts': return json(await startPayouts(env, user, url.origin));
      case 'checkout': return json(await startCheckout(env, user, body.id, url.origin));
      case 'test-pay': return json(await mockPay(env, user, body.id, body.ref));
      case 'release': return json(await retryRelease(env, user, body.id));
      default: throw new HttpError(404, 'Not found.');
    }
  } catch (e) { return fail(e); }
};
