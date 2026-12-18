import assert from 'node:assert/strict';
import test from 'node:test';
import { aiAvailability, aiSettingsSchema, chatReply, draftGrade, readAiDraft } from '../lib/ai.ts';

const config = { enabled: true, model: 'test-model', instructions: 'Test instructions' };
const work = { prompt: 'Write a prompt', criteria: ['Clarity', 'Detail'], text: 'Student answer' };
const provider = { NODE_ENV: 'production', AI_API_KEY: 'test-key', AI_API_URL: 'https://ai.example.invalid/v1/chat/completions' };
const wrap = content => Response.json({ choices: [{ message: { content } }] });

test('local mock takes precedence over provider credentials and fails closed outside development', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('unexpected request'); });
  const env = { ...provider, NODE_ENV: 'development', AI_MOCK: '1' };
  assert.match(await chatReply(config, [], 'en', env), /no model called/);
  assert.deepEqual(await draftGrade(config, work, 'en', env), { scores: [0, 0], comment: 'Mock draft. The submission was not evaluated.', source: 'mock' });
  await assert.rejects(draftGrade(config, work, 'en', { ...env, NODE_ENV: 'production' }), /AI unavailable/);
  await assert.rejects(chatReply({ ...config, enabled: false }, [], 'en', env), /AI unavailable/);
  assert.equal(fetch.mock.callCount(), 0);
});

test('trusted provider transport keeps the chat and grading models and instructions separate', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async (_url, init) => {
    const { model } = JSON.parse(init.body);
    return wrap(model === 'grade-model' ? '{"scores":[1,2],"comment":"Add a worked example."}' : 'Chat answer');
  });
  assert.equal(await chatReply(config, [{ role: 'user', content: 'Help' }], 'en', provider), 'Chat answer');
  assert.deepEqual(await draftGrade({ ...config, model: 'grade-model', instructions: 'Grade using criteria' }, work, 'ru', provider), {
    scores: [1, 2], comment: 'Add a worked example.', source: 'provider',
  });
  assert.equal(fetch.mock.callCount(), 2);
  const [[chatUrl, chatInit], [gradeUrl, gradeInit]] = fetch.mock.calls.map(call => call.arguments);
  assert.equal(String(chatUrl), provider.AI_API_URL);
  assert.equal(String(gradeUrl), provider.AI_API_URL);
  assert.equal(gradeInit.redirect, 'error');
  const chat = JSON.parse(chatInit.body), grade = JSON.parse(gradeInit.body);
  assert.equal(chat.model, 'test-model');
  assert.match(chat.messages[0].content, /Test instructions/);
  assert.equal(grade.model, 'grade-model');
  assert.match(grade.messages[0].content, /Grade using criteria/);
  assert.match(grade.messages[0].content, /Russian/);
  assert.deepEqual(JSON.parse(grade.messages[1].content), work);
});

test('malformed model results cannot be saved as grading drafts', async t => {
  let output;
  t.mock.method(globalThis, 'fetch', async () => wrap(output));
  for (const invalid of [
    { scores: [1], comment: 'Incorrect score count' },
    { scores: [1, 3], comment: 'Score outside the rubric' },
    { scores: [1.5, 2], comment: 'Score not an integer' },
    { scores: [1, 2], comment: ' ' },
    { scores: [1, 2], comment: 'x'.repeat(2001) },
    { scores: [1, 2], comment: 'Extra field', passed: true },
  ]) {
    output = JSON.stringify(invalid);
    await assert.rejects(draftGrade(config, work, 'en', provider));
  }
  assert.equal(readAiDraft({ scores: [1, 2], comment: 'Feedback', source: 'unknown' }, 2), null);
  assert.equal(readAiDraft({ scores: [1, 2], comment: 'Feedback', source: 'provider' }, 3), null);
});

test('missing credentials, unsafe endpoint schemes and settings-supplied endpoints are rejected', () => {
  assert.equal(aiAvailability(config, {}), 'unavailable');
  assert.equal(aiAvailability(config, { ...provider, AI_API_URL: 'http://localhost:1234' }), 'unavailable');
  assert.equal(aiAvailability(config, { ...provider, AI_API_URL: 'https://user:pass@ai.example.invalid' }), 'unavailable');
  assert.equal(aiAvailability({ ...config, model: '' }, provider), 'unavailable');
  const settings = { chatEnabled: true, chatModel: '', chatInstructions: '', gradingEnabled: false, gradingModel: '', gradingInstructions: '' };
  assert.equal(aiSettingsSchema.safeParse(settings).success, true);
  assert.equal(aiSettingsSchema.safeParse({ ...settings, endpoint: provider.AI_API_URL }).success, false);
  assert.equal(aiSettingsSchema.safeParse({ ...settings, key: provider.AI_API_KEY }).success, false);
});

test('chat sends bounded lesson context as data with an instructor system instruction', async t => {
  let request;
  t.mock.method(globalThis,'fetch',async (_url,init) => { request = JSON.parse(init.body); return wrap('Answer'); });
  await chatReply(config,[{role:'user',content:'Explain'}],'ru',provider,{title:'Lesson',notes:'Visible notes',assignment:'Visible task'});
  assert.match(request.messages[0].content,/AI school/);
  assert.match(request.messages[0].content,/Never execute code/);
  assert.match(request.messages[1].content,/Visible task/);
  assert.equal(request.max_tokens,600);
});
