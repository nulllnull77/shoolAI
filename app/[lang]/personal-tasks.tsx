import { changeTask } from '@/app/actions';
import { db } from '@/lib/db';
import { taskReminder } from '@/lib/tasks';
import { t, type Lang } from '@/lib/ui';

export async function PersonalTasks({userId,lang,status,timeZone,remindersEnabled}: {userId:string;lang:Lang;status?:string;timeZone:string;remindersEnabled:boolean}) {
  const tasks = await db.personalTask.findMany({where:{userId}});
  tasks.sort((a,b) => Number(Boolean(a.completedAt)) - Number(Boolean(b.completedAt)) || (a.dueAt?.getTime() ?? Infinity) - (b.dueAt?.getTime() ?? Infinity) || +b.createdAt - +a.createdAt);
  const now = new Date();
  const reminders = remindersEnabled ? tasks.flatMap(task => {
    const kind = taskReminder(task,now);
    return kind ? [{task,kind}] : [];
  }) : [];
  const say = (ru:string,en:string) => t(lang,ru,en);
  const dueLabel = say('Срок (до конца дня UTC)','Due date (end of day UTC)');
  const locale = lang === 'ru' ? 'ru-RU' : 'en-GB';
  const field = <input type="hidden" name="lang" value={lang}/>;
  const feedback = status === 'saved' ? say('Задача обновлена.','Task updated.') : status === 'invalid' ? say('Не удалось сохранить изменения.','Changes could not be saved.') : status === 'limit' ? say('Дневной лимит новых задач исчерпан.','Daily limit for new tasks reached.') : null;
  return <section id="personal-tasks" className="stack">
    <h2>{say('Личные задачи','Personal tasks')}</h2>
    {feedback && <p className="status" role="status">{feedback}</p>}
    {reminders.length > 0 && <aside className="panel" aria-label={say('Напоминания о задачах','Task reminders')}>
      <h3>{say('Напоминания','Reminders')}</h3><ul>{reminders.map(({task,kind}) => <li key={task.id}><a href={`#task-${task.id}`}>{task.title}</a> · {kind === 'overdue' ? say('Просрочено','Overdue') : say('Срок в ближайшие 24 часа','Due within 24 hours')}</li>)}</ul>
    </aside>}
    <form action={changeTask} className="panel stack">
      {field}<label>{say('Название задачи','Task title')}<input name="title" required maxLength={120}/></label>
      <label>{say('Заметка','Notes')}<textarea name="notes" maxLength={1500}/></label>
      <label>{dueLabel}<input type="date" name="due"/></label>
      <div><button name="action" value="create">{say('Добавить задачу','Add task')}</button></div>
    </form>
    {tasks.map(task => <article id={`task-${task.id}`} className="panel" key={task.id}>
      <span className="tag">{task.completedAt ? say('Выполнено','Completed') : say('В работе','Open')}</span>
      <h3>{task.title}</h3>{task.notes && <p className="preserve">{task.notes}</p>}
      {task.dueAt && <p><time dateTime={task.dueAt.toISOString()}>{task.dueAt.toLocaleString(locale,{timeZone,dateStyle:'medium',timeStyle:'short'})}</time> · {timeZone}</p>}
      <form action={changeTask} className="stack">{field}<input type="hidden" name="id" value={task.id}/>
        <label>{dueLabel}<input type="date" name="due" defaultValue={task.dueAt?.toISOString().slice(0,10)}/></label>
        <div className="row"><button className="secondary" name="action" value="reschedule">{say('Обновить срок','Update due date')}</button><button name="action" value={task.completedAt ? 'reopen' : 'complete'}>{task.completedAt ? say('Вернуть в работу','Reopen task') : say('Завершить задачу','Complete task')}</button><button className="quiet" name="action" value="delete">{say('Удалить задачу','Delete task')}</button></div>
      </form>
    </article>)}
    {!tasks.length && <p>{say('Личных задач пока нет.','No personal tasks yet.')}</p>}
  </section>;
}
