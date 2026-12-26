import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { CoverflowCarousel } from '@/components/ui/CoverflowCarousel';

it('puts the perspective in each card, because Safari does not draw the CSS property', () => {
  const slides = [1, 2].map((n) => ({ src: `/${n}.jpg`, alt: '' }));
  const html = renderToStaticMarkup(createElement(CoverflowCarousel, { slides }));
  // After the centring step, so that every card is seen from the middle of the stage.
  expect(html.match(/translateX\(-50%\) perspective\(calc\(var\(--cf-card\) \* 3\)\) translateX/g)).toHaveLength(2);
  expect(html).not.toContain('perspective:');
});
