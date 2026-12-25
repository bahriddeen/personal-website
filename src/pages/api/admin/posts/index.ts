import { isUniqueViolation, parseBody, revalidate, withAdmin } from '@/lib/admin/server';
import { postSchema } from '@/lib/admin/validation';
import { pagesToRefresh, toPostInput } from '@/lib/admin/posts';
import { parseListQuery } from '@/lib/admin/paging';
import { createPost, isSlugTaken, listPostPage, POST_FILTERS } from '@/lib/db/queries';

export default withAdmin({
  /** `GET ?q=&status=draft|scheduled|published|all&page=` → one page of posts. */
  GET: async (req, res) =>
    res.status(200).json(await listPostPage(parseListQuery(req.query, POST_FILTERS, 'all'))),

  POST: async (req, res) => {
    const data = parseBody(postSchema, req, res);
    if (!data) return;
    const taken = { error: `The slug "${data.slug}" is already used by another post or guide.` };
    if (await isSlugTaken(data.slug)) return res.status(409).json(taken);
    let post;
    try {
      post = await createPost(toPostInput(data));
    } catch (err) {
      // Another save took the slug between the check above and the insert.
      if (isUniqueViolation(err)) return res.status(409).json(taken);
      throw err;
    }
    await revalidate(res, pagesToRefresh(post));
    return res.status(201).json({ post });
  },
});
