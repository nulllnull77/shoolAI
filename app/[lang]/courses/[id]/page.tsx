import { randomUUID } from 'node:crypto';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { learn, savePractice } from '@/app/actions';
import { learningState, liveCourse } from '@/lib/access';
import { viewer } from '@/lib/auth';
import { db } from '@/lib/db';
import { locale, t } from '@/lib/ui';
import { Chat } from './chat';
import { practiceSchema } from '@/lib/course';
import { isLateSubmission, parseTaskDeadline } from '@/lib/tasks';

export default async function CoursePage({ params, searchParams }: { params: Promise<{lang:string;id:string}>; searchParams: Promise<{lesson?:string;status?:string}> }) {
  const lang = await locale(params), { id } = await params;
  const [course, user, query] = await Promise.all([liveCourse(id), viewer(), searchParams]);
  if (!course) notFound();
  const path = `/${lang}/courses/${id}`;
  const allowed = user?.verified ? await learningState(user.id, id, course) : null;
  const lessons = course.modules.flatMap(m => m.lessons);
  const done = allowed?.done ?? new Set<string>();
  const available = course.modules.filter(m=>allowed?.open.has(m.id)).flatMap(m=>m.lessons);
  const lesson = query.lesson ? available.find(item=>item.id===query.lesson) : available.find(item=>!done.has(item.id)) ?? available[0];
  if (allowed && query.lesson && !lessons.some(item=>item.id===query.lesson)) notFound();
  const say = (ru:string,en:string) => t(lang,ru,en);
  const hidden = <><input type="hidden" name="lang" value={lang}/><input type="hidden" name="course" value={id}/></>;
  const status: Record<string,string> = { passed:say('Урок завершён.','Lesson completed.'), quizPassed:say('Тест пройден. Осталось письменное задание.','Quiz passed. Complete the written assignment.'), retry:say('Ответ неверный. Попробуйте ещё раз.','Incorrect answer. Try again.'), limit:say('Попытки закончились.','No attempts left.'), invalid:say('Не удалось выполнить действие.','Action failed.'), draft:say('Черновик сохранён.','Draft saved.'), submitted:say('Работа отправлена на проверку.','Submission sent for review.'), practiceBlocked:say('Нельзя отправить ещё одну попытку.','Another attempt is not available.') };
  const key = user && lesson ? { userId:user.id, courseId:id, lessonId:lesson.id } : null;
  const practice = lesson?.practice;
  const dueAt = parseTaskDeadline(practice?.dueDate ?? '');
  const versioned = key && practice ? {...key,version:practice.version} : null;
  const [quizPassed, draft, submissions] = await Promise.all([
    key && lesson?.quiz ? db.attempt.findFirst({where:{...key,version:lesson.quiz.version,passed:true},select:{id:true}}) : null,
    versioned ? db.practiceDraft.findUnique({where:{userId_courseId_lessonId_version:versioned}}) : null,
    key ? db.practiceSubmission.findMany({where:key,orderBy:{createdAt:'desc'},take:30}) : [],
  ]);
  const current = submissions.filter(item=>item.version===practice?.version);
  const next = lesson && available[available.indexOf(lesson)+1];
  return <><Link href={`/${lang}`}>{say('Все курсы','All courses')}</Link><h1>{course.title}</h1><p>{course.description}</p>
    {!allowed ? <section className="panel">{!user ? <Link href={`/${lang}/account`}>{say('Войти для обучения','Sign in to learn')}</Link> : course.mode === 'open' ? <form action={learn}>{hidden}<button name="action" value="enroll">{say('Записаться','Enroll')}</button></form> : <p>{say('Доступ выдаёт администратор.','An administrator grants access.')}</p>}</section> : <div className="workspace">
      <nav className="panel" aria-label={say('Программа','Course outline')}><strong>{say('Прогресс','Progress')}: {lessons.filter(item=>done.has(item.id)).length} / {lessons.length}</strong>{course.modules.map(m=><section key={m.id}><h3>{m.title}</h3>{allowed.open.has(m.id) ? <ul>{m.lessons.map(l=><li key={l.id}><Link aria-current={l.id===lesson?.id?'page':undefined} href={`${path}?lesson=${l.id}`}>{l.title}</Link>{done.has(l.id) && <small> · {say('Готово','Done')}</small>}</li>)}</ul> : <p>{m.gate==='previous' ? say('Завершите предыдущий модуль.','Complete the previous module.') : say('Модуль открывает администратор.','An administrator unlocks this module.')}</p>}</section>)}</nav>
      {!lesson && <p className="panel">{say('Урок пока недоступен. Проверьте условия в программе курса.','This lesson is not available yet. Check the course outline.')}</p>}
      {lesson && <article className="panel stack" lang={course.language}><h2>{lesson.title}</h2>
        {lesson.video && <video src={`/api/media/${lesson.video}`} controls playsInline preload="metadata"/>}
        {lesson.body && <p className="preserve">{lesson.body}</p>}
        {lesson.pdf && <a href={`/api/media/${lesson.pdf}`}>{say('Скачать PDF','Download PDF')}</a>}
        {query.status && status[query.status] && <p className="status" role="status">{status[query.status]}</p>}
        {done.has(lesson.id) ? <strong>{say('Урок пройден','Lesson complete')}</strong> : quizPassed ? <strong>{say('Тест пройден','Quiz passed')}</strong> : (lesson.quiz || !practice) && <form action={learn} className="stack">{hidden}<input type="hidden" name="lesson" value={lesson.id}/>
          {lesson.quiz && <><input type="hidden" name="request" value={randomUUID()}/><input type="hidden" name="version" value={lesson.quiz.version}/><fieldset><legend>{lesson.quiz.question}</legend>{lesson.quiz.options.map((option,i)=><label key={i}><input type="checkbox" name="choice" value={i}/>{option}</label>)}</fieldset></>}
          <button>{lesson.quiz ? say('Проверить ответ','Check answer') : say('Завершить урок','Complete lesson')}</button></form>}
        {practice && <section className="panel stack"><h3>{say('Письменное задание','Written assignment')}</h3><p className="preserve">{practice.prompt}</p>
          <ul>{practice.criteria.map((criterion,i)=><li key={i}>{criterion} (0–2)</li>)}</ul>
          <small>{say('Проходной балл','Passing score')}: {practice.threshold} / {practice.criteria.length*2}</small>
          {dueAt && <p>{say('Срок сдачи','Due date')}: <time dateTime={dueAt.toISOString()}>{dueAt.toLocaleString(lang,{dateStyle:'medium',timeStyle:'short',timeZone:user?.timeZone ?? 'UTC'})}</time> · {user?.timeZone ?? 'UTC'}. {say('После срока работу всё ещё можно сдать.','You can still submit after the deadline.')}</p>}
          {!done.has(lesson.id) && current.length<3 && current.every(item=>item.passed===false) && <form action={savePractice} className="stack" key={draft?.text ?? ''}>{hidden}
            <input type="hidden" name="lesson" value={lesson.id}/><input type="hidden" name="version" value={practice.version}/><input type="hidden" name="request" value={randomUUID()}/>
            <label>{say('Ваш ответ','Your answer')}<textarea name="text" maxLength={10000} defaultValue={draft?.text}/></label>
            <div className="row"><button className="secondary" name="action" value="draft">{say('Сохранить ответ','Save answer')}</button><button name="action" value="submit">{say('Сдать работу','Submit assignment')}</button></div>
          </form>}
        </section>}
        {submissions.length>0 && <section className="stack"><h3>{say('История работ','Submission history')}</h3>{submissions.map(item=><details key={item.id} className="panel"><summary>{item.passed===null ? say('Ожидает проверки','Awaiting review') : item.passed ? say('Зачтено','Accepted') : say('Требуется доработка','Needs revision')}{isLateSubmission(practiceSchema.parse(item.rubric).dueDate,item.createdAt) && ` · ${say('Сдано с опозданием','Submitted late')}`}</summary><p className="preserve">{item.text}</p>{Array.isArray(item.scores) && <p>{say('Баллы по критериям','Criterion scores')}: {item.scores.join(' / ')}</p>}{item.comment && <p className="preserve">{item.comment}</p>}</details>)}</section>}
        {lesson.chat && <Chat key={lesson.id} course={id} lesson={lesson.id} lang={lang}/>}
        {next && <Link href={`${path}?lesson=${next.id}`}>{say('Следующий урок','Next lesson')}</Link>}
      </article>}
    </div>}
  </>;
}
