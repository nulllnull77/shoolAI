import { db } from './db';
import { courseSchema, earnedModules, type CourseContent } from './course';
import type { Prisma } from '@prisma/client';

export function activeGrant(userId: string, courseId: string, client: Pick<Prisma.TransactionClient, 'accessGrant'> = db) {
  return client.accessGrant.findFirst({ where: { userId, courseId, revoked: false, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] } });
}
export async function liveCourse(courseId: string) {
  const row = await db.course.findUnique({ where: { id: courseId }, select: { live: true } });
  const result = courseSchema.safeParse(row?.live);
  return result.success && !result.data.comingSoon ? result.data : null;
}

export async function rememberEarnedModules(client: Pick<Prisma.TransactionClient, 'moduleUnlock' | 'notification' | 'accessGrant'>, key: {userId:string;courseId:string}, course: CourseContent, done: ReadonlySet<string>) {
  const earned = earnedModules(course, done);
  for (const moduleId of earned) {
    const data = {...key,moduleId,source:'earned'};
    const existing = await client.moduleUnlock.findMany({where:{...key,moduleId},select:{source:true}});
    if (existing.some(row=>row.source==='earned')) continue;
    await client.moduleUnlock.create({data});
    const module = course.modules.find(item=>item.id===moduleId);
    if (module && !existing.length && await activeGrant(key.userId,key.courseId,client)) {
      await client.notification.create({data:{...key,kind:'module',label:module.title,lessonId:module.lessons[0]?.id}});
    }
  }
  return earned;
}

export async function learningState(userId: string, courseId: string, course: CourseContent, client: Pick<Prisma.TransactionClient, 'accessGrant' | 'lessonProgress' | 'moduleUnlock'> = db) {
  const key = {userId,courseId};
  if (!await activeGrant(userId, courseId, client)) return null;
  const [progress, unlocks] = await Promise.all([
    client.lessonProgress.findMany({where:key,select:{lessonId:true}}),
    client.moduleUnlock.findMany({where:key,select:{moduleId:true}}),
  ]);
  const done = new Set(progress.map(row => row.lessonId));
  const open = new Set(unlocks.map(row => row.moduleId));
  for (const id of earnedModules(course,done)) open.add(id);
  for (const module of course.modules) if (!module.gate || module.gate === 'immediate') open.add(module.id);
  return {done,open};
}
