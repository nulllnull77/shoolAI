import Link from 'next/link';
import { viewer } from '@/lib/auth';
import { locale, t } from '@/lib/ui';
import { account } from '../actions';
import { LanguageLink } from './language-link';

export default async function Shell({ children, params }: { children: React.ReactNode; params: Promise<{ lang: string }> }) {
  const lang = await locale(params), user = await viewer();
  return <><header className="shell"><Link className="brand" href={`/${lang}`}><span>ai</span> schoolAI</Link><nav>
    {user && ['admin','editor'].includes(user.role) && <Link href={`/${lang}/admin`}>{t(lang,'Конструктор','Builder')}</Link>}
    {user?.verified && user.role === 'admin' && <Link href={`/${lang}/admin/ai`}>{t(lang,'Настройки ИИ','AI settings')}</Link>}
    {user?.role === 'reviewer' && <Link href={`/${lang}/reviews`}>{t(lang,'Проверка','Reviews')}</Link>}
    {user && <Link href={`/${lang}/profile`}>{t(lang,'Профиль','Profile')}</Link>}
    <LanguageLink lang={lang}/>
    {user ? <form action={account}><input type="hidden" name="lang" value={lang}/><button className="quiet" name="action" value="logout">{t(lang,'Выйти','Sign out')}</button></form> : <Link href={`/${lang}/account`}>{t(lang,'Войти','Sign in')}</Link>}
  </nav></header><main className="shell">{children}</main></>;
}
