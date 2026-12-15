import assert from 'node:assert/strict';
import test from 'node:test';
import { courseStats } from '../lib/course-stats.ts';

const lessons = [{id:'one',quiz:{version:'current'},practice:{version:'written'}},{id:'two'}];
const quiz = (userId, passed, version='current') => ({userId,lessonId:'one',version,passed});
const work = (scores, passed) => ({userId:'a',lessonId:'one',version:'written',passed,scores,rubric:{criteria:['clarity','accuracy']}});

test('course summary deduplicates learners and uses the best score per current assignment', () => {
  const progress = ['one','one','two','removed'].map(lessonId=>({userId:'a',lessonId}));
  assert.deepEqual(courseStats({learners:['a','a','b'],lessons,progress,quizzes:[quiz('a',false),quiz('a',true),quiz('b',true,'old'),quiz('expired',false)],practice:[work([0,1],false),work([2,1],false),work(null,false)]}),{active:2,completed:1,average:0.875});
});

test('no grades differs from a confirmed zero and empty curricula are not complete', () => {
  const input = {learners:['a'],lessons,progress:[],quizzes:[],practice:[]};
  assert.deepEqual(courseStats({...input,lessons:[]}),{active:1,completed:0,average:null});
  assert.equal(courseStats({...input,quizzes:[quiz('a',false)]}).average,0);
});
