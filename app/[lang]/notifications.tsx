import Link from 'next/link';
import { readNotifications } from '@/app/actions';
import { db } from '@/lib/db';
import { t, type Lang } from '@/lib/ui';

export async function Notifications({ userId, lang, timeZone }: { userId: string; lang: Lang; timeZone: string }) {
  const [items, unread] = await Promise.all([
    db.notification.findMany({where:{userId},orderBy:[{createdAt:'desc'},{id:'desc'}],take:20}),
    db.notification.count({where:{userId,readAt:null}}),
  ]);
  const say = (ru:string,en:string) => t(lang,ru,en);
  const date = new Intl.DateTimeFormat(lang,{dateStyle:'medium',timeStyle:'short',timeZone});
  return <section id="notifications" className="panel stack" aria-labelledby="notifications-heading">
    <div className="row"><h2 id="notifications-heading">{say('Уведомления','Notifications')}</h2><span className="tag">{say('Непрочитанных','Unread')}: <span data-unread>{unread}</span></span></div>
    {unread > 0 && <form action={readNotifications}><input type="hidden" name="lang" value={lang}/><button name="action" value="all" className="secondary">{say('Прочитать все','Mark all as read')}</button></form>}
    {!items.length && <p>{say('Уведомлений пока нет.','No notifications yet.')}</p>}
    {items.map(item => <article key={item.id} className="panel">
      <small><time dateTime={item.createdAt.toISOString()}>{date.format(item.createdAt)} {timeZone}</time>{!item.readAt && ` · ${say('Новое','New')}`}</small>
      <h3>{item.kind==='access' ? say('Курс доступен','Course access granted') : item.kind==='module' ? say('Модуль открыт','Module unlocked') : say('Оценка опубликована','Grade published')}</h3>
      <div className="row"><Link href={`/${lang}/courses/${item.courseId}${item.lessonId ? `?lesson=${item.lessonId}` : ''}`}>{item.label}</Link>
        {!item.readAt && <form action={readNotifications}><input type="hidden" name="lang" value={lang}/><input type="hidden" name="id" value={item.id}/><button className="quiet">{say('Отметить прочитанным','Mark as read')}</button></form>}</div>
    </article>)}
  </section>;
}
