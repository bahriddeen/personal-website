import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  blobFilePath,
  contentTypeFor,
  ident,
  postMarkdown,
  rewriteUrls,
  sortTablesByDependency,
} from '../scripts/backup-lib.mjs';

describe('backup helpers', () => {
  it('orders tables parents first and ignores outside or self references', () => {
    const order = sortTablesByDependency(
      ['newsletter_issues', 'posts', 'talks', 'subscribers'],
      [
        { table: 'newsletter_issues', references: 'posts' },
        { table: 'posts', references: 'posts' },
        { table: 'talks', references: 'somewhere_else' },
      ],
    );
    expect(order.indexOf('posts')).toBeLessThan(order.indexOf('newsletter_issues'));
    expect(order).toHaveLength(4);
  });

  it('refuses a foreign key cycle', () => {
    expect(() =>
      sortTablesByDependency(['a', 'b'], [
        { table: 'a', references: 'b' },
        { table: 'b', references: 'a' },
      ]),
    ).toThrow(/cycle/);
  });

  it('rewrites image URLs in text, arrays and JSON values', () => {
    const map = new Map([['https://old.example/uploads/a.png', 'https://new.example/uploads/a.png']]);
    const [row] = rewriteUrls(
      [
        {
          id: 1,
          content_md: '![x](https://old.example/uploads/a.png) and again https://old.example/uploads/a.png',
          tags: ['https://old.example/uploads/a.png'],
          data: { photo: 'https://old.example/uploads/a.png', n: 2 },
          cover_url: null,
        },
      ],
      map,
    );
    expect(row.content_md).toBe('![x](https://new.example/uploads/a.png) and again https://new.example/uploads/a.png');
    expect(row.tags).toEqual(['https://new.example/uploads/a.png']);
    expect(row.data).toEqual({ photo: 'https://new.example/uploads/a.png', n: 2 });
    expect(row.cover_url).toBeNull();
    expect(row.id).toBe(1);
  });

  it('keeps blob files inside the backup folder', () => {
    const root = path.resolve('/tmp/bk');
    expect(blobFilePath(root, 'uploads/a.png')).toBe(path.join(root, 'uploads/a.png'));
    expect(() => blobFilePath(root, '../evil.png')).toThrow();
    expect(() => blobFilePath(root, '/etc/passwd')).toThrow();
    expect(() => blobFilePath(root, '')).toThrow();
  });

  it('writes posts as Markdown with front matter', () => {
    const md = postMarkdown({
      title: 'Say "hi"',
      slug: 'hi',
      description: '',
      status: 'published',
      published_at: '2026-12-25 05:00:00+00',
      updated_at: '2026-12-25 05:00:00+00',
      tags: ['a', 'b'],
      cover_url: null,
      content_md: 'Body\n',
    });
    expect(md).toContain('title: "Say \\"hi\\""');
    expect(md).toContain('tags: ["a","b"]');
    expect(md.endsWith('---\n\nBody\n')).toBe(true);
  });

  it('quotes identifiers and maps image types', () => {
    expect(ident('we"ird')).toBe('"we""ird"');
    expect(contentTypeFor('uploads/x.JPG')).toBe('image/jpeg');
    expect(contentTypeFor('uploads/x.bin')).toBe('application/octet-stream');
  });
});
