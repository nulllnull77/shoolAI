import { courseStats } from '@/lib/course-stats';
import type { CourseContent } from '@/lib/course';
import { db } from '@/lib/db';
import { t, type Lang } from '@/lib/ui';
import styles from './course-summary.module.css';

export async function CourseSummary({courseId, course, lang}: {courseId: string; course: CourseContent; lang: Lang}) {
  const [grants, progress, quizzes, practice, pending] = await db.$transaction([
    db.accessGrant.findMany({where:{courseId,revoked:false,user:{verified:true},OR:[{expiresAt:null},{expiresAt:{gt:new Date()}}]},select:{userId:true}}),
    db.lessonProgress.findMany({where:{courseId},select:{userId:true,lessonId:true}}),
    db.attempt.findMany({where:{courseId},select:{userId:true,lessonId:true,version:true,passed:true}}),
    db.practiceSubmission.findMany({where:{courseId,passed:{not:null}},select:{userId:true,lessonId:true,version:true,passed:true,scores:true,rubric:true}}),
    db.practiceSubmission.count({where:{courseId,passed:null}}),
  ]);
  const stats = courseStats({learners:grants.map(row=>row.userId),lessons:course.modules.flatMap(module=>module.lessons),progress,quizzes,practice:practice.flatMap(row=>row.passed===null?[]:[{...row,passed:row.passed}])});
  const number = new Intl.NumberFormat(lang);
  const percent = new Intl.NumberFormat(lang,{style:'percent',maximumFractionDigits:1});
  return <section className="panel" aria-labelledby="course-summary-heading">
    <h2 id="course-summary-heading">{t(lang,'Сводка по курсу','Course summary')}</h2>
    <p>{t(lang,'Прогресс и оценки по текущей программе среди учеников с действующим доступом. Очередь включает все ещё не проверенные работы курса.','Progress and scores for the current curriculum among learners with active access. The review queue includes all unreviewed submissions for this course.')}</p>
    <dl className={styles.metrics}>
      <div><dt>{t(lang,'Активные ученики','Active learners')}</dt><dd>{number.format(stats.active)}</dd></div>
      <div><dt>{t(lang,'Завершили курс','Completed course')}</dt><dd>{number.format(stats.completed)}</dd></div>
      <div><dt>{t(lang,'Ожидают проверки','Pending review')}</dt><dd>{number.format(pending)}</dd></div>
      <div><dt>{t(lang,'Средний результат','Average score')}</dt><dd>{stats.average===null ? t(lang,'Нет оценок','No grades') : percent.format(stats.average)}</dd></div>
    </dl>
  </section>;
}
