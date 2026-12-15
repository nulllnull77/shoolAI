import assert from 'node:assert/strict';
import test from 'node:test';
import { courseSchema, isPublishedContent, matchesAnswer } from '../lib/course.ts';
import { checkPassword, hashPassword } from '../lib/password.mjs';

test('only populated courses can be published', () => {
  const course = courseSchema.parse({ title: 'Test', description: '', language: 'en', mode: 'manual', modules: [] });
  assert.equal(isPublishedContent(course), false);
  course.modules.push({ id: 'module-001', title: 'Module', lessons: [{ id: 'lesson-001', title: 'Lesson', body: 'Notes', chat: false }] });
  assert.equal(isPublishedContent(course), true);
  course.modules[0].lessons[0].id = 'module-001';
  assert.equal(courseSchema.safeParse(course).success, false);
});

test('multiple choice requires an exact set of answers', () => {
  assert.equal(matchesAnswer([0,2],[2,0]), true);
  assert.equal(matchesAnswer([0,2],[0,0]), false);
  assert.equal(matchesAnswer([0,2],[0]), false);
});

test('passwords are salted and checked against their digest', async () => {
  const password = 'test-password-123';
  const encoded = await hashPassword(password);
  assert.notEqual(encoded, await hashPassword(password));
  assert.equal(await checkPassword(password, encoded), true);
  assert.equal(await checkPassword('incorrect password', encoded), false);
});
