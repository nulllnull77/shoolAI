import Link from 'next/link';
import { redirect } from 'next/navigation';
import { updateProfile } from '@/app/actions';
import { viewer } from '@/lib/auth';
import { timeZones } from '@/lib/profile';
import { locale, t } from '@/lib/ui';

export default async function Profile({params,searchParams}: {params:Promise<{lang:string}>;searchParams:Promise<{status?:string}>}) {
  const lang = await locale(params), user = await viewer();
  if (!user?.verified) redirect(`/${lang}/account`);
  const {status} = await searchParams;
  const say = (ru:string,en:string) => t(lang,ru,en);
  return <div className="narrow stack">
    <h1>{say('Профиль','Profile')}</h1>
    <form action={updateProfile} className="panel stack">
      <input type="hidden" name="lang" value={lang}/>
      <p>{user.email}</p>
      {status === 'saved' && <p className="status" role="status">{say('Настройки сохранены.','Settings saved.')}</p>}
      {status === 'invalid' && <p className="status" role="alert">{say('Проверьте выбранные настройки.','Check the selected settings.')}</p>}
      <label>{say('Язык интерфейса','Interface language')}<select name="language" defaultValue={user.preferredLanguage ?? lang}><option value="ru">Русский</option><option value="en">English</option></select></label>
      <label>{say('Часовой пояс','Time zone')}<select name="timeZone" defaultValue={user.timeZone}>{timeZones.map(zone=><option key={zone}>{zone}</option>)}</select></label>
      <label><input type="checkbox" name="taskReminders" defaultChecked={user.taskReminders}/>{say('Показывать напоминания о личных и учебных сроках','Show personal and assignment deadline reminders')}</label>
      <div><button>{say('Сохранить настройки','Save settings')}</button></div>
    </form>
    <section className="panel stack">
      <h2>{say('Безопасность аккаунта','Account security')}</h2>
      <Link href={`/${lang}/account`}>{say('Сбросить пароль по почте','Reset password by email')}</Link>
      <form action={updateProfile}><input type="hidden" name="lang" value={lang}/><button className="secondary" name="action" value="logout-all">{say('Выйти со всех устройств','Sign out of all devices')}</button></form>
    </section>
  </div>;
}
