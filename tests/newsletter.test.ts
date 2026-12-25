import { describe, expect, it } from 'vitest';
import { settingsSchema } from '@/lib/admin/validation';
import { emailExcerpt } from '@/lib/email-markdown';
import { FULL_POST_MAX_WORDS, confirmEmail, normalizeEmail, postEmail, preparePost } from '@/lib/newsletter';

describe('newsletter emails', () => {
  it('normalises addresses', () => {
    expect(normalizeEmail('  Me@Example.COM ')).toBe('me@example.com');
  });

  it('links the confirmation email to the confirm endpoint', () => {
    const m = confirmEmail('Site', 'a@b.co', 'tok_1');
    expect(m.to).toBe('a@b.co');
    expect(m.text).toContain('http://localhost:3000/api/newsletter/confirm?token=tok_1');
    expect(m.html).toContain('/api/newsletter/confirm?token=tok_1');
  });

  it('escapes post fields and adds one-click unsubscribe headers', async () => {
    const m = postEmail(
      'Site',
      'a@b.co',
      'tok_2',
      await preparePost({ title: '<script>x</script> & more', description: 'Desc "quoted"', slug: 'hello', guideCategory: null, contentMd: 'Hi' }),
    );
    expect(m.subject).toBe('<script>x</script> & more');
    expect(m.html).not.toContain('<script>');
    expect(m.html).toContain('&lt;script&gt;x&lt;/script&gt; &amp; more');
    expect(m.html).toContain('http://localhost:3000/blogs/hello');
    expect(m.headers).toEqual({
      'List-Unsubscribe': '<http://localhost:3000/api/newsletter/unsubscribe?token=tok_2>',
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    });
    expect(m.text).toContain('/newsletter?unsubscribe=tok_2');
  });
});

describe('post emails', () => {
  const para = (n: number, word = 'word') => Array(n).fill(word).join(' ');

  it('sends a short post whole, with a quiet link to the site', async () => {
    const m = postEmail('Site', 'a@b.co', 't', await preparePost({
      title: 'T', description: 'Preview line', slug: 's', guideCategory: null, contentMd: 'First line\n\n**Bold** end',
    }));
    expect(m.html).toContain('<strong');
    expect(m.html).toContain('Bold');
    expect(m.html).toContain('Read on localhost:3000');
    expect(m.html).not.toContain('Continue reading');
    expect(m.html).toContain('Preview line'); // inbox preheader
    expect(m.text).toContain('First line');
  });

  it('sends about half of a long post, cut between blocks, with a continue button', async () => {
    const blocks = ['## Start', para(300, 'alpha'), '```\n' + para(300, 'code') + '\n```', para(300, 'beta'), para(300, 'gamma')];
    const md = blocks.join('\n\n');
    const { markdown, truncated } = emailExcerpt(md, FULL_POST_MAX_WORDS);
    expect(truncated).toBe(true);
    // The code block is whole, and the cut lands on a block boundary.
    expect(markdown.endsWith('```')).toBe(true);
    expect(markdown).not.toContain('beta');
    const m = postEmail('Site', 'a@b.co', 't', await preparePost({ title: 'T', description: '', slug: 's', guideCategory: null, contentMd: md }));
    expect(m.html).toContain('Continue reading on localhost:3000');
    expect(m.text).toContain('Continue reading: http://localhost:3000/blogs/s');
  });

  it('keeps a long post whole when it is a single block', () => {
    expect(emailExcerpt(para(FULL_POST_MAX_WORDS + 50), FULL_POST_MAX_WORDS)).toEqual({
      markdown: para(FULL_POST_MAX_WORDS + 50),
      truncated: false,
    });
  });
});
