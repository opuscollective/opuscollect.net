import type { APIRoute } from 'astro';
import { feedPage, newerPostsOf, postsOf, savedPosts, GRID_PAGE, getPostView } from '@/server/feed';
import { mayOpen } from '@/server/identity';
import { isFeedTab } from '@/lib/feed';
import { postHtml } from '@/lib/feed-html';
import { postTile } from '@/lib/profile-tiles';
import { HttpError, fail, json } from '@/server/util';

export const prerender = false;
const noStore = { headers: { 'cache-control': 'private, no-store' } };

/**
 * GET ?tab=for-you|following&cursor= : the next page of Home's feed.
 * GET ?of=<handle>&cursor= : the next page of one member's posts; with &view=grid as the tiles of their profile;
 * with &newer=<cursor> the ones after that place instead (a post opened from the grid is read in both directions). GET ?saved=1 : the member's saved posts.
 * GET ?post=<id> : one post (the composer shows what it just made).
 * Posts are drawn here (src/lib/feed-html.ts), so the first page and every later one are the same markup.
 */
export const GET: APIRoute = async ({ locals, url }) => {
  try {
    const user = locals.user;
    if (!user) throw new HttpError(401, 'Please sign in first.');
    const env = locals.runtime.env, q = url.searchParams, t = Date.now();
    const one = q.get('post');
    if (one) {
      const p = await getPostView(env, user, one);
      if (!p) throw new HttpError(404, 'That post isn’t available.');
      return json({ html: postHtml({ key: p.id, post: p, via: null, viaMine: false, why: '' }, t) }, noStore);
    }
    let page;
    const of = q.get('of');
    if (of) {
      const owner = await env.DB.prepare("SELECT owner_user_id FROM profiles WHERE handle = ? AND kind = 'musician' AND status = 'published'").bind(of.slice(0, 40)).first<{ owner_user_id: string }>();
      if (!owner) throw new HttpError(404, 'That profile isn’t available.');
      page = !(await mayOpen(env, owner.owner_user_id, user.id, 'posts')) ? { items: [], next: null } : q.has('newer') ? await newerPostsOf(env, user, owner.owner_user_id, q.get('newer')) : await postsOf(env, user, owner.owner_user_id, q.get('cursor'), q.get('view') === 'grid' ? GRID_PAGE : undefined);
      if (q.get('view') === 'grid') return json({ html: page.items.map((e) => postTile(e, { from: of, own: owner.owner_user_id === user.id && !e.via })).join(''), next: page.next }, noStore);
    } else if (q.get('saved')) page = await savedPosts(env, user, q.get('cursor'));
    else { const tab = q.get('tab'); page = await feedPage(env, user, isFeedTab(tab) ? tab : 'for-you', q.get('cursor'), t); }
    return json({ html: page.items.map((e) => postHtml(e, t)).join(''), count: page.items.length, next: page.next }, noStore);
  } catch (e) { return fail(e); }
};
