import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../lib/password.mjs';

const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD;
if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password || password.length < 12 || password.length > 128) {
  throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD (12-128 characters).');
}
const db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL || 'file:./schoolai.db' });
try {
  await db.user.create({ data: { email, password: await hashPassword(password), role: 'admin', verified: true } });
  console.log(`Created administrator: ${email}`);
} finally {
  await db.$disconnect();
}
