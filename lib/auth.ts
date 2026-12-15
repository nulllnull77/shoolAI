import { createHash, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { db } from './db';

export const digest = (value: string) => createHash('sha256').update(value).digest('hex');
export const token = () => randomBytes(32).toString('hex');
export const sessionCookie = 'school_session';
export const origin = process.env.APP_ORIGIN || (process.env.NODE_ENV === 'development' ? 'http://127.0.0.1:3000' : '');
export async function viewer() {
  const value = (await cookies()).get(sessionCookie)?.value;
  if (!value) return null;
  const row = await db.session.findUnique({ where: { digest: digest(value) }, include: { user: { select: { id: true, email: true, role: true, verified: true, preferredLanguage: true, timeZone: true, taskReminders: true } } } });
  return row && row.expiresAt > new Date() ? row.user : null;
}
export async function startSession(userId: string) {
  const value = token();
  const expires = new Date(Date.now() + 7 * 86400_000);
  await db.session.create({ data: { digest: digest(value), userId, expiresAt: expires } });
  (await cookies()).set(sessionCookie, value, { httpOnly: true, secure: origin.startsWith('https:'), sameSite: 'lax', path: '/', expires });
}
export async function endSession() {
  const jar = await cookies();
  const value = jar.get(sessionCookie)?.value;
  if (value) await db.session.deleteMany({ where: { digest: digest(value) } });
  jar.delete(sessionCookie);
}
export async function withinLimit(scope: string, subject: string, limit: number, period: number) {
  const key = `${scope}:${Math.floor(Date.now() / period)}:${digest(subject)}`;
  const row = await db.rateBucket.upsert({ where: { key }, create: { key }, update: { count: { increment: 1 } } });
  return row.count <= limit;
}
