import type { Prisma } from '@prisma/client';
import type { CourseContent, Lesson } from './course';
import { rememberEarnedModules } from './access';

export async function completeIfReady(tx: Prisma.TransactionClient, key: { userId: string; courseId: string; lessonId: string }, lesson: Lesson, course: CourseContent) {
  if (lesson.quiz && !await tx.attempt.findFirst({ where: { ...key, version: lesson.quiz.version, passed: true }, select: { id: true } })) return false;
  if (lesson.practice && !await tx.practiceSubmission.findFirst({ where: { ...key, version: lesson.practice.version, passed: true }, select: { id: true } })) return false;
  await tx.lessonProgress.upsert({ where: { userId_courseId_lessonId: key }, create: key, update: {} });
  const scope = {userId:key.userId,courseId:key.courseId};
  const completed = await tx.lessonProgress.findMany({where:scope,select:{lessonId:true}});
  await rememberEarnedModules(tx,scope,course,new Set(completed.map(row=>row.lessonId)));
  return true;
}
