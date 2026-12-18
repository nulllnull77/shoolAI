'use client';

import { useEffect, useState } from 'react';
import type { Lang } from '@/lib/ui';
import { LessonNotes } from './lesson-notes.mjs';

type Thread = { id: string; messages: { role: 'user' | 'assistant'; content: string }[] };

export function Chat({ course, lesson, lang }: { course: string; lesson: string; lang: Lang }) {
  const say = (ru: string, en: string) => lang === 'ru' ? ru : en;
  const [threads, setThreads] = useState<Thread[]>([]);
  const [id, setId] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/chat?${new URLSearchParams({ course, lesson })}`, { signal: controller.signal })
      .then(response => { if (!response.ok) throw new Error(); return response.json(); })
      .then(setThreads).catch(() => { if (!controller.signal.aborted) setError(503); });
    return () => controller.abort();
  }, [course, lesson]);
  const current = threads.find(thread => thread.id === id);
  async function send(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !text.trim()) return;
    setBusy(true); setError(0);
    try {
      const response = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ course, lesson, ...(id ? { id } : {}), text, lang }) });
      if (!response.ok) { setError(response.status); return; }
      const thread: Thread = await response.json();
      setThreads(previous => [thread, ...previous.filter(item => item.id !== thread.id)]);
      setId(thread.id); setText('');
    } catch { setError(503); } finally { setBusy(false); }
  }
  async function remove() {
    if (!id || busy) return;
    setBusy(true); setError(0);
    try {
      const response = await fetch(`/api/chat?${new URLSearchParams({ id })}`, { method: 'DELETE' });
      if (!response.ok) { setError(response.status); return; }
      setThreads(previous => previous.filter(item => item.id !== id)); setId('');
    } catch { setError(503); } finally { setBusy(false); }
  }
  return <section className="stack panel"><h3>{say('ИИ-практикум','AI practice')}</h3>
    <small>{say('Текст может передаваться провайдеру ИИ. Не отправляйте личные данные. Хранится до 24 последних сообщений на диалог.','Your text may be sent to the AI provider. Do not share personal data. Up to 24 recent messages are kept per chat.')}</small>
    {threads.length > 0 && <div className="row"><label>{say('Диалоги','Conversations')}<select value={id} disabled={busy} onChange={event => {setId(event.target.value); setError(0);}}><option value="">{say('Новый диалог','New conversation')}</option>{threads.map(thread => <option key={thread.id} value={thread.id}>{thread.messages[0]?.content.slice(0,55)}</option>)}</select></label>{id && <button type="button" className="quiet" disabled={busy} onClick={() => void remove()}>{say('Удалить диалог','Delete conversation')}</button>}</div>}
    <div className="stack" aria-live="polite">{current?.messages.map((item, index) => <div className="message" key={index} data-role={item.role}><strong>{item.role === 'assistant' ? 'AI' : say('Вы','You')}</strong>{item.role === 'assistant' ? <LessonNotes body={item.content}/> : <div>{item.content}</div>}</div>)}</div>
    {error > 0 && <p role="alert">{error === 429 ? say('Лимит запросов исчерпан.','Message limit reached.') : error === 409 ? say('Диалог изменён или достигнут лимит диалогов. Обновите страницу или удалите старый диалог.','The conversation changed or the limit was reached. Refresh or delete an old conversation.') : say('Чат недоступен. Введённый текст сохранён в форме.','Chat is unavailable. Your text is still in the form.')}</p>}
    <form className="stack" onSubmit={send}><label>{say('Ваш запрос (до 2000 символов)','Your prompt (up to 2000 characters)')}<textarea value={text} onChange={event => setText(event.target.value)} maxLength={2000} readOnly={busy} required/></label><small>{say('Только текст: изображения и файлы эта модель не принимает. Код не выполняется.','Text only: this model does not accept images or files. Code is not executed.')}</small><button disabled={busy || !text.trim()}>{busy ? say('Получаем ответ…','Waiting for a reply…') : say('Отправить','Send')}</button></form>
  </section>;
}
