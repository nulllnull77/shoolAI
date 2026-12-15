import assert from 'node:assert/strict';
import test from 'node:test';
import { isLateSubmission, parseTaskDeadline, taskReminder } from '../lib/tasks.ts';

test('task dates are validated without silently rolling into the next month', () => {
  assert.equal(parseTaskDeadline(''), null);
  assert.equal(parseTaskDeadline('2026-02-29'), undefined);
  assert.equal(parseTaskDeadline('2028-02-29').toISOString(), '2028-02-29T23:59:59.999Z');
});

test('reminders follow the current deadline and suppress completed tasks', () => {
  const now = new Date('2026-12-14T12:00:00Z');
  const dueAt = parseTaskDeadline('2026-12-14');
  assert.equal(taskReminder({ dueAt, completedAt:null },now), 'soon');
  assert.equal(taskReminder({ dueAt:parseTaskDeadline('2026-12-13'), completedAt:null },now), 'overdue');
  assert.equal(taskReminder({ dueAt:parseTaskDeadline('2026-12-16'), completedAt:null },now), null);
  assert.equal(taskReminder({ dueAt, completedAt:now },now), null);
});

test('late submission starts after the stored deadline, including the last millisecond', () => {
  assert.equal(isLateSubmission('2026-12-14', new Date('2026-12-14T23:59:59.999Z')), false);
  assert.equal(isLateSubmission('2026-12-14', new Date('2026-12-15T00:00:00Z')), true);
  assert.equal(isLateSubmission(undefined, new Date('2026-12-15T00:00:00Z')), false);
});
