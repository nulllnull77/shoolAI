'use client';

import { useActionState } from 'react';
import type { Lang } from '@/lib/ui';
import { generateAiGrade } from './ai-grade-action';

export function AiGradeForm({ courseId, submissionId, lang }: { courseId: string; submissionId: string; lang: Lang }) {
  const [status, action, pending] = useActionState(generateAiGrade, 'idle');
  const ru = lang === 'ru';
  const messages = {
    unavailable: ru ? 'Черновики ИИ сейчас недоступны.' : 'AI drafts are currently unavailable.',
    limit: ru ? 'Достигнут лимит запросов. Попробуйте позже.' : 'Request limit reached. Try again later.',
    stale: ru ? 'Работа или настройки изменились. Обновите страницу.' : 'The submission or settings changed. Refresh the page.',
    failed: ru ? 'Не удалось создать черновик. Вы можете оценить работу вручную.' : 'Could not create a draft. You can still grade the submission manually.',
  };
  return <form action={action} className="stack">
    <input type="hidden" name="lang" value={lang}/><input type="hidden" name="course" value={courseId}/><input type="hidden" name="submission" value={submissionId}/>
    <button type="submit" disabled={pending || status === 'saved'}>{pending ? (ru ? 'Создаётся черновик…' : 'Generating draft…') : (ru ? 'Создать черновик ИИ' : 'Generate AI draft')}</button>
    {status !== 'idle' && status !== 'saved' && <p className="status" role="status">{messages[status]}</p>}
  </form>;
}
