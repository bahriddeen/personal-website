import { pagesToRefresh, toPostInput } from '@/lib/admin/posts';
import { isUniqueViolation, parseBody, revalidate, routeId, withAdmin } from '@/lib/admin/server';
import { postEditSchema } from '@/lib/admin/validation';
import { postPath } from '@/lib/guides';
import { deletePost, getPostById, isSlugTaken, updatePost } from '@/lib/db/queries';

export default withAdmin({
  PUT: async (req, res) => {
    const id = routeId(req, res);
    if (id === null) return;
    const parsed = parseBody(postEditSchema, req, res);
    if (!parsed) return;
    const { basedOn, ...data } = parsed;

    const before = await getPostById(id);
    if (!before) return res.status(404).json({ error: 'This post no longer exists.' });
    const taken = { error: `The slug "${data.slug}" is already used by another post or guide.` };
    if (await isSlugTaken(data.slug, id)) return res.status(409).json(taken);

    let post;
    try {
      post = await updatePost(id, toPostInput(data), basedOn);
    } catch (err) {
      // Another save took the slug between the check above and the update.
      if (isUniqueViolation(err)) return res.status(409).json(taken);
      throw err;
    }
    if (!post) return res.status(404).json({ error: 'This post no longer exists.' });
    if (post === 'stale') {
      return res.status(409).json({
        error:
          'Not saved: this post was changed in another tab or on another device after you opened it here. Reload the page to get that version. Your text is kept in this browser and offered back.',
      });
    }
    // The old URL is regenerated too, so it turns into a redirect (or a 404 for a draft).
    await revalidate(res, pagesToRefresh(before, post));
    return res.status(200).json({ post });
  },

  DELETE: async (req, res) => {
    const id = routeId(req, res);
    if (id === null) return;
    const deleted = await deletePost(id);
    if (!deleted) return res.status(404).json({ error: 'This post no longer exists.' });
    // Earlier addresses of this post are cached as redirects; refresh them as well.
    await revalidate(res, [
      ...pagesToRefresh(deleted.post),
      ...deleted.redirectedFrom.map((slug) => postPath({ ...deleted.post, slug })),
    ]);
    return res.status(200).json({ ok: true });
  },
});
