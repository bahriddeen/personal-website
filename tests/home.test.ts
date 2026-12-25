import { sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { homeSchema } from '@/lib/admin/validation';
import { getDb } from '@/lib/db/client';
import { createPost, getPublicSettings, getSettings, savePage } from '@/lib/db/queries';
import { mdIndex } from '@/lib/feeds';
import { MAX_JOBS, defaultHome, monthLabel, workedFor, type HomeContent, type Job } from '@/lib/home';
import { defaultSettings, withDefaults } from '@/lib/site';
import homeRoute from '@/pages/api/admin/home';
import settingsRoute from '@/pages/api/admin/settings';
import { getStaticProps } from '@/pages/index';
import { freshDatabase } from './db';
import { callRoute } from './http';

vi.mock('next-auth/next', () => ({ getServerSession: async () => ({ admin: true }) }));

const up = await freshDatabase('home');

const job: Job = {
  company: 'Acme',
  url: 'https://acme.example',
  role: 'Engineer',
  start: '2023-08',
  end: '2024-01',
  place: 'Tashkent',
  text: 'An online shop.',
  points: ['100 shops use it'],
};
const parse = (patch: object) => homeSchema.safeParse({ ...defaultHome, ...patch });

describe('time at a job', () => {
  it('counts the first and the last month', () => {
    expect(workedFor('2025-08', '2025-08')).toBe('1 mo');
    expect(workedFor('2025-08', '2025-10')).toBe('3 mos');
    expect(workedFor('2020-08', '2021-07')).toBe('1 yr');
    expect(workedFor('2021-07', '2022-08')).toBe('1 yr 2 mos');
    expect(workedFor('2023-12', '2026-01')).toBe('2 yrs 2 mos');
  });

  it('says nothing about a job that has not started yet', () => {
    expect(workedFor('2027-02', '2026-12')).toBe('');
  });

  it('writes a month the same way in every time zone', () => {
    expect(monthLabel('2025-12')).toBe('Dec 2025');
    expect(monthLabel('2026-01')).toBe('Jan 2026');
  });
});

describe('home page form', () => {
  it('is empty for settings saved before it existed, which hides the new parts', () => {
    expect(withDefaults({ title: 'Me' }).home).toEqual(defaultHome);
    expect(parse({}).success).toBe(true);
  });

  it('sorts jobs: current first, then the newest', () => {
    const jobs = [
      { ...job, company: 'Old', start: '2020-01', end: '2021-01' },
      { ...job, company: 'Now, longer', start: '2024-02', end: '' },
      { ...job, company: 'Recent', start: '2022-01', end: '2025-05' },
      { ...job, company: 'Now, newer', start: '2025-12', end: '' },
    ];
    expect(parse({ jobs }).data?.jobs.map((j) => j.company)).toEqual(['Now, newer', 'Now, longer', 'Recent', 'Old']);
  });

  it('drops lines that were left empty', () => {
    const r = parse({
      facts: [{ value: '', label: '' }, { value: ' 7 ', label: 'apps' }],
      jobs: [{ ...job, points: ['', ' One ', '  '] }],
    });
    expect(r.data?.facts).toEqual([{ value: '7', label: 'apps' }]);
    expect(r.data?.jobs[0].points).toEqual(['One']);
  });

  it('allows twelve results, however many empty lines are between them', () => {
    const points = (n: number) => ({ jobs: [{ ...job, points: Array(n).fill(['Result', '']).flat() }] });
    expect(parse(points(12)).data?.jobs[0].points).toHaveLength(12);
    expect(parse(points(13)).success).toBe(false);
  });

  it('refuses script addresses, impossible months, an end before the start and too many jobs', () => {
    expect(parse({ jobs: [job] }).success).toBe(true);
    expect(parse({ photoUrl: 'javascript:alert(1)' }).success).toBe(false);
    for (const wrong of [{ url: 'javascript:alert(1)' }, { company: ' ' }, { start: '' }, { start: '2025-13' }, { end: '2023-07' }])
      expect(parse({ jobs: [{ ...job, ...wrong }] }).success, JSON.stringify(wrong)).toBe(false);
    expect(parse({ jobs: Array(MAX_JOBS + 1).fill(job) }).success).toBe(false);
  });
});

describe('Markdown copy of the home page', () => {
  it('has the introduction and the jobs', () => {
    const home: HomeContent = {
      ...defaultHome,
      heading: 'Hi, I am\nMe',
      lead: 'I build apps.',
      facts: [{ value: '7', label: 'apps' }],
      jobs: [{ ...job, text: 'An online\n\nshop.' }, { ...job, company: 'Solo', url: '', end: '', place: '', text: '', points: [] }],
    };
    const md = mdIndex({ ...defaultSettings, home }, [], '2026-01-01');
    expect(md).toContain('## Hi, I am Me\n\nI build apps.\n\n- 7 apps\n');
    expect(md).toContain('- [Acme](https://acme.example), Engineer (Aug 2023 – Jan 2024, Tashkent): An online shop.\n  - 100 shops use it\n');
    expect(md).toContain('- Solo, Engineer (Aug 2023 – now)\n');
  });

  it('leaves out what is empty', () => {
    expect(mdIndex(defaultSettings, [], '2026-01-01')).not.toMatch(/## (Hi|Work)/);
  });
});

describe.skipIf(!up)('home page in the database', () => {
  beforeEach(() => getDb().execute(sql`truncate posts, pages, settings restart identity cascade`));

  const page = async () => ((await getStaticProps({})) as unknown as { props: Record<string, unknown> }).props;
  const home: HomeContent = { ...defaultHome, heading: 'Hi', jobs: [job] };

  it('is not lost when the other settings are saved, and the other way round', async () => {
    const refreshed: string[] = [];
    await callRoute(settingsRoute, { method: 'PUT', body: { ...defaultSettings, title: 'My site' } });
    const res = await callRoute(homeRoute, { method: 'PUT', body: home, onRevalidate: (p) => refreshed.push(p) });
    expect(res).toMatchObject({ status: 200, body: { home } });
    expect(refreshed).toEqual(['/']);
    expect(await getSettings()).toMatchObject({ title: 'My site', home });
    await callRoute(settingsRoute, { method: 'PUT', body: { ...defaultSettings, title: 'New name' } });
    expect(await getSettings()).toMatchObject({ title: 'New name', home });
  });

  it('is sent to visitors of the home page only', async () => {
    await callRoute(homeRoute, { method: 'PUT', body: home });
    expect(JSON.stringify(await getPublicSettings())).not.toContain('Acme');
    expect(await page()).toMatchObject({ home });
  });

  it('lists the newest posts with their reading time, but not their text', async () => {
    for (const n of [1, 2, 3, 4, 5, 6])
      await createPost({
        title: `Post ${n}`,
        slug: `post-${n}`,
        description: 'About it',
        contentMd: 'word '.repeat(250),
        coverUrl: null,
        tags: [],
        guideCategory: n === 6 ? 'setup' : null,
        status: 'published',
        publishedAt: new Date(`2020-01-0${n}T00:00:00Z`),
      });
    const props = await page();
    expect(props.posts).toHaveLength(4);
    expect((props.posts as unknown[])[0]).toEqual({
      path: '/blogs/post-5',
      title: 'Post 5',
      description: 'About it',
      publishedAt: '2020-01-05T00:00:00.000Z',
      minutes: 2,
    });
    expect(props.postCount).toBe(5);
    expect(JSON.stringify(props)).not.toContain('word word');
  });

  it('links to the About page once it has a text', async () => {
    expect((await page()).hasAbout).toBe(false);
    await savePage('about', 'I grew up in Tashkent.');
    expect((await page()).hasAbout).toBe(true);
  });
});
