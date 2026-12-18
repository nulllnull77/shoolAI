import Link from 'next/link';
import { db } from '@/lib/db';
import { viewer } from '@/lib/auth';
import { courseSchema } from '@/lib/course';
import { locale, t } from '@/lib/ui';
import { PersonalTasks } from './personal-tasks';
import { Notifications } from './notifications';
import { AssignmentDeadlines } from './assignment-deadlines';

export default async function Catalog({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Promise<{task?: string}> }) {
  const lang = await locale(params), user = await viewer();
  const [rows, grants] = await Promise.all([
    db.course.findMany({ select: { id: true, live: true }, orderBy: { updatedAt: 'desc' } }),
    user ? db.accessGrant.findMany({ where: { userId: user.id, revoked: false, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }, select: { courseId: true } }) : [],
  ]);
  const assigned = new Set(grants.map(grant => grant.courseId));
  const current = rows.find(row => assigned.has(row.id) && row.live);
  const courses = rows.flatMap(row => { const parsed = courseSchema.safeParse(row.live); return parsed.success ? [{ ...parsed.data, id: row.id }] : []; });
  return <div className="catalog-flow">
    <section className="hero"><div className="eyebrow">{t(lang,'ШКОЛА ПРАКТИЧЕСКОГО ИИ','PRACTICAL AI SCHOOL')}</div><h1>{user ? t(lang,'Моё обучение','My learning') : t(lang,'Научитесь работать с ИИ','Learn to work with AI')}</h1><p>{user ? t(lang,'Ваши курсы, уроки и практика в одном кабинете.','Your courses, lessons, and practice in one place.') : t(lang,'Учитесь в своём темпе. Смотрите уроки, пробуйте запросы и проверяйте себя.','Learn at your pace. Watch lessons, try prompts, and test your skills.')}</p>{!user && <Link className="button" href={`/${lang}/account`}>{t(lang,'Начать обучение','Start learning')}</Link>}</section>
    {current && <Link className="button" href={`/${lang}/courses/${current.id}`}>{t(lang,'Продолжить обучение','Continue learning')}</Link>}
    {user?.verified && <AssignmentDeadlines userId={user.id} courses={courses.filter(course=>assigned.has(course.id))} lang={lang} timeZone={user.timeZone} remindersEnabled={user.taskReminders}/>}
    <section aria-labelledby="catalog-heading"><h2 id="catalog-heading">{t(lang,'Каталог курсов','Course catalog')}</h2><div className="grid">{courses.length ? courses.sort((a,b) => Number(assigned.has(b.id)) - Number(assigned.has(a.id))).map(course => <article className="panel course-card" key={course.id}>
      <div className="course-cover">{course.cover ? <img src={`/api/media/${course.cover}`} width={1440} height={1024} alt="" loading="lazy" decoding="async"/> : <span aria-hidden="true">ai</span>}</div>
      <div className="course-card-copy"><span className="tag">{course.comingSoon ? t(lang,'Скоро','Coming soon') : assigned.has(course.id) ? t(lang,'Мой курс','My course') : course.mode === 'open' ? t(lang,'Открытая запись','Open enrollment') : t(lang,'По назначению','By assignment')}</span><h3>{course.comingSoon ? course.title : <Link href={`/${lang}/courses/${course.id}`}>{course.title}</Link>}</h3><p>{course.description}</p><small>{course.language.toUpperCase()} · {course.modules.flatMap(m => m.lessons).length} {t(lang,'уроков','lessons')}</small></div>
    </article>) : <div className="panel">{t(lang,'Курсы появятся после публикации.','Courses appear here after publication.')}</div>}</div></section>
    {user?.verified && <><Notifications userId={user.id} lang={lang} timeZone={user.timeZone}/><PersonalTasks userId={user.id} lang={lang} timeZone={user.timeZone} remindersEnabled={user.taskReminders} status={(await searchParams).task}/></>}
  </div>;
}
