import { account } from '../../actions';
import { locale, t } from '@/lib/ui';

export default async function Account({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const lang = await locale(params), { status, purpose, token } = await searchParams;
  const flow = (purpose === 'reset' || purpose === 'verify') && typeof token === 'string';
  const messages: Record<string,string> = { invalid: t(lang,'Не удалось выполнить действие. Проверьте данные и подтверждение почты.','Action failed. Check your details and email verification.'), sent: t(lang,'Если запрос применим, вы получите письмо.','If applicable, you will receive an email.'), ready: t(lang,'Готово. Теперь можно войти.','You can now sign in.'), slow: t(lang,'Слишком много попыток. Повторите позже.','Too many attempts. Try again later.') };
  messages['signed-out'] = t(lang,'Все сессии завершены.','All sessions ended.');
  return <section className="narrow panel"><h1>{t(lang,'Ваш аккаунт','Your account')}</h1>{status && messages[status] && <p role="status" className="status">{messages[status]}</p>}
    <form action={account} className="stack"><input type="hidden" name="lang" value={lang}/>{flow ? <><input type="hidden" name="token" value={token}/>{purpose === 'reset' && <label>{t(lang,'Новый пароль','New password')}<input name="password" type="password" required minLength={12} maxLength={128} autoComplete="new-password"/></label>}<button name="action" value={purpose}>{purpose === 'verify' ? t(lang,'Подтвердить почту','Verify email') : t(lang,'Сменить пароль','Change password')}</button></> : <><label>Email<input type="email" name="email" autoComplete="email" required maxLength={254}/></label><label>{t(lang,'Пароль (от 12 символов для регистрации)','Password (12+ characters for registration)')}<input type="password" name="password" autoComplete="current-password" maxLength={128}/></label><div className="row"><button name="action" value="login">{t(lang,'Войти','Sign in')}</button><button className="secondary" name="action" value="register">{t(lang,'Регистрация','Register')}</button><button className="quiet" name="action" value="forgot">{t(lang,'Сбросить пароль','Reset password')}</button></div></>}</form>
  </section>;
}
