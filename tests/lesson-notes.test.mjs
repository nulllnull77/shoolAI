import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { LessonNotes } from '../app/[lang]/courses/[id]/lesson-notes.mjs';

const render = body => renderToStaticMarkup(createElement(LessonNotes, { body }));

test('renders lesson Markdown structures and safe links', () => {
  const html = render('# Heading\n\n**bold** and *italic*\n\n- one\n- two\n\n1. first\n2. second\n\n---\n\n[site](https://example.com) [relative](/lesson)');
  for (const expected of ['<h1>Heading</h1>', '<strong>bold</strong>', '<em>italic</em>', '<ul>', '<ol>', '<hr/>', 'href="https://example.com"', 'href="/lesson"']) {
    assert.ok(html.includes(expected), `${expected} missing from ${html}`);
  }
});

test('does not render raw HTML, images or dangerous URLs', () => {
  const html = render('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n![image](https://example.com/pixel)\n\n[bad](javascript:alert%281%29) [encoded](jav&#x61;script:alert) [data](data:text/html,evil)');
  assert.doesNotMatch(html, /<script|<img|onerror|href="(?:javascript|data):/i);
  assert.match(html, /bad/);
  assert.match(html, /encoded/);
  assert.match(html, /data/);
});
