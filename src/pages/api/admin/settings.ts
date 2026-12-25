import { parseBody, revalidate, withAdmin } from '@/lib/admin/server';
import { settingsSchema } from '@/lib/admin/validation';
import { getSettings, listPublicPosts, saveSettings } from '@/lib/db/queries';
import { postPath } from '@/lib/guides';

export default withAdmin({
  PUT: async (req, res) => {
    const data = parseBody(settingsSchema, req, res);
    if (!data) return;
    // Booking and Home have their own screens; keep whatever they last saved.
    const { booking, home } = await getSettings();
    const settings = { ...data, booking, home, twitterHandle: data.twitterHandle.replace(/^@/, '') };
    await saveSettings(settings);
    // Settings appear in the shell of every page, so everything is regenerated.
    const posts = await listPublicPosts('all');
    await revalidate(res, ['/', '/about', '/blogs', '/guides', '/talks', '/book', '/newsletter', ...posts.map(postPath)]);
    // The stored (tidied) values, e.g. "@name" in the chat link becomes https://t.me/name.
    return res.status(200).json({ settings });
  },
});
