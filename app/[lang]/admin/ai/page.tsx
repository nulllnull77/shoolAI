import { notFound, redirect } from 'next/navigation';
import { aiAvailability } from '@/lib/ai';
import { getAiSettings, inferenceSettings } from '@/lib/ai-settings';
import { viewer } from '@/lib/auth';
import { locale, t } from '@/lib/ui';
import { saveAiSettings } from './actions';

export default async function AiSettingsPage({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Promise<{ status?: string }> }) {
  const lang = await locale(params), user = await viewer();
  if (!user?.verified) redirect(`/${lang}/account`);
  if (user.role !== 'admin') notFound();
  const [settings, { status }] = await Promise.all([getAiSettings(), searchParams]);
  const availability = {
    disabled: t(lang,'Выключено','Disabled'), unavailable: t(lang,'Не настроено','Not configured'),
    mock: t(lang,'Локальный тест без сети','Local mock (no network)'), provider: t(lang,'Провайдер настроен','Provider configured'),
  };
  return <section className="stack">
    <h1>{t(lang,'Настройки ИИ','AI settings')}</h1>
    <p>{t(lang,'Ключ и адрес провайдера задаются только на сервере. Пустые инструкции используют настройки по умолчанию.','The API key and provider endpoint are configured only on the server. Blank instructions use the defaults.')}</p>
    {(status === 'saved' || status === 'invalid') && <p className="status" role="status">{status === 'saved' ? t(lang,'Настройки сохранены.','Settings saved.') : t(lang,'Проверьте модель и длину инструкций.','Check the model name and instruction length.')}</p>}
    <form action={saveAiSettings} className="panel stack">
      <input type="hidden" name="lang" value={lang}/>
      {(['chat','grading'] as const).map(use => <fieldset className="stack" key={use}>
        <legend>{use === 'chat' ? t(lang,'Чат в уроках','Lesson chat') : t(lang,'Черновики оценок','Grading drafts')}</legend>
        <p>{availability[aiAvailability(inferenceSettings(settings, use))]}</p>
        {use === 'grading' && <p>{t(lang,'Если настроен провайдер, задание, критерии и текст работы отправляются ему по запросу проверяющего. Публикует оценку только человек.','When a provider is configured, the task, rubric and submission text are sent to it at a reviewer’s request. Only a human can publish the grade.')}</p>}
        <label><input type="checkbox" name={`${use}Enabled`} defaultChecked={settings[`${use}Enabled`]}/> {t(lang,'Включено','Enabled')}</label>
        <label>{t(lang,'Модель','Model')}<input name={`${use}Model`} defaultValue={settings[`${use}Model`]} maxLength={120} autoComplete="off"/></label>
        <label>{t(lang,'Инструкции','Instructions')}<textarea name={`${use}Instructions`} defaultValue={settings[`${use}Instructions`]} rows={5} maxLength={4000}/></label>
      </fieldset>)}
      <button>{t(lang,'Сохранить настройки','Save settings')}</button>
    </form>
  </section>;
}
