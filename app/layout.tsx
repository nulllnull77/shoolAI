import './style.css';
import './theme.css';
import type { Metadata } from 'next';
import { headers } from 'next/headers';

export const metadata: Metadata = { title: 'NeuroBoost University', description: 'Practical AI school' };

export default async function Layout({ children }: { children: React.ReactNode }) {
  const lang = (await headers()).get('x-school-language') === 'en' ? 'en' : 'ru';
  return <html lang={lang}><body>{children}</body></html>;
}
