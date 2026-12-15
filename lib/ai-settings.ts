import { aiSettingsSchema } from './ai';
import { db } from './db';

export const aiSettingsId = 1;

export async function getAiSettings() {
  const row = await db.aiSettings.findUnique({ where: { id: aiSettingsId } });
  if (row) {
    const { chatEnabled, chatModel, chatInstructions, gradingEnabled, gradingModel, gradingInstructions } = row;
    return aiSettingsSchema.parse({ chatEnabled, chatModel, chatInstructions, gradingEnabled, gradingModel, gradingInstructions });
  }
  return {
    chatEnabled: true, chatModel: process.env.AI_MODEL ?? '', chatInstructions: '',
    gradingEnabled: false, gradingModel: '', gradingInstructions: '',
  };
}

export function inferenceSettings(settings: Awaited<ReturnType<typeof getAiSettings>>, use: 'chat' | 'grading') {
  return { enabled: settings[`${use}Enabled`], model: settings[`${use}Model`], instructions: settings[`${use}Instructions`] };
}
