import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { viewer } from '@/lib/auth';
import { courseSchema } from '@/lib/course';
import { db } from '@/lib/db';
import { locale, t } from '@/lib/ui';
import { ReviewQueue } from '../review-queue';

export default async function Reviews({params,searchParams}: {params:Promise<{lang:string}>;searchParams:Promise<{course?:string;status?:string}>}) {
  const lang = await locale(params), user = await viewer();
  if (!user?.verified) redirect(`/${lang}/account`);
  if (user.role !== 'reviewer') notFound();
  const {course,status} = await searchParams;
  const assignments = await db.reviewAssignment.findMany({where:{userId:user.id},select:{course:{select:{id:true,live:true}}},orderBy:{courseId:'asc'}});
  const courses = assignments.flatMap(({course}) => {
    const parsed = courseSchema.safeParse(course.live);
    return parsed.success ? [{id:course.id,title:parsed.data.title}] : [];
  });
  const selected = course ? courses.find(item=>item.id === course) : courses[0];
  if (course && !selected) notFound();
  return <><h1>{t(lang,'Проверка работ','Review workspace')}</h1>
    {status && <p className="status" role="status">{status === 'saved' ? t(lang,'Оценка опубликована.','Grade published.') : t(lang,'Не удалось опубликовать оценку.','Could not publish the grade.')}</p>}
    {!selected ? <p>{t(lang,'Нет назначенных опубликованных курсов.','No published courses assigned.')}</p> : <div className="workspace">
      <nav className="panel" aria-label={t(lang,'Назначенные курсы','Assigned courses')}><ul>{courses.map(item=><li key={item.id}><Link href={`/${lang}/reviews?course=${item.id}`} aria-current={item.id === selected.id ? 'page' : undefined}>{item.title}</Link></li>)}</ul></nav>
      <ReviewQueue courseId={selected.id} lang={lang} reviewerId={user.id}/>
    </div>}
  </>;
}
