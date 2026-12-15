'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { Lang } from '@/lib/ui';

export function LanguageLink({ lang }: { lang: Lang }) {
  const path = usePathname();
  const other = lang === 'ru' ? 'en' : 'ru';
  return <Link href={path.replace(/^\/(ru|en)/, `/${other}`)} onClick={event => {
    if (location.search && !location.pathname.endsWith('/account')) {
      event.preventDefault();
      location.assign(path.replace(/^\/(ru|en)/, `/${other}`) + location.search);
    }
  }} hrefLang={other}>{other.toUpperCase()}</Link>;
}
