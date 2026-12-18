import { learningState, liveCourse } from '@/lib/access';
import { origin, viewer } from '@/lib/auth';
import { courseSchema, identifier } from '@/lib/course';
import { db } from '@/lib/db';
import sharp from 'sharp';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

type Context = { params: Promise<{ id: string }> };
const noCache = { 'Cache-Control': 'private, no-store' };
const missing = () => new Response(null, { status: 404, headers: noCache });
const maxSize = 16 * 1024 * 1024;
const externalMedia = process.env.MEDIA_DIR ? path.resolve(process.env.MEDIA_DIR) : '';
const safeKey = (id: string) => identifier.parse(id);
const mediaPath = (id: string) => path.join(externalMedia, safeKey(id));
async function readMedia(id: string) {
  if (externalMedia) {
    const file = await readFile(mediaPath(id)).catch(()=>null);
    if (file) return file;
  }
  return (await db.mediaAsset.findUnique({where:{id},select:{contents:true}}))?.contents ?? null;
}

export async function POST(request: Request, { params }: Context) {
  const user = await viewer();
  if (!origin || request.headers.get('origin') !== origin || !user?.verified || !['admin','editor'].includes(user.role)) return missing();
  const { id } = await params;
  if (!identifier.safeParse(id).success || !await db.course.findUnique({ where: { id }, select: { id: true } })) return missing();
  const size = Number(request.headers.get('content-length'));
  if (!Number.isSafeInteger(size) || size <= 0 || size > maxSize + 4096) return new Response(null, { status: 413 });
  let form: FormData;
  try { form = await request.formData(); } catch { return new Response(null, { status: 400 }); }
  const file = form.get('file'), kind = form.get('kind');
  if (!(file instanceof File) || file.size > maxSize || (kind !== 'pdf' && kind !== 'video' && kind !== 'cover')) return new Response(null, { status: 400 });
  let bytes = Buffer.from(await file.arrayBuffer());
  if (kind === 'cover') {
    if (file.size > 5 * 1024 * 1024) return new Response(null,{status:413});
    try {
      const image = sharp(bytes,{limitInputPixels:1440*1024});
      const meta = await image.metadata();
      if (!['jpeg','png','webp'].includes(meta.format ?? '') || meta.autoOrient.width !== 1440 || meta.autoOrient.height !== 1024 || (meta.pages ?? 1) > 1) return new Response(null,{status:422});
      bytes = Buffer.from(await image.autoOrient().webp({quality:88}).toBuffer());
    } catch { return new Response(null,{status:422}); }
  }
  const valid = kind === 'cover' || (kind === 'pdf' ? file.type === 'application/pdf' && bytes.subarray(0, 5).toString() === '%PDF-' : file.type === 'video/mp4' && bytes.subarray(4, 8).toString() === 'ftyp');
  if (!valid) return new Response(null, { status: 415 });
  const asset = await db.mediaAsset.create({ data: { courseId: id, kind, contents: externalMedia ? Buffer.alloc(0) : bytes }, select: { id: true } });
  if (externalMedia) {
    try { await mkdir(externalMedia,{recursive:true,mode:0o750}); await writeFile(mediaPath(asset.id),bytes,{flag:'wx',mode:0o640}); }
    catch { await db.mediaAsset.delete({where:{id:asset.id}}); return new Response(null,{status:500}); }
  }
  return Response.json(asset, { status: 201, headers: noCache });
}

export async function GET(request: Request, { params }: Context) {
  const { id } = await params, user = await viewer();
  if (!identifier.safeParse(id).success) return missing();
  const meta = await db.mediaAsset.findUnique({ where: { id }, select: { courseId: true, kind: true } });
  if (!meta) return missing();
  const staff = user?.verified && ['admin','editor'].includes(user.role);
  if (meta.kind === 'cover') {
    if (!staff) {
      const row = await db.course.findUnique({where:{id:meta.courseId},select:{live:true}});
      const published = courseSchema.safeParse(row?.live);
      if (!published.success || (published.data.cover !== id && !published.data.modules.some(module=>module.lessons.some(lesson=>lesson.cover===id)))) return missing();
    }
    const asset = await readMedia(id);
    return asset ? new Response(asset,{headers:{...noCache,'Content-Type':'image/webp'}}) : missing();
  }
  if (!user?.verified) return missing();
  if (!staff) {
    const course = await liveCourse(meta.courseId);
    const state = course && await learningState(user.id, meta.courseId, course);
    if (!state || !course?.modules.some(m => state.open.has(m.id) && m.lessons.some(l => l.video === id || l.pdf === id))) return missing();
  }
  const contents = await readMedia(id);
  if (!contents) return missing();
  const bytes = contents, size = bytes.length;
  const headers: Record<string,string> = { ...noCache, 'Content-Type': meta.kind === 'video' ? 'video/mp4' : 'application/pdf', 'Accept-Ranges': 'bytes', 'Content-Disposition': meta.kind === 'pdf' ? 'attachment; filename="lesson.pdf"' : 'inline' };
  const range = request.headers.get('range');
  if (!range) return new Response(bytes, { headers: { ...headers, 'Content-Length': String(size) } });
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  const start = match?.[1] ? Number(match[1]) : Math.max(0, size - Number(match?.[2]));
  const end = match?.[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  if (!match || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || end >= size) return new Response(null, { status: 416, headers: { ...noCache, 'Content-Range': `bytes */${size}` } });
  return new Response(bytes.slice(start, end + 1), { status: 206, headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1) } });
}
