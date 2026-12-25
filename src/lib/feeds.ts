/**
 * Builders for the machine-readable outputs: Markdown mirrors, llms.txt, RSS, sitemap,
 * robots.txt. Pure functions of their inputs so they are easy to test.
 */
import type { PageContent, Post, PostSummary, Project, Section, Talk } from '@/lib/db/queries';
import { KIND_LABELS, STAGE_LABELS } from '@/lib/projects';
import { changedAt, escapeXml, isoDay } from '@/lib/format';
import { CATEGORY_LABELS, GUIDES_PROMISE, postPath, sectionOf } from '@/lib/guides';
import { jobDates, type HomeContent, type Job } from '@/lib/home';
import { SITE_URL, type SiteSettings } from '@/lib/site';

const url = (path: string) => SITE_URL + path;
const only = <P extends PostSummary>(posts: P[], section: Section) => posts.filter((p) => sectionOf(p) === section);
const publishedDay = (p: PostSummary) => isoDay(p.publishedAt ?? p.createdAt);

function latestDay(dates: string[]): string | undefined {
  return dates.map(isoDay).sort().at(-1);
}

/* --------------------------------------------------------- Markdown mirrors */

type FrontMatter = {
  title: string;
  description: string;
  path: string;
  mdPath: string;
  /** Left out when unknown. */
  lastUpdated?: string;
  category?: string;
  tags?: string[];
};

function yamlString(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\s*\n\s*/g, ' ')}"`;
}

function frontMatter(fm: FrontMatter): string {
  const lines = [
    '---',
    `title: ${yamlString(fm.title)}`,
    `description: ${yamlString(fm.description)}`,
    `canonical_url: "${url(fm.path)}"`,
    `md_url: "${url(fm.mdPath)}"`,
    'language: "en"',
  ];
  if (fm.lastUpdated) lines.push(`last_updated: "${fm.lastUpdated}"`);
  if (fm.category) lines.push(`category: ${yamlString(fm.category)}`);
  if (fm.tags?.length) lines.push(`tags: [${fm.tags.map(yamlString).join(', ')}]`);
  lines.push('---', '', '');
  return lines.join('\n');
}

const SITEMAP_FOOTER = '\n\n## Sitemap\n\nSee the full [Markdown sitemap](/sitemap.md) for all pages.\n';

function postLine(p: PostSummary, withDate: boolean): string {
  const date = withDate ? ` Published ${publishedDay(p)}.` : '';
  return `- [${p.title}](${postPath(p)}.md): ${p.description}${date}`;
}

function projectLine(p: Project): string {
  const name = p.url ? `[${p.name}](${p.url})` : p.name;
  const facts = [KIND_LABELS[p.kind], STAGE_LABELS[p.stage], p.role, p.year].filter(Boolean).join(', ');
  return `- ${name}${p.tagline ? `: ${p.tagline}` : ''} (${facts})`;
}

function jobLines(job: Job): string[] {
  const name = job.url ? `[${job.company}](${job.url})` : job.company;
  const when = [jobDates(job), job.place].filter(Boolean).join(', ');
  const line = `- ${[name, job.role].filter(Boolean).join(', ')} (${when})${job.text ? `: ${job.text.replace(/\s+/g, ' ')}` : ''}`;
  return [line, ...job.points.map((point) => `  - ${point}`)];
}

function introLines({ heading, text, lead, body, facts }: HomeContent): string[] {
  if (!heading) return [];
  const numbers = facts.map((f) => `- ${f.value} ${f.label}`).join('\n');
  return [`## ${heading.replace(/\s+/g, ' ')}`, text, lead, body, numbers].filter(Boolean).flatMap((part) => [part, '']);
}

export function mdIndex(
  site: SiteSettings,
  posts: PostSummary[],
  today: string,
  projects: Project[] = [],
): string {
  const blog = only(posts, 'blogs');
  return (
    frontMatter({
      title: site.title,
      description: site.description,
      path: '/',
      mdPath: '/index.md',
      lastUpdated: latestDay(posts.map(changedAt)) ?? today,
    }) +
    [
      `# ${site.title}`,
      '',
      site.bio,
      '',
      site.description,
      '',
      '## Primary Pages',
      '',
      '- [About](/about.md): Background, links, and profile.',
      '- [Blog](/blogs.md): Published writing.',
      '- [Free Guides](/guides.md): Step-by-step guides.',
      '- [Talks](/talks.md): Talks, podcasts, and videos.',
      '',
      ...introLines(site.home),
      ...(site.home.jobs.length ? ['## Work', '', ...site.home.jobs.flatMap(jobLines), ''] : []),
      ...(projects.length ? ['## Projects', '', ...projects.map(projectLine), ''] : []),
      '## Recent Posts',
      '',
      ...(blog.length ? blog.slice(0, 8).map((p) => postLine(p, false)) : ['No posts yet.']),
    ].join('\n') +
    SITEMAP_FOOTER
  );
}

export function mdAbout(site: SiteSettings, aboutMd: string, updatedAt: string | null): string {
  return (
    frontMatter({
      title: `About ${site.author}`,
      description: site.description,
      path: '/about',
      mdPath: '/about.md',
      lastUpdated: updatedAt ? isoDay(updatedAt) : undefined,
    }) +
    [
      `# About ${site.author}`,
      '',
      aboutMd.trim(),
      '',
      '## Links',
      '',
      ...site.links.map((l) => `- [${l.label}](${l.url})`),
      '',
      '## Site Content',
      '',
      '- [Blog](/blogs.md)',
      '- [Free Guides](/guides.md)',
      '- [Talks](/talks.md)',
    ].join('\n') +
    SITEMAP_FOOTER
  );
}

export function mdBlogs(site: SiteSettings, posts: PostSummary[], today: string): string {
  const description = `Published articles by ${site.author}.`;
  return (
    frontMatter({
      title: 'Blog',
      description,
      path: '/blogs',
      mdPath: '/blogs.md',
      lastUpdated: latestDay(posts.map(changedAt)) ?? today,
    }) +
    [
      '# Blog',
      '',
      description,
      '',
      '## Posts',
      '',
      ...(posts.length ? posts.map((p) => postLine(p, true)) : ['No posts yet.']),
    ].join('\n') +
    SITEMAP_FOOTER
  );
}

export function mdGuides(guides: PostSummary[], today: string): string {
  return (
    frontMatter({
      title: 'Free Guides',
      description: GUIDES_PROMISE,
      path: '/guides',
      mdPath: '/guides.md',
      lastUpdated: latestDay(guides.map(changedAt)) ?? today,
    }) +
    [
      '# Free Guides',
      '',
      GUIDES_PROMISE,
      '',
      ...(guides.length ? guides.map((g) => postLine(g, false)) : ['No guides yet.']),
    ].join('\n') +
    SITEMAP_FOOTER
  );
}

export function mdPost(post: Post): string {
  return (
    frontMatter({
      title: post.title,
      description: post.description,
      path: postPath(post),
      mdPath: `${postPath(post)}.md`,
      lastUpdated: isoDay(changedAt(post)),
      category: post.guideCategory ? CATEGORY_LABELS[post.guideCategory] : undefined,
      tags: post.tags,
    }) + `# ${post.title}\n\n${post.contentMd.trim()}\n`
  );
}

export function mdTalks(site: SiteSettings, talks: Talk[], today: string): string {
  const description = `Talks, podcasts, and videos by ${site.author}.`;
  return (
    frontMatter({
      title: `${site.title} — Talks`,
      description,
      path: '/talks',
      mdPath: '/talks.md',
      lastUpdated: latestDay(talks.map((t) => `${t.date}T00:00:00Z`)) ?? today,
    }) +
    [
      `# ${site.title} — Talks`,
      '',
      description,
      '',
      '## Talks and Videos',
      '',
      ...(talks.length
        ? talks.map((t) => {
            const detail = [t.event, t.description].filter(Boolean).join(' — ');
            return `- [${t.title}](${t.videoUrl}): ${detail ? `${detail}. ` : ''}Published ${t.date}.`;
          })
        : ['No talks yet.']),
    ].join('\n') +
    SITEMAP_FOOTER
  );
}

export function mdSitemap(site: SiteSettings, posts: PostSummary[], today: string): string {
  const [blog, guides] = [only(posts, 'blogs'), only(posts, 'guides')];
  return (
    frontMatter({
      title: 'Sitemap',
      description: `Markdown sitemap for ${site.title}.`,
      path: '/sitemap.md',
      mdPath: '/sitemap.md',
      lastUpdated: latestDay(posts.map(changedAt)) ?? today,
    }) +
    [
      '# Sitemap',
      '',
      '## Main Pages',
      '',
      `- [${site.title}](/index.md): ${site.description}`,
      `- [About ${site.author}](/about.md): Background, links, and profile.`,
      `- [Blog](/blogs.md): Published articles by ${site.author}.`,
      `- [Free Guides](/guides.md): Free guides by ${site.author}.`,
      `- [Talks](/talks.md): Talks, podcasts, and videos by ${site.author}.`,
      '',
      '## Blog Posts',
      '',
      ...(blog.length ? blog.map((p) => postLine(p, false)) : ['No posts yet.']),
      '',
      ...(guides.length ? ['## Free Guides', '', ...guides.map((p) => postLine(p, false)), ''] : []),
      '## Site-Level Agent Files',
      '',
      '- [llms.txt](/llms.txt): Curated machine-readable index for agents.',
      '- [llms-full.txt](/llms-full.txt): Full Markdown corpus for agents with a larger context budget.',
      '- [RSS feed](/feed.xml): RSS feed for recent posts.',
    ].join('\n') + '\n'
  );
}

/* ------------------------------------------------------------------ llms */

export function llmsTxt(site: SiteSettings, posts: PostSummary[]): string {
  const [blog, guides] = [only(posts, 'blogs'), only(posts, 'guides')];
  const line = (p: PostSummary) => `- [${p.title}](${url(`${postPath(p)}.md`)}): ${p.description}`;
  return (
    [
      `# ${site.title}`,
      '',
      `> ${site.description}`,
      '',
      'Use the Markdown endpoints when retrieving content for an AI assistant. Every public page, blog post and guide is available by appending `.md` to its canonical URL.',
      '',
      '## Main Pages',
      '',
      `- [Home](${url('/index.md')}): Overview and recent posts.`,
      `- [About](${url('/about.md')}): Background, profile, and social links.`,
      `- [Blog](${url('/blogs.md')}): Index of published posts.`,
      `- [Free Guides](${url('/guides.md')}): Index of free guides.`,
      `- [Talks](${url('/talks.md')}): Talks, podcasts, and videos.`,
      `- [Sitemap](${url('/sitemap.md')}): Markdown sitemap.`,
      '',
      '## Blog Posts',
      '',
      ...(blog.length ? blog.map(line) : ['No posts yet.']),
      '',
      ...(guides.length ? ['## Free Guides', '', ...guides.map(line), ''] : []),
      '## Full Context',
      '',
      `- [llms-full.txt](${url('/llms-full.txt')}): Full Markdown content for all public pages and posts.`,
      '',
      '## Optional',
      '',
      `- [RSS feed](${url('/feed.xml')}): RSS feed for recent posts.`,
      `- [XML sitemap](${url('/sitemap.xml')}): Search-engine sitemap.`,
    ].join('\n') + '\n'
  );
}

export function llmsFull(
  site: SiteSettings,
  posts: Post[],
  talks: Talk[],
  about: PageContent,
  today: string,
  projects: Project[] = [],
): string {
  const parts = [
    mdIndex(site, posts, today, projects),
    mdAbout(site, about.contentMd, about.updatedAt),
    mdTalks(site, talks, today),
    ...posts.map(mdPost),
  ];
  return parts.map((p) => p.trim()).join('\n\n\n') + '\n';
}

/* ------------------------------------------------------------ RSS + XML */

export function rssXml(site: SiteSettings, posts: PostSummary[], now: Date): string {
  const items = posts
    .slice(0, 30)
    .map((p) => {
      const link = url(postPath(p));
      return [
        '    <item>',
        `      <title>${escapeXml(p.title)}</title>`,
        `      <link>${link}</link>`,
        `      <guid isPermaLink="true">${link}</guid>`,
        `      <description>${escapeXml(p.description)}</description>`,
        `      <pubDate>${new Date(p.publishedAt ?? p.createdAt).toUTCString()}</pubDate>`,
        ...p.tags.map((t) => `      <category>${escapeXml(t)}</category>`),
        '    </item>',
      ].join('\n');
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(site.title)}</title>
    <link>${SITE_URL}</link>
    <description>${escapeXml(site.description)}</description>
    <language>en</language>
    <lastBuildDate>${now.toUTCString()}</lastBuildDate>
    <atom:link href="${url('/feed.xml')}" rel="self" type="application/rss+xml"/>
${items}
  </channel>
</rss>
`;
}

/** `aboutDay` is null while the About page was never saved. A page without a known date gets none. */
export function sitemapXml(posts: PostSummary[], aboutDay: string | null): string {
  const entry = (path: string, lastmod: string | null | undefined, changefreq: string, priority: string) =>
    [
      '  <url>',
      `    <loc>${escapeXml(url(path))}</loc>`,
      ...(lastmod ? [`    <lastmod>${lastmod}</lastmod>`] : []),
      `    <changefreq>${changefreq}</changefreq>`,
      `    <priority>${priority}</priority>`,
      '  </url>',
    ].join('\n');
  const guides = only(posts, 'guides');
  const urls = [
    entry('/', latestDay(posts.map(changedAt)), 'weekly', '1.0'),
    entry('/blogs', latestDay(only(posts, 'blogs').map(changedAt)), 'weekly', '0.9'),
    ...(guides.length ? [entry('/guides', latestDay(guides.map(changedAt)), 'weekly', '0.9')] : []),
    entry('/about', aboutDay, 'monthly', '0.8'),
    entry('/talks', null, 'monthly', '0.8'),
    entry('/newsletter', null, 'yearly', '0.5'),
    entry('/book', null, 'monthly', '0.6'),
    ...posts.map((p) => entry(postPath(p), isoDay(changedAt(p)), 'monthly', '0.7')),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

export function robotsTxt(): string {
  return `# All crawlers are welcome. AI agents can read the Markdown mirrors (append .md to any URL).
User-agent: *
Allow: /
Disallow: /admin
Disallow: /api/admin
Disallow: /api/auth
# Content signals (contentsignals.org): fine for search and for answering questions,
# not for model training. Edit src/lib/feeds.ts to change this policy.
Content-Signal: search=yes, ai-input=yes, ai-train=no

Sitemap: ${url('/sitemap.xml')}
`;
}
