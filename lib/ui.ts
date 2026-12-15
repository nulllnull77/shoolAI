import { notFound } from 'next/navigation';

export async function locale(params: Promise<{ lang: string }>) {
  const { lang } = await params;
  if (lang !== 'ru' && lang !== 'en') notFound();
  return lang;
}

export type Lang = Awaited<ReturnType<typeof locale>>;
export const t = (lang: Lang, ru: string, en: string) => lang === 'ru' ? ru : en;
