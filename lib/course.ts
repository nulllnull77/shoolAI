import { z } from 'zod';

export const identifier = z.string().regex(/^[a-zA-Z0-9-]{8,64}$/);
const title = z.string().trim().min(1).max(120);
export const quizSchema = z.object({
  version: identifier,
  question: z.string().trim().min(1).max(500),
  options: z.array(title).min(2).max(8),
  correct: z.array(z.number().int().min(0)).min(1).max(8),
}).refine(q => new Set(q.correct).size === q.correct.length && q.correct.every(i => i < q.options.length));
export const practiceSchema = z.object({
  version: identifier,
  prompt: z.string().trim().min(1).max(5000),
  expected: z.string().trim().max(5000).optional(),
  criteria: z.array(title).min(1).max(5),
  threshold: z.number().int().min(1).max(10),
  dueDate: z.iso.date().optional(),
}).refine(p => p.threshold <= p.criteria.length * 2);
export const lessonSchema = z.object({
  id: identifier, title, description: z.string().max(500).optional(), outcome: z.string().max(300).optional(), cover: identifier.optional(), body: z.string().max(20000),
  video: identifier.optional(), pdf: identifier.optional(), chat: z.boolean(), quiz: quizSchema.optional(),
  practice: practiceSchema.optional(),
});
export const courseSchema = z.object({
  cover: identifier.optional(),
  comingSoon: z.boolean().optional(),
  title, description: z.string().max(2000), language: z.enum(['ru','en']), mode: z.enum(['manual','open']),
  modules: z.array(z.object({ id: identifier, title, gate: z.enum(['immediate','previous','manual']).optional(), lessons: z.array(lessonSchema).max(40) })).max(20),
}).superRefine((course, ctx) => {
  const ids = course.modules.flatMap(m => [m.id, ...m.lessons.map(l => l.id)]);
  if (new Set(ids).size !== ids.length) ctx.addIssue({ code: 'custom', message: 'Duplicate module or lesson IDs' });
});

export type CourseContent = z.infer<typeof courseSchema>;
export type Lesson = z.infer<typeof lessonSchema>;

export function findLesson(course: CourseContent, id?: string) {
  return course.modules.flatMap(m => m.lessons).find(l => l.id === id);
}

export function isPublishedContent(course: CourseContent) {
  return course.modules.length > 0 && course.modules[0].gate !== 'previous' && course.modules.every(m => m.lessons.length > 0 && m.lessons.every(l => l.body.trim() || l.video || l.pdf || l.quiz || l.practice));
}

export function earnedModules(course: CourseContent, done: ReadonlySet<string>) {
  return course.modules.filter((module, index) => {
    const previous = course.modules[index - 1];
    return module.gate === 'previous' && previous?.lessons.length && previous.lessons.every(lesson => done.has(lesson.id));
  }).map(module => module.id);
}

export function matchesAnswer(expected: number[], selected: number[]) {
  return expected.length === selected.length && new Set(selected).size === selected.length && expected.every(i => selected.includes(i));
}
