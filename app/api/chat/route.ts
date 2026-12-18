import { z } from 'zod';
import { learningState, liveCourse } from '@/lib/access';
import { aiAvailability, aiLimit, chatReply } from '@/lib/ai';
import { getAiSettings, inferenceSettings } from '@/lib/ai-settings';
import { origin, viewer, withinLimit } from '@/lib/auth';
import { identifier } from '@/lib/course';
import { db } from '@/lib/db';

const scope = z.object({ course: identifier, lesson: identifier });
const send = scope.extend({ id: identifier.optional(), text: z.string().trim().min(1).max(2000), lang: z.enum(['ru','en']) }).strict();
const message = z.object({ role: z.enum(['user','assistant']), content: z.string().max(8000) });
const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store' } });
const fail = (status: number) => json({ error: status }, status);

async function canChat(userId: string, course: string, lesson: string) {
  const live = await liveCourse(course);
  if (!live) return false;
  const module = live.modules.find(m => m.lessons.some(l => l.id === lesson && l.chat));
  return Boolean(module && (await learningState(userId, course, live))?.open.has(module.id));
}

export async function GET(request: Request) {
  const user = await viewer();
  const input = scope.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!user?.verified || !input.success) return fail(404);
  const { course, lesson } = input.data;
  const threads = await db.chatThread.findMany({ where: { userId: user.id, courseId: course, lessonId: lesson }, orderBy: { updatedAt: 'desc' }, take: 30, select: { id: true, messages: true } });
  return json(threads);
}

export async function DELETE(request: Request) {
  const user = await viewer();
  const id = identifier.safeParse(new URL(request.url).searchParams.get('id'));
  if (!origin || request.headers.get('origin') !== origin || !user?.verified || !id.success) return fail(404);
  await db.chatThread.deleteMany({ where: { id: id.data, userId: user.id } });
  return json({ ok: true });
}

export async function POST(request: Request) {
  const user = await viewer();
  if (!origin || request.headers.get('origin') !== origin || !user?.verified) return fail(404);
  const length = Number(request.headers.get('content-length'));
  if (!Number.isSafeInteger(length) || length < 1 || length > 26000) return fail(413);
  const reader = request.body?.getReader();
  if (!reader) return fail(400);
  let size = 0, body = '';
  const decoder = new TextDecoder();
  try {
    while (true) {
      const {done,value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 26000) { await reader.cancel(); return fail(413); }
      body += decoder.decode(value,{stream:true});
    }
    body += decoder.decode();
  } finally { reader.releaseLock(); }
  let payload: unknown;
  try { payload = JSON.parse(body); } catch { return fail(400); }
  const input = send.safeParse(payload);
  if (!input.success) return fail(400);
  const { course, lesson, id, text, lang } = input.data;
  if (!await canChat(user.id, course, lesson)) return fail(404);
  const published = await liveCourse(course);
  const lessonData = published?.modules.flatMap(module => module.lessons).find(item => item.id === lesson);
  if (!lessonData) return fail(404);
  const where = { userId: user.id, courseId: course, lessonId: lesson };
  const thread = id ? await db.chatThread.findFirst({ where: { ...where, id } }) : null;
  if (id && !thread) return fail(404);
  if (!thread && await db.chatThread.count({ where }) >= 30) return fail(409);
  const config = inferenceSettings(await getAiSettings(), 'chat');
  const availability = aiAvailability(config);
  if (availability === 'disabled' || availability === 'unavailable') return fail(503);
  if (!await withinLimit('chat-minute', user.id, 5, 60_000)
      || !await withinLimit('chat-day', user.id, aiLimit(process.env.AI_DAILY_MESSAGES, 20), 86400_000)
      || !await withinLimit('chat-global', 'all', aiLimit(process.env.AI_GLOBAL_DAILY_MESSAGES, 200), 86400_000)) return fail(429);
  const history = z.array(message).parse(thread?.messages ?? []);
  const messages: z.infer<typeof message>[] = [...history, { role: 'user', content: text }];
  let output: string;
  try {
    output = await chatReply(config, messages, lang, process.env, {title:lessonData.title, notes:lessonData.body.slice(0,4000), assignment:lessonData.practice?.prompt.slice(0,2000) ?? ''});
  } catch { return fail(503); }
  if (!await canChat(user.id, course, lesson)) return fail(404);
  const saved = [...messages, { role: 'assistant', content: output }].slice(-24);
  if (!thread) {
    const row = await db.chatThread.create({ data: { ...where, messages: saved }, select: { id: true } });
    return json({ ...row, messages: saved });
  }
  const updated = await db.chatThread.updateMany({ where: { ...where, id: thread.id, revision: thread.revision }, data: { messages: saved, revision: { increment: 1 } } });
  return updated.count ? json({ id: thread.id, messages: saved }) : fail(409);
}
