'use server';

import { refresh } from 'next/cache';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { activeGrant, learningState, liveCourse } from '@/lib/access';
import { digest, endSession, origin, sessionCookie, startSession, token, viewer, withinLimit } from '@/lib/auth';
import { checkPassword, hashPassword } from '@/lib/password.mjs';
import { courseSchema, findLesson, identifier, isPublishedContent, matchesAnswer, practiceSchema } from '@/lib/course';
import { completeIfReady } from '@/lib/progress';
import { parseTaskDeadline } from '@/lib/tasks';
import { timeZones } from '@/lib/profile';
import { aiAvailability, aiLimit, draftGrade } from '@/lib/ai';
import { getAiSettings, inferenceSettings } from '@/lib/ai-settings';

const emailSchema = z.email().max(254);
const passwordSchema = z.string().min(12).max(128);
const read = (f: FormData, key: string) => String(f.get(key) ?? '');
const lang = (f: FormData) => read(f, 'lang') === 'en' ? 'en' : 'ru';
const validId = (f: FormData, key: string) => identifier.parse(read(f, key));
const notice = (path: string, key: string): never => redirect(`${path}${path.includes('?') ? '&' : '?'}status=${key}`);

async function mutate() {
  if (!origin || (await headers()).get('origin') !== origin) throw new Error('Invalid request origin');
}
async function requireUser(role?: 'admin' | 'editor') {
  await mutate();
  const user = await viewer();
  if (!user?.verified || (role && user.role !== role && user.role !== 'admin')) throw new Error('Access denied');
  return user;
}
async function sendToken(userId: string, email: string, purpose: 'verify' | 'reset', locale: string) {
  const value = token();
  await db.$transaction([
    db.authToken.deleteMany({ where: { userId, purpose } }),
    db.authToken.create({ data: { digest: digest(value), userId, purpose, expiresAt: new Date(Date.now() + 30 * 60_000) } }),
  ]);
  const link = `${origin}/${locale}/account?purpose=${purpose}&token=${value}`;
  if (process.env.NODE_ENV === 'development' && !process.env.RESEND_API_KEY) {
    console.info(`[local development] ${purpose}: ${link}`);
    return;
  }
  const response = await fetch('https://api.resend.com/emails', { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000), headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: process.env.AUTH_FROM_EMAIL, to: [email], subject: 'schoolAI', text: link }) });
  if (!response.ok) throw new Error('Email delivery failed');
}

export async function account(form: FormData) {
  await mutate();
  const locale = lang(form), path = `/${locale}/account`;
  const action = read(form, 'action'), email = read(form, 'email').trim().toLowerCase();
  const password = read(form, 'password');
  if (action === 'logout') { await endSession(); redirect(`/${locale}`); }
  if (action === 'verify' || action === 'reset') {
    const value = read(form, 'token');
    if (!/^[a-f0-9]{64}$/.test(value) || (action === 'reset' && !passwordSchema.safeParse(password).success)) return notice(path, 'invalid');
    const record = await db.authToken.findUnique({ where: { digest: digest(value) } });
    if (!record || record.purpose !== action || record.expiresAt <= new Date()) return notice(path, 'invalid');
    const hash = action === 'reset' ? await hashPassword(password) : undefined;
    const consumed = await db.$transaction(async tx => {
      if (!(await tx.authToken.deleteMany({ where: { digest: record.digest, expiresAt: { gt: new Date() } } })).count) return false;
      await tx.user.update({ where: { id: record.userId }, data: hash ? { password: hash } : { verified: true } });
      if (hash) await tx.session.deleteMany({ where: { userId: record.userId } });
      return true;
    });
    return notice(path, consumed ? 'ready' : 'invalid');
  }
  if (!emailSchema.safeParse(email).success || !['login','register','forgot'].includes(action)) return notice(path, 'invalid');
  if (action === 'register' && process.env.NODE_ENV === 'production' && (!process.env.RESEND_API_KEY || !process.env.AUTH_FROM_EMAIL)) return notice(path, 'mail-unconfigured');
  if (!(await withinLimit('auth-global', action, 90, 60_000)) || !(await withinLimit('auth', `${action}:${email}`, 5, 15 * 60_000))) return notice(path, 'slow');
  const user = await db.user.findUnique({ where: { email } });
  if (action === 'login') {
    if (password.length > 128 || !(await checkPassword(password, user?.password)) || !user?.verified) return notice(path, 'invalid');
    await startSession(user.id);
    redirect(`/${user.preferredLanguage === 'ru' || user.preferredLanguage === 'en' ? user.preferredLanguage : locale}`);
  }
  if (action === 'register') {
    if (!passwordSchema.safeParse(password).success) return notice(path, 'invalid');
    if (!user) {
      const created = await db.user.upsert({ where: { email }, update: {}, create: { email, password: await hashPassword(password) } });
      if (!created.verified) await sendToken(created.id, email, 'verify', locale);
    } else if (!user.verified && await checkPassword(password, user.password)) await sendToken(user.id, email, 'verify', locale);
  } else if (user?.verified) await sendToken(user.id, email, 'reset', locale);
  return notice(path, 'sent');
}

export async function saveCourse(form: FormData) {
  const user = await requireUser('editor');
  const id = read(form, 'id');
  const path = `/${lang(form)}/admin`;
  const raw = read(form, 'content');
  if (raw.length > 500_000) return notice(path, 'invalid');
  let input: unknown;
  try { input = JSON.parse(raw); } catch { return notice(path, 'invalid'); }
  const result = courseSchema.safeParse(input);
  if (!result.success) return notice(path, 'invalid');
  const content = result.data;
  for (const module of content.modules) for (const lesson of module.lessons) {
    if (lesson.practice) {
      const { prompt, criteria, threshold, expected } = lesson.practice;
      lesson.practice.version = digest(JSON.stringify({ prompt, criteria, threshold, ...(expected ? {expected} : {}) }));
    }
  }
  const publish = read(form, 'action') === 'publish';
  const announce = read(form, 'action') === 'announce';
  if (publish && !isPublishedContent(content)) return notice(path, 'invalid');
  if (publish) content.comingSoon = false;
  if (announce) content.comingSoon = true;
  const assets = content.modules.flatMap(m => m.lessons.flatMap(l => ([['video',l.video],['pdf',l.pdf],['cover',l.cover]] as const).filter(([, key]) => key)));
  if (content.cover && (!id || !await db.mediaAsset.findFirst({where:{id:content.cover,courseId:id,kind:'cover'},select:{id:true}}))) return notice(path,'invalid');
  for (const [kind, key] of assets) {
    if (!id || !await db.mediaAsset.findFirst({ where: { id: key, courseId: id, kind }, select: { id: true } })) return notice(path, 'invalid');
  }
  const row = await db.$transaction(async tx => {
    const data = { draft: content, ...(publish || announce ? { live: content } : {}) };
    const saved = id ? await tx.course.update({ where: { id: identifier.parse(id) }, data }) : await tx.course.create({ data });
    if (publish) await tx.auditEvent.create({ data: { actorId: user.id, action: 'publish', details: { courseId: saved.id } } });
    return saved;
  });
  return notice(`${path}?course=${row.id}`, 'saved');
}

export async function archiveCourse(form: FormData) {
  const user = await requireUser('admin');
  const id = validId(form,'id');
  const path = `/${lang(form)}/admin`;
  await db.$transaction(async tx => {
    await tx.course.update({where:{id},data:{live:Prisma.DbNull}});
    await tx.auditEvent.create({data:{actorId:user.id,action:'archive-course',details:{courseId:id}}});
  });
  return notice(path,'saved');
}

export async function changeAccess(form: FormData) {
  const actor = await requireUser('admin');
  const courseId = validId(form, 'course');
  const path = `/${lang(form)}/admin?course=${courseId}`;
  const reason = read(form, 'reason').trim(), date = read(form, 'expires');
  const expiresAt = date ? new Date(`${date}T23:59:59.999Z`) : null;
  const revoked = read(form, 'action') === 'revoke';
  const course = await liveCourse(courseId);
  const user = await db.user.findUnique({ where: { email: read(form, 'email').trim().toLowerCase() }, select: { id: true } });
  if (!user || !reason || reason.length > 500 || (!revoked && expiresAt && (!Number.isFinite(+expiresAt) || expiresAt <= new Date()))) return notice(path, 'invalid');
  await db.$transaction(async tx => {
    const key = { userId: user.id, courseId, source: 'manual' };
    const where = { userId_courseId_source: key };
    const previous = await tx.accessGrant.findUnique({ where });
    if (revoked) await tx.accessGrant.updateMany({ where: key, data: { revoked: true } });
    else {
      const hadAccess = await activeGrant(user.id,courseId,tx);
      await tx.accessGrant.upsert({ where, create: { ...key, expiresAt }, update: { expiresAt, revoked: false } });
      if (!hadAccess && course) await tx.notification.create({data:{userId:user.id,courseId,kind:'access',label:course.title}});
    }
    await tx.auditEvent.create({ data: { actorId: actor.id, action: revoked ? 'revoke' : 'grant', details: { ...key, reason, previousRevoked: previous?.revoked ?? null, previousExpiry: previous?.expiresAt?.toISOString() ?? null, expiry: (revoked ? previous?.expiresAt : expiresAt)?.toISOString() ?? null } } });
  });
  return notice(path, 'saved');
}

export async function changeModuleAccess(form: FormData) {
  const actor = await requireUser('admin');
  const courseId = validId(form,'course'), moduleId = validId(form,'module');
  const path = `/${lang(form)}/admin?course=${courseId}`;
  const reason = read(form,'reason').trim(), action = read(form,'action');
  const course = await liveCourse(courseId);
  const user = await db.user.findUnique({where:{email:read(form,'email').trim().toLowerCase()},select:{id:true}});
  const module = course?.modules.find(item=>item.id===moduleId);
  if (!user || !course || !module || !reason || reason.length > 500 || !['unlock','remove'].includes(action)) return notice(path,'invalid');
  const key = {userId:user.id,courseId,moduleId,source:'manual'};
  await db.$transaction(async tx => {
    if (action === 'remove') await tx.moduleUnlock.deleteMany({where:key});
    else {
      const state = await learningState(user.id,courseId,course,tx);
      await tx.moduleUnlock.upsert({where:{userId_courseId_moduleId_source:key},create:key,update:{}});
      if (state && !state.open.has(module.id)) await tx.notification.create({data:{userId:user.id,courseId,kind:'module',label:module.title,lessonId:module.lessons[0]?.id}});
    }
    await tx.auditEvent.create({data:{actorId:actor.id,action:`module-${action}`,details:{...key,reason}}});
  });
  return notice(path,'saved');
}

export async function learn(form: FormData) {
  const user = await requireUser();
  const id = validId(form,'course');
  const path = `/${lang(form)}/courses/${id}`;
  const course = await liveCourse(id);
  if (!course) return notice(path, 'invalid');
  if (read(form,'action') === 'enroll' && course.mode === 'open') {
    const key = { userId: user.id, courseId: id, source: 'free' };
    await db.accessGrant.upsert({ where: { userId_courseId_source: key }, create: key, update: {} });
    redirect(path);
  }
  const lesson = findLesson(course, read(form,'lesson'));
  const module = course.modules.find(m => m.lessons.some(l => l.id === lesson?.id));
  if (!lesson || !module || !(await learningState(user.id,id,course))?.open.has(module.id)) return notice(path,'invalid');
  const lessonPath = `${path}?lesson=${lesson.id}`;
  const key = { userId: user.id, courseId: id, lessonId: lesson.id };
  if (!lesson.quiz) {
    if (lesson.practice) return notice(lessonPath,'invalid');
    await db.$transaction(tx => completeIfReady(tx,key,lesson,course));
    return notice(lessonPath,'passed');
  }
  const quiz = lesson.quiz, requestId = validId(form,'request');
  const selected = form.getAll('choice').map(Number);
  if (read(form,'version') !== quiz.version || !selected.length || selected.some(i => !Number.isInteger(i) || i < 0 || i >= quiz.options.length)) return notice(lessonPath,'invalid');
  const status = await db.$transaction(async tx => {
    const previous = await tx.attempt.findUnique({ where: { userId_courseId_lessonId_requestId: { ...key, requestId } } });
    if (previous) return previous.passed ? (await completeIfReady(tx,key,lesson,course) ? 'passed' : 'quizPassed') : 'retry';
    if (await tx.attempt.count({ where: { ...key, version: quiz.version } }) >= 3) return 'limit';
    const passed = matchesAnswer(quiz.correct, selected);
    await tx.attempt.create({ data: { ...key, requestId, version: quiz.version, answer: selected, passed } });
    return passed ? (await completeIfReady(tx,key,lesson,course) ? 'passed' : 'quizPassed') : 'retry';
  });
  return notice(lessonPath,status);
}

export async function savePractice(form: FormData) {
  const user = await requireUser();
  const courseId = validId(form,'course'), lessonId = validId(form,'lesson');
  const path = `/${lang(form)}/courses/${courseId}?lesson=${lessonId}`;
  const course = await liveCourse(courseId);
  const practice = course && findLesson(course, lessonId)?.practice;
  const text = read(form,'text');
  const submit = read(form,'action') === 'submit';
  const module = course?.modules.find(m=>m.lessons.some(l=>l.id===lessonId));
  if (!course || !module || !practice || practice.version !== read(form,'version') || text.length > 10000 || (submit && !text.trim()) || !(await learningState(user.id,courseId,course))?.open.has(module.id)) return notice(path,'invalid');
  const key = { userId: user.id, courseId, lessonId };
  const versioned = { ...key, version: practice.version };
  const requestId = validId(form,'request');
  const status = await db.$transaction(async tx => {
    if (!submit) {
      await tx.practiceDraft.upsert({ where: { userId_courseId_lessonId_version: versioned }, create: { ...versioned, text }, update: { text } });
      return 'draft';
    }
    if (await tx.practiceSubmission.findUnique({ where: { userId_courseId_lessonId_requestId: { ...key, requestId } } })) return 'submitted';
    const attempts = await tx.practiceSubmission.findMany({ where: versioned, select: { passed: true }, take: 3 });
    if (attempts.some(a => a.passed !== false) || attempts.length >= 3) return 'practiceBlocked';
    await tx.practiceSubmission.create({ data: { ...versioned, requestId, rubric: practice, text: text.trim() } });
    await tx.practiceDraft.deleteMany({ where: versioned });
    return 'submitted';
  });
  if (submit && status === 'submitted') {
    const item = await db.practiceSubmission.findUnique({where:{userId_courseId_lessonId_requestId:{...key,requestId}}});
    const config = inferenceSettings(await getAiSettings(),'grading');
    if (item && item.passed === null && item.aiDraft === null && aiAvailability(config) === 'provider' && await withinLimit('auto-grade-day',user.id,aiLimit(process.env.AI_DAILY_GRADES,20),86400_000) && await withinLimit('ai-grade-global','all',aiLimit(process.env.AI_GLOBAL_DAILY_GRADES,100),86400_000)) {
      try {
        const draft = await draftGrade(config,{prompt:practice.prompt,criteria:practice.criteria,text:item.text,expected:practice.expected},lang(form));
        await db.practiceSubmission.updateMany({where:{id:item.id,passed:null,aiDraft:{equals:Prisma.DbNull}},data:{aiDraft:draft}});
      } catch { /* Submission stays available for manual review. */ }
    }
  }
  return notice(path,status);
}

export async function changeReviewer(form: FormData) {
  const actor = await requireUser('admin');
  const courseId = validId(form,'course');
  const path = `/${lang(form)}/admin?course=${courseId}`;
  const email = read(form,'email').trim().toLowerCase(), action = read(form,'action');
  if (!emailSchema.safeParse(email).success || !['assign','remove'].includes(action)) return notice(path,'invalid');
  const ok = await db.$transaction(async tx => {
    const user = await tx.user.findUnique({where:{email},select:{id:true,verified:true,role:true}});
    if (!user?.verified || !['student','reviewer'].includes(user.role) || !await tx.course.findUnique({where:{id:courseId},select:{id:true}})) return false;
    const key = {userId:user.id,courseId};
    const where = {userId_courseId:key};
    if (action === 'remove') {
      if (!(await tx.reviewAssignment.deleteMany({where:key})).count) return false;
    } else {
      if (user.role === 'student') {
        await tx.user.update({where:{id:user.id},data:{role:'reviewer'}});
        await tx.session.deleteMany({where:{userId:user.id}});
      }
      if (await tx.reviewAssignment.findUnique({where})) return true;
      await tx.reviewAssignment.create({data:key});
    }
    await tx.auditEvent.create({data:{actorId:actor.id,action:`reviewer-${action}`,details:key}});
    return true;
  });
  return notice(path,ok ? 'saved' : 'invalid');
}

export async function gradePractice(form: FormData) {
  const actor = await requireUser();
  if (actor.role !== 'admin' && actor.role !== 'reviewer') throw new Error('Access denied');
  const courseId = validId(form,'course'), id = validId(form,'submission');
  const path = `/${lang(form)}/${actor.role === 'admin' ? 'admin' : 'reviews'}?course=${courseId}`;
  const comment = read(form,'comment').trim();
  if (!comment || comment.length > 2000) return notice(path,'invalid');
  const course = await liveCourse(courseId);
  const ok = await db.$transaction(async tx => {
    if (actor.role === 'reviewer' && !await tx.reviewAssignment.findUnique({where:{userId_courseId:{userId:actor.id,courseId}},select:{userId:true}})) return false;
    const work = await tx.practiceSubmission.findFirst({ where: { id, courseId, passed: null } });
    if (!work) return false;
    const rubric = practiceSchema.parse(work.rubric);
    const raw = form.getAll('score');
    if (raw.length !== rubric.criteria.length || raw.some(value => typeof value !== 'string' || !/^[012]$/.test(value))) return false;
    const scores = raw.map(Number);
    const passed = scores.reduce((sum,n) => sum+n,0) >= rubric.threshold;
    if (!(await tx.practiceSubmission.updateMany({ where: { id, passed: null }, data: { scores, comment, passed } })).count) return false;
    await tx.auditEvent.create({ data: { actorId: actor.id, action: 'grade-practice', details: { submissionId: id, courseId, passed } } });
    const lesson = course && findLesson(course, work.lessonId);
    await tx.notification.create({data:{userId:work.userId,courseId,kind:'grade',label:lesson?.title ?? rubric.prompt.slice(0,120),lessonId:work.lessonId}});
    if (course && passed && lesson?.practice?.version === work.version) await completeIfReady(tx,{ userId: work.userId, courseId, lessonId: work.lessonId },lesson,course);
    return true;
  });
  return notice(path,ok ? 'saved' : 'invalid');
}

export async function changeTask(form: FormData) {
  const user = await requireUser();
  const path = `/${lang(form)}`;
  const finish = (status: string): never => redirect(`${path}?task=${status}#personal-tasks`);
  const action = read(form,'action');
  if (action === 'create') {
    const title = read(form,'title').trim(), notes = read(form,'notes').trim();
    const dueAt = parseTaskDeadline(read(form,'due'));
    if (!title || title.length > 120 || notes.length > 1500 || dueAt === undefined) return finish('invalid');
    if (!await withinLimit('personal-task-create', user.id, 30, 86_400_000)) return finish('limit');
    await db.personalTask.create({data:{userId:user.id,title,notes,dueAt}});
    return finish('saved');
  }
  const id = identifier.safeParse(read(form,'id'));
  if (!id.success) return finish('invalid');
  const where = {id:id.data,userId:user.id};
  if (action === 'delete') {
    return finish((await db.personalTask.deleteMany({where})).count ? 'saved' : 'invalid');
  }
  if (action === 'complete' || action === 'reopen') {
    return finish((await db.personalTask.updateMany({where,data:{completedAt:action === 'complete' ? new Date() : null}})).count ? 'saved' : 'invalid');
  }
  if (action === 'reschedule') {
    const dueAt = parseTaskDeadline(read(form,'due'));
    if (dueAt === undefined) return finish('invalid');
    return finish((await db.personalTask.updateMany({where,data:{dueAt}})).count ? 'saved' : 'invalid');
  }
  return finish('invalid');
}

export async function readNotifications(form: FormData) {
  const user = await requireUser();
  const id = read(form,'id');
  const all = read(form,'action') === 'all';
  if (!all && !identifier.safeParse(id).success) return;
  await db.notification.updateMany({where:{userId:user.id,readAt:null,...(all ? {} : {id})},data:{readAt:new Date()}});
  refresh();
}

export async function updateProfile(form: FormData) {
  const user = await requireUser();
  const path = `/${lang(form)}/profile`;
  if (read(form,'action') === 'logout-all') {
    await db.session.deleteMany({where:{userId:user.id}});
    (await cookies()).delete(sessionCookie);
    redirect(`/${lang(form)}/account?status=signed-out`);
  }
  const preferredLanguage = read(form,'language'), timeZone = read(form,'timeZone');
  if ((preferredLanguage !== 'ru' && preferredLanguage !== 'en') || !timeZones.includes(timeZone)) return notice(path,'invalid');
  await db.user.update({where:{id:user.id},data:{preferredLanguage,timeZone,taskReminders:read(form,'taskReminders') === 'on'}});
  return notice(`/${preferredLanguage}/profile`,'saved');
}
