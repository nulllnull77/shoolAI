import Link from 'next/link';
import { redirect } from 'next/navigation';
import { archiveCourse, changeAccess, changeModuleAccess, changeReviewer } from '@/app/actions';
import { viewer } from '@/lib/auth';
import { courseSchema } from '@/lib/course';
import { db } from '@/lib/db';
import { locale, t } from '@/lib/ui';
import { Builder } from './builder';
import { CourseSummary } from './course-summary';
import { ReviewQueue } from '../review-queue';

export default async function Admin({ params, searchParams }: {params: Promise<{lang:string}>; searchParams: Promise<{course?:string;status?:string}>}) {
  const lang = await locale(params), user = await viewer();
  if (!user?.verified || !['admin','editor'].includes(user.role)) redirect(`/${lang}/account`);
  const { course, status } = await searchParams;
  const rows = await db.course.findMany({ orderBy: { updatedAt: 'desc' } });
  const selected = rows.find(row => row.id === course);
  const current = courseSchema.safeParse(selected?.draft);
  const published = courseSchema.safeParse(selected?.live);
  const grants = selected && user.role === 'admin' ? await db.accessGrant.findMany({ where: { courseId: selected.id, source: 'manual' }, include: { user: {select:{email:true}} } }) : [];
  const reviewers = selected && user.role === 'admin' ? await db.reviewAssignment.findMany({where:{courseId:selected.id},select:{userId:true,user:{select:{email:true}}}}) : [];
  return <><h1>{t(lang,'Конструктор курсов','Course builder')}</h1>
    {status && <p role="status" className="status">{status === 'saved' ? t(lang,'Изменения сохранены','Changes saved') : t(lang,'Проверьте данные формы','Review the form details')}</p>}
    <div className="workspace"><nav className="panel"><Link href={`/${lang}/admin`}>{t(lang,'Новый курс','New course')}</Link><ul>{rows.map(row => {const data = courseSchema.safeParse(row.draft); return data.success && <li key={row.id}><Link href={`/${lang}/admin?course=${row.id}`}>{data.data.title}</Link></li>;})}</ul></nav>
    <div className="stack">
    {selected && user.role === 'admin' && published.success && <CourseSummary courseId={selected.id} course={published.data} lang={lang}/>}
    <Builder key={selected?.updatedAt.toISOString() ?? 'new'} id={selected?.id} initial={current.success ? current.data : undefined} lang={lang}/>
    {selected && user.role === 'admin' && <form action={archiveCourse} className="panel"><input type="hidden" name="lang" value={lang}/><input type="hidden" name="id" value={selected.id}/><p>{t(lang,'Удалить из каталога: курс станет недоступен, история учеников сохранится.','Remove from catalog: access ends, student history is retained.')}</p><label><input type="checkbox" required/>{t(lang,'Подтверждаю удаление курса из каталога','Confirm removal from catalog')}</label><button className="secondary">{t(lang,'Удалить курс','Remove course')}</button></form>}
    {selected && user.role === 'admin' && <section className="panel"><h2>{t(lang,'Доступ учеников','Student access')}</h2>
      <form action={changeAccess} className="stack"><input type="hidden" name="lang" value={lang}/><input type="hidden" name="course" value={selected.id}/>
        <label>{t(lang,'Email ученика','Student email')}<input name="email" type="email" required/></label>
        <label>{t(lang,'Срок включительно (UTC), необязательно','Expires at end of day (UTC), optional')}<input type="date" name="expires"/></label>
        <label>{t(lang,'Причина','Reason')}<input name="reason" maxLength={500} required/></label>
        <div className="row"><button name="action" value="grant">{t(lang,'Выдать или обновить','Grant or update')}</button><button className="secondary" name="action" value="revoke">{t(lang,'Отозвать','Revoke')}</button></div>
      </form><ul>{grants.map(grant => <li key={grant.userId}>{grant.user.email}: {grant.revoked ? t(lang,'отозван','revoked') : grant.expiresAt && grant.expiresAt <= new Date() ? t(lang,'истёк','expired') : t(lang,'активен','active')}</li>)}</ul>
    </section>}
    {selected && user.role === 'admin' && published.success && <section className="panel stack"><h2>{t(lang,'Доступ к модулям','Module overrides')}</h2>
      <form action={changeModuleAccess} className="stack">
        <input type="hidden" name="lang" value={lang}/><input type="hidden" name="course" value={selected.id}/>
        <label>{t(lang,'Email ученика','Student email')}<input name="email" type="email" required/></label>
        <label>{t(lang,'Модуль','Module')}<select name="module">{published.data.modules.map(m=><option key={m.id} value={m.id}>{m.title}</option>)}</select></label>
        <label>{t(lang,'Причина','Reason')}<input name="reason" required maxLength={500}/></label>
        <div className="row"><button name="action" value="unlock">{t(lang,'Открыть модуль','Unlock module')}</button><button className="secondary" name="action" value="remove">{t(lang,'Снять исключение','Remove override')}</button></div>
      </form>
    </section>}
    {selected && user.role === 'admin' && <><section className="panel stack"><h2>{t(lang,'Проверяющие курса','Course reviewers')}</h2>
      <form action={changeReviewer} className="stack"><input type="hidden" name="lang" value={lang}/><input type="hidden" name="course" value={selected.id}/>
        <label>{t(lang,'Email проверяющего','Reviewer email')}<input type="email" name="email" required maxLength={254}/></label>
        <div className="row"><button name="action" value="assign">{t(lang,'Назначить проверяющего','Assign reviewer')}</button><button name="action" value="remove" className="secondary">{t(lang,'Снять назначение','Remove reviewer')}</button></div>
      </form>
      {reviewers.length ? <ul>{reviewers.map(item=><li key={item.userId}>{item.user.email}</li>)}</ul> : <p>{t(lang,'Проверяющих пока нет.','No reviewers assigned.')}</p>}
    </section><ReviewQueue courseId={selected.id} lang={lang}/></>}</div></div></>;
}
