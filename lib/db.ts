import { PrismaClient } from '@prisma/client';

const globalDb = globalThis as typeof globalThis & { schoolDb?: PrismaClient };
export const db = globalDb.schoolDb ?? new PrismaClient({ datasourceUrl: process.env.DATABASE_URL || 'file:./schoolai.db' });
if (process.env.NODE_ENV !== 'production') globalDb.schoolDb = db;
