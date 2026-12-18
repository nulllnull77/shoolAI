'use server';

import { Prisma } from '@prisma/client';
import { refresh } from 'next/cache';
import { headers } from 'next/headers';
import { aiAvailability, aiLimit, draftGrade } from '@/lib/ai';
import { aiSettingsId, getAiSettings, inferenceSettings } from '@/lib/ai-settings';
import { origin, viewer, withinLimit } from '@/lib/auth';
import { identifier, practiceSchema } from '@/lib/course';
import { db } from '@/lib/db';

type Status = 'idle' | 'saved' | 'unavailable' | 'limit' | 'stale' | 'failed';

export async function generateAiGrade(_: Status, form: FormData): Promise<Status> {
  if (!origin || (await headers()).get('origin') !== origin) throw new Error('Invalid request origin');
  const actor = await viewer();
  if (!actor?.verified || (actor.role !== 'admin' && actor.role !== 'reviewer')) throw new Error('Access denied');
  const course = identifier.safeParse(form.get('course')), submission = identifier.safeParse(form.get('submission'));
  if (!course.success || !submission.success) return 'stale';
  const courseId = course.data, id = submission.data;
  const where = { id, courseId, passed: null, aiDraft: { equals: Prisma.DbNull } };
  const assigned = async (tx: Prisma.TransactionClient) => actor.role === 'admin' || Boolean(await tx.reviewAssignment.findUnique({
    where: { userId_courseId: { userId: actor.id, courseId } }, select: { userId: true },
  }));
  const item = await db.$transaction(async tx => await assigned(tx) ? tx.practiceSubmission.findFirst({ where, select: { rubric: true, text: true } }) : null);
  if (!item) return 'stale';
  const rubric = practiceSchema.safeParse(item.rubric);
  if (!rubric.success || !item.text.trim() || item.text.length > 10_000) return 'failed';

  const config = inferenceSettings(await getAiSettings(), 'grading');
  const availability = aiAvailability(config);
  if (availability === 'disabled' || availability === 'unavailable') return 'unavailable';
  if (!await withinLimit('ai-grade-minute', actor.id, 4, 60_000)
      || !await withinLimit('ai-grade-day', actor.id, aiLimit(process.env.AI_DAILY_GRADES, 20), 86400_000)
      || !await withinLimit('ai-grade-global', 'all', aiLimit(process.env.AI_GLOBAL_DAILY_GRADES, 100), 86400_000)) return 'limit';

  const lang = form.get('lang') === 'ru' ? 'ru' : 'en';
  let draft: Awaited<ReturnType<typeof draftGrade>>;
  try { draft = await draftGrade(config, { prompt: rubric.data.prompt, criteria: rubric.data.criteria, text: item.text, expected: rubric.data.expected }, lang); }
  catch { return 'failed'; }

  // The provider call is outside the transaction. Recheck access and pending state before saving.
  const current = await viewer();
  if (!current?.verified || current.id !== actor.id || current.role !== actor.role) return 'stale';
  const saved = await db.$transaction(async tx => {
    if (!await assigned(tx)) return false;
    const settings = await tx.aiSettings.findUnique({ where: { id: aiSettingsId }, select: { gradingEnabled: true, gradingModel: true, gradingInstructions: true } });
    if (!settings?.gradingEnabled || settings.gradingModel !== config.model || settings.gradingInstructions !== config.instructions) return false;
    if (!(await tx.practiceSubmission.updateMany({ where, data: { aiDraft: draft } })).count) return false;
    await tx.auditEvent.create({ data: { actorId: actor.id, action: 'generate-ai-grade-draft', details: { submissionId: id, courseId, source: draft.source } } });
    return true;
  });
  refresh();
  return saved ? 'saved' : 'stale';
}
