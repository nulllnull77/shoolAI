import { createElement } from 'react';
import Markdown from 'react-markdown';

/** @param {{body: string}} props */
export function LessonNotes({ body }) {
  return createElement('div', null, createElement(Markdown, {
    skipHtml: true,
    disallowedElements: ['img'],
    unwrapDisallowed: true,
    children: body,
  }));
}
