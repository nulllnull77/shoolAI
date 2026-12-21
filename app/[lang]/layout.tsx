import Link from 'next/link';
import { viewer } from '@/lib/auth';
import { locale, t } from '@/lib/ui';
import { account } from '../actions';
import { LanguageLink } from './language-link';
import Image from 'next/image';
import { BookOpen, Bot, LogIn, LogOut, Menu, ShieldCheck, UserRound } from 'lucide-react';

export default async function Shell({ children, params }: { children: React.ReactNode; params: Promise<{ lang: string }> }) {
  const lang = await locale(params), user = await viewer();
  const links = <>
    {user && ['admin','editor'].includes(user.role) && <Link href={`/${lang}/admin`}><BookOpen size={16} strokeWidth={2}/>{t(lang,'Конструктор','Builder')}</Link>}
    {user?.verified && user.role === 'admin' && <Link href={`/${lang}/admin/ai`}><Bot size={16} strokeWidth={2}/>{t(lang,'Настройки ИИ','AI settings')}</Link>}
    {user?.role === 'reviewer' && <Link href={`/${lang}/reviews`}><ShieldCheck size={16} strokeWidth={2}/>{t(lang,'Проверка','Reviews')}</Link>}
    {user && <Link href={`/${lang}/profile`}><UserRound size={16} strokeWidth={2}/>{t(lang,'Профиль','Profile')}</Link>}
    <LanguageLink lang={lang}/>
    {user ? <form action={account}><input type="hidden" name="lang" value={lang}/><button className="quiet icon-action" name="action" value="logout"><LogOut size={16}/>{t(lang,'Выйти','Sign out')}</button></form> : <Link href={`/${lang}/account`}><LogIn size={16}/>{t(lang,'Войти','Sign in')}</Link>}
  </>;
  return <><header className="shell site-header"><Link className="brand" href={`/${lang}`}><Image src="/assets/LogoBlack48px.svg" width={32} height={32} alt="" priority/><span>NeuroBoost</span><small>UNIVERSITY</small></Link><nav className="header-desktop" aria-label={t(lang,'Основная навигация','Main navigation')}>{links}</nav><details className="header-menu"><summary aria-label={t(lang,'Меню навигации','Navigation menu')}><Menu size={22} aria-hidden="true"/><span>{t(lang,'Меню','Menu')}</span></summary><nav aria-label={t(lang,'Основная навигация','Main navigation')}>{links}</nav></details></header><main className="shell">{children}</main></>;
}
