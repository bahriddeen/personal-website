import { parseBody, revalidate, withAdmin } from '@/lib/admin/server';
import { homeSchema } from '@/lib/admin/validation';
import { getSettings, saveSettings } from '@/lib/db/queries';

export default withAdmin({
  PUT: async (req, res) => {
    const home = parseBody(homeSchema, req, res);
    if (!home) return;
    await saveSettings({ ...(await getSettings()), home });
    await revalidate(res, ['/']);
    return res.status(200).json({ home });
  },
});
