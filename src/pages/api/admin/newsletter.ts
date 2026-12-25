import { z } from 'zod';
import { pagesToRefresh } from '@/lib/admin/posts';
import { parseBody, revalidate, withAdmin } from '@/lib/admin/server';
import { getPostById, getSettings } from '@/lib/db/queries';
import { sendPostToSubscribers, sendQueuedConfirmations } from '@/lib/newsletter';

const sendSchema = z.union([
  z.object({ postId: z.number().int().positive() }),
  z.object({ action: z.literal('send-confirmations') }),
]);

export default withAdmin({
  POST: async (req, res) => {
    const data = parseBody(sendSchema, req, res);
    if (!data) return;
    const site = await getSettings();
    if ('action' in data) {
      return res.status(200).json(await sendQueuedConfirmations(site.title));
    }
    // Readers follow the link within seconds, and the page of a post that was scheduled may
    // still be cached from before it was public.
    const post = await getPostById(data.postId);
    if (post) await revalidate(res, pagesToRefresh(post));
    const result = await sendPostToSubscribers(data.postId, site.title);
    if (!result.ok) return res.status(result.status).json({ error: result.error });
    return res.status(200).json(result);
  },
});
