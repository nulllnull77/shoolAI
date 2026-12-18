import { randomUUID } from 'node:crypto';
import Link from 'next/link';
import { LessonNotes } from './lesson-notes.mjs';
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
  const lesson = query.lesson ? available.find(item=>item.id===query.lesson) : undefined;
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
  const showcaseSubmissions = allowed && user ? await db.practiceSubmission.findMany({where:{userId:user.id,courseId:id},orderBy:{createdAt:'desc'},select:{lessonId:true,passed:true,scores:true,rubric:true,comment:true}}) : [];
  const current = submissions.filter(item=>item.version===practice?.version);
  const next = lesson && available[available.indexOf(lesson)+1];
  const lastByLesson = new Map<string, typeof showcaseSubmissions[number]>();
  for (const item of showcaseSubmissions) if (!lastByLesson.has(item.lessonId) || (item.passed === true && lastByLesson.get(item.lessonId)?.passed !== true)) lastByLesson.set(item.lessonId,item);
  const outcome = (lessonId:string) => {
    if (!done.has(lessonId)) return say('Урок ещё не завершён.','Lesson not completed yet.');
    const item = lastByLesson.get(lessonId);
    if (!item) return say('Урок завершён.','Lesson completed.');
    if (item.passed === null) return say('Работа сдана, ожидает проверки.','Submission is awaiting review.');
    const scores = Array.isArray(item.scores) ? item.scores.filter((value):value is number=>typeof value==='number'&&Number.isFinite(value)) : [];
    const total = scores.reduce((sum,value)=>sum+value,0);
    const rubric = practiceSchema.safeParse(item.rubric);
    const max = rubric.success ? rubric.data.criteria.length * 2 : 0;
    return max ? `${say('Работа зачтена','Assignment accepted')} · ${total}/${max}. ${item.comment ?? ''}` : say('Урок завершён.','Lesson completed.');
  };
  return <div className="course-learning"><Link className="back-link" href={`/${lang}`}>← {say('Все курсы','All courses')}</Link><header className="course-heading"><span className="eyebrow">{say('УЧЕБНАЯ ПРОГРАММА','LEARNING PATH')}</span><h1>{course.title}</h1><p>{course.description}</p></header>
    {course.comingSoon ? <section className="panel"><strong>{say('Курс готовится. Уроки скоро станут доступны.','This course is in preparation. Lessons will be available soon.')}</strong></section> : !allowed ? <section className="panel">{!user ? <Link href={`/${lang}/account`}>{say('Войти для обучения','Sign in to learn')}</Link> : course.mode === 'open' ? <form action={learn}>{hidden}<button name="action" value="enroll">{say('Записаться','Enroll')}</button></form> : <p>{say('Доступ выдаёт администратор.','An administrator grants access.')}</p>}</section> : <section className="learning-showcase" aria-label={say('Витрина учебной программы','Learning path showcase')}>
      <div className="progress-overview"><div><span className="eyebrow">{say('ВАШ МАРШРУТ','YOUR LEARNING PATH')}</span><h2>{say('От первого шага к практике','From first steps to practical skills')}</h2><p>{say('Проходите уроки по порядку. Результат и обратная связь сохраняются в карточке урока.','Work through the lessons in order. Your result and feedback stay with each lesson.')}</p></div><div className="progress-ring" role="img" aria-label={`${lessons.filter(item=>done.has(item.id)).length} / ${lessons.length}`}><strong>{lessons.filter(item=>done.has(item.id)).length}<small> / {lessons.length}</small></strong><span>{say('УРОКОВ','LESSONS')}</span></div></div>
      {course.modules.map((module,moduleIndex)=>{
        const open=allowed.open.has(module.id), moduleDone=module.lessons.filter(item=>done.has(item.id)).length;
        return <section className={`module-showcase${open?'':' is-locked'}`} key={module.id}>
          <div className="module-heading"><span className="module-number">{String(moduleIndex+1).padStart(2,'0')}</span><div><span className="eyebrow">{open?say('МОДУЛЬ ОТКРЫТ','MODULE OPEN'):say('СЛЕДУЮЩИЙ ЭТАП','UPCOMING MODULE')}</span><h2>{module.title}</h2></div><span className="module-progress">{open?`${moduleDone} / ${module.lessons.length}`:module.gate==='previous'?say('По завершении предыдущего','After previous module'):say('Доступ выдаёт администратор','Admin access')}</span></div>
          <div className="lesson-showcase-grid">{module.lessons.map((item,lessonIndex)=>{
            const completed=done.has(item.id), accessible=open&&available.some(entry=>entry.id===item.id), selected=item.id===lesson?.id, summary=completed?outcome(item.id):say('Новый урок · нажмите, чтобы увидеть программу и начать.','New lesson · open to preview and start.');
            return accessible ? <Link className={`lesson-tile${completed?' is-complete':''}${selected?' is-current':''}`} key={item.id} href={`${path}?lesson=${item.id}`} aria-current={selected?'page':undefined}>
              <div className="lesson-art">{item.cover?<img src={`/api/media/${item.cover}`} width={1440} height={1024} alt="" loading="lazy"/>:<span className="lesson-art-index">{String(lessonIndex+1).padStart(2,'0')}</span>}<span className="lesson-state">{completed?'✓':say('УРОК','LESSON')}</span></div>
              <div className="lesson-tile-copy"><h3>{item.title}</h3><p>{item.description||say('Откройте урок, чтобы изучить материал и перейти к практике.','Open the lesson to explore the material and practice.')}</p><small>{completed?summary:item.outcome?`${say('Результат','Outcome')}: ${item.outcome}`:say('Нажмите, чтобы открыть урок','Open lesson')}</small></div>
              <span className="lesson-hover-result" aria-hidden="true">{completed?summary:item.outcome?`${say('После урока','After this lesson')}: ${item.outcome}`:say('Урок готов к прохождению','Ready to start')}</span>
            </Link> : <article className="lesson-tile is-locked" key={item.id} aria-label={`${item.title}. ${say('Урок пока закрыт','Lesson locked')}`}><div className="lesson-art">{item.cover?<img src={`/api/media/${item.cover}`} width={1440} height={1024} alt="" loading="lazy"/>:<span className="lesson-art-index">{String(lessonIndex+1).padStart(2,'0')}</span>}<span className="lesson-state">{say('ЗАКРЫТ','LOCKED')}</span></div><div className="lesson-tile-copy"><h3>{item.title}</h3><p>{item.description||say('Материалы урока станут доступны после открытия модуля.','Lesson materials unlock with the module.')}</p><small>{say('Урок станет доступен вместе с модулем.','Available when the module unlocks.')}</small></div></article>;
          })}</div>
          {!open && <p className="module-unlock-note">{module.gate==='previous'?say('Завершите предыдущий модуль, чтобы открыть уроки этого этапа.','Complete the previous module to unlock this stage.'):say('Этот модуль откроет администратор курса.','The course administrator will unlock this module.')}</p>}
        </section>;
      })}
    </section>}
      {lesson && <article id="active-lesson" className="active-lesson panel stack" lang={course.language}><Link className="back-link" href={path}>{say('← К витрине уроков','← Back to lesson showcase')}</Link><span className="eyebrow">{say('УРОК','LESSON')}</span><h2>{lesson.title}</h2>{lesson.description && <p>{lesson.description}</p>}{lesson.outcome && <p className="outcome-note"><strong>{say('Результат урока','Lesson outcome')}:</strong> {lesson.outcome}</p>}
        {lesson.video && <video src={`/api/media/${lesson.video}`} controls playsInline preload="metadata"/>}
        {lesson.body && <LessonNotes body={lesson.body}/>}
        {lesson.pdf && <a href={`/api/media/${lesson.pdf}`}>{say('Скачать PDF','Download PDF')}</a>}
        {query.status && status[query.status] && <p className="status" role="status">{status[query.status]}</p>}
        {done.has(lesson.id) ? <strong>{say('Урок пройден','Lesson complete')}</strong> : quizPassed ? <strong>{say('Тест пройден','Quiz passed')}</strong> : (lesson.quiz || !practice) && <form action={learn} className="stack">{hidden}<input type="hidden" name="lesson" value={lesson.id}/>
          {lesson.quiz && <><input type="hidden" name="request" value={randomUUID()}/><input type="hidden" name="version" value={lesson.quiz.version}/><fieldset><legend>{lesson.quiz.question}</legend>{lesson.quiz.options.map((option,i)=><label key={i}><input type="checkbox" name="choice" value={i}/>{option}</label>)}</fieldset></>}
          <button>{lesson.quiz ? say('Проверить ответ','Check answer') : say('Завершить урок','Complete lesson')}</button></form>}
        {practice && <section className="panel stack"><h3>{say('Письменное задание','Written assignment')}</h3><p className="preserve">{practice.prompt}</p>
          <ul>{practice.criteria.map((criterion,i)=><li key={i}>{criterion} (0–2)</li>)}</ul>
          <small>{say('Проходной балл','Passing score')}: {practice.threshold} / {practice.criteria.length*2}</small>
          <small>{say('При отправке ответ может быть передан внешней модели для предварительной проверки. Не указывайте личные или конфиденциальные данные. Итоговую оценку подтверждает проверяющий.','Your answer may be sent to an external AI provider for preliminary feedback. Do not include personal or confidential data. A reviewer confirms the final grade.')}</small>
          {dueAt && <p>{say('Срок сдачи','Due date')}: <time dateTime={dueAt.toISOString()}>{dueAt.toLocaleString(lang,{dateStyle:'medium',timeStyle:'short',timeZone:user?.timeZone ?? 'UTC'})}</time> · {user?.timeZone ?? 'UTC'}. {say('После срока работу всё ещё можно сдать.','You can still submit after the deadline.')}</p>}
          {!done.has(lesson.id) && current.length<3 && current.every(item=>item.passed===false) && <form action={savePractice} className="stack" key={draft?.text ?? ''}>{hidden}
            <input type="hidden" name="lesson" value={lesson.id}/><input type="hidden" name="version" value={practice.version}/><input type="hidden" name="request" value={randomUUID()}/>
            <label>{say('Ваш ответ','Your answer')}<textarea name="text" maxLength={10000} defaultValue={draft?.text}/></label>
            <div className="row"><button className="secondary" name="action" value="draft">{say('Сохранить ответ','Save answer')}</button><button name="action" value="submit">{say('Сдать работу','Submit assignment')}</button></div>
          </form>}
        </section>}
        {submissions.length>0 && <section className="stack"><h3>{say('История работ','Submission history')}</h3>{submissions.map(item=>{const rubric=practiceSchema.parse(item.rubric); return <details key={item.id} className="panel" open={item.passed === null}><summary>{item.passed===null ? say('Ожидает проверки','Awaiting review') : item.passed ? say('Зачтено','Accepted') : say('Требуется доработка','Needs revision')}{isLateSubmission(rubric.dueDate,item.createdAt) && ` · ${say('Сдано с опозданием','Submitted late')}`}</summary><p className="preserve">{item.text}</p>{item.passed !== null && Array.isArray(item.scores) && <p>{say('Баллы по критериям','Criterion scores')}: {item.scores.join(' / ')}</p>}{item.passed !== null && item.comment && <LessonNotes body={item.comment}/>}</details>})}</section>}
        {lesson.chat && <Chat key={lesson.id} course={id} lesson={lesson.id} lang={lang}/>}
        {next && <Link href={`${path}?lesson=${next.id}`}>{say('Следующий урок','Next lesson')}</Link>}
      </article>}
  </div>;
}
