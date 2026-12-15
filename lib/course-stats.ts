type Lesson = { id: string; quiz?: {version: string}; practice?: {version: string} };
type Result = { userId: string; lessonId: string; version: string; passed: boolean };

export function courseStats(input: {
  learners: readonly string[];
  lessons: readonly Lesson[];
  progress: readonly {userId: string; lessonId: string}[];
  quizzes: readonly Result[];
  practice: readonly (Result & { scores: unknown; rubric: unknown })[];
}) {
  const learners = new Set(input.learners);
  const lessons = new Map(input.lessons.map(lesson => [lesson.id, lesson]));
  const completed = new Map<string, Set<string>>();
  for (const entry of input.progress) {
    if (!learners.has(entry.userId) || !lessons.has(entry.lessonId)) continue;
    const done = completed.get(entry.userId) ?? new Set<string>();
    done.add(entry.lessonId);
    completed.set(entry.userId, done);
  }
  const best = new Map<string, number>();
  function add(kind: 'quiz' | 'practice', result: Result, score: number) {
    if (!learners.has(result.userId) || lessons.get(result.lessonId)?.[kind]?.version !== result.version) return;
    const key = JSON.stringify([kind, result.userId, result.lessonId]);
    best.set(key, Math.max(best.get(key) ?? 0, score));
  }
  for (const result of input.quizzes) add('quiz', result, result.passed ? 1 : 0);
  for (const result of input.practice) {
    const { scores, rubric } = result;
    const criteria = rubric && typeof rubric === 'object' && 'criteria' in rubric ? rubric.criteria : null;
    if (!Array.isArray(criteria) || !criteria.length || !Array.isArray(scores) || scores.length !== criteria.length || !scores.every(n => Number.isInteger(n) && n >= 0 && n <= 2)) continue;
    add('practice', result, scores.reduce((sum, n) => sum + n, 0) / (criteria.length * 2));
  }
  return {
    active: learners.size,
    completed: lessons.size ? [...completed.values()].filter(done => done.size === lessons.size).length : 0,
    average: best.size ? [...best.values()].reduce((sum, n) => sum + n, 0) / best.size : null,
  };
}
