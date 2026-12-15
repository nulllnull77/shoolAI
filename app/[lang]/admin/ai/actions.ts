'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { aiSettingsSchema } from '@/lib/ai';
import { aiSettingsId } from '@/lib/ai-settings';
import { origin, viewer } from '@/lib/auth';
import { db } from '@/lib/db';

export async function saveAiSettings(form: FormData) {
  if (!origin || (await headers()).get('origin') !== origin) throw new Error('Invalid request origin');
  const user = await viewer();
  if (!user?.verified || user.role !== 'admin') throw new Error('Access denied');
  const lang = form.get('lang') === 'en' ? 'en' : 'ru';
  const path = `/${lang}/admin/ai`;
  const parsed = aiSettingsSchema.safeParse({
    chatEnabled: form.get('chatEnabled') === 'on', chatModel: form.get('chatModel'), chatInstructions: form.get('chatInstructions'),
    gradingEnabled: form.get('gradingEnabled') === 'on', gradingModel: form.get('gradingModel'), gradingInstructions: form.get('gradingInstructions'),
  });
  if (!parsed.success) redirect(`${path}?status=invalid`);
  await db.$transaction([
    db.aiSettings.upsert({ where: { id: aiSettingsId }, create: { id: aiSettingsId, ...parsed.data }, update: parsed.data }),
    db.auditEvent.create({ data: { actorId: user.id, action: 'update-ai-settings', details: { chatEnabled: parsed.data.chatEnabled, gradingEnabled: parsed.data.gradingEnabled } } }),
  ]);
  redirect(`${path}?status=saved`);
}
