import Link from 'next/link';
import { learningState } from '@/lib/access';
import type { CourseContent } from '@/lib/course';
import { db } from '@/lib/db';
import { parseTaskDeadline, taskReminder } from '@/lib/tasks';
import { t, type Lang } from '@/lib/ui';

export async function AssignmentDeadlines({userId, courses, lang, timeZone, remindersEnabled}: {
  userId: string; courses: (CourseContent & {id: string})[]; lang: Lang; timeZone: string; remindersEnabled: boolean;
}) {
  const datedCourses = courses.filter(course => course.modules.some(module => module.lessons.some(lesson => lesson.practice?.dueDate)));
  if (!datedCourses.length) return null;
  const attempts = await db.practiceSubmission.groupBy({
    by: ['courseId', 'lessonId', 'version', 'passed'],
    where: {userId, courseId: {in: datedCourses.map(course => course.id)}},
    _count: {_all: true},
  });
  const attemptIndex = new Map<string, {failed: number; submitted: boolean}>();
  for (const item of attempts) {
    const key = JSON.stringify([item.courseId, item.lessonId, item.version]);
    const totals = attemptIndex.get(key) ?? {failed: 0, submitted: false};
    if (item.passed === false) totals.failed += item._count._all;
    else totals.submitted = true;
    attemptIndex.set(key, totals);
  }
  const now = new Date();
  const items = (await Promise.all(datedCourses.map(async course => {
    const state = await learningState(userId, course.id, course);
    if (!state) return [];
    return course.modules.filter(module => state.open.has(module.id)).flatMap(module => module.lessons.flatMap(lesson => {
      if (!lesson.practice || state.done.has(lesson.id)) return [];
      const deadline = parseTaskDeadline(lesson.practice.dueDate ?? '');
      const attempts = attemptIndex.get(JSON.stringify([course.id, lesson.id, lesson.practice.version]));
      if (!deadline || attempts?.submitted || (attempts && attempts.failed >= 3)) return [];
      return [{courseId: course.id, courseTitle: course.title, lessonId: lesson.id, lessonTitle: lesson.title, deadline}];
    }));
  }))).flat().sort((a,b) => +a.deadline - +b.deadline);

  if (!items.length) return null;
  const date = new Intl.DateTimeFormat(lang, {dateStyle: 'medium', timeStyle: 'short', timeZone});
  return <section id="assignment-deadlines" className="panel" aria-labelledby="assignment-deadlines-heading">
    <h2 id="assignment-deadlines-heading">{t(lang,'Учебные сроки','Assignment deadlines')}</h2>
    <ul className="stack">{items.map(item => {
      const reminder = remindersEnabled ? taskReminder({completedAt: null, dueAt: item.deadline}, now) : null;
      return <li key={`${item.courseId}:${item.lessonId}`}>
        <Link href={`/${lang}/courses/${item.courseId}?lesson=${item.lessonId}`}>{item.lessonTitle}</Link> · {item.courseTitle}<br/>
        <time dateTime={item.deadline.toISOString()}>{date.format(item.deadline)} {timeZone}</time>
        {reminder && <> · <strong>{reminder === 'overdue' ? t(lang,'Просрочено','Overdue') : t(lang,'Срок в ближайшие 24 часа','Due within 24 hours')}</strong></>}
      </li>;
    })}</ul>
  </section>;
}
