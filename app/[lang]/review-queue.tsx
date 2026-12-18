import { gradePractice } from '@/app/actions';
import { aiAvailability, readAiDraft } from '@/lib/ai';
import { getAiSettings, inferenceSettings } from '@/lib/ai-settings';
import { practiceSchema } from '@/lib/course';
import { db } from '@/lib/db';
import { isLateSubmission } from '@/lib/tasks';
import { t, type Lang } from '@/lib/ui';
import { AiGradeForm } from './ai-grade-form';

export async function ReviewQueue({courseId, lang, reviewerId}: {courseId:string;lang:Lang;reviewerId?:string}) {
  const work = await db.$transaction(async tx => {
    if (reviewerId && !await tx.reviewAssignment.findUnique({where:{userId_courseId:{userId:reviewerId,courseId}}})) return null;
    return tx.practiceSubmission.findMany({where:{courseId,passed:null},orderBy:{createdAt:'asc'},take:20});
  });
  if (!work) return null;
  const availability = work.length ? aiAvailability(inferenceSettings(await getAiSettings(), 'grading')) : 'disabled';
  const canDraft = availability === 'provider' || availability === 'mock';
  return <section className="panel stack"><h2>{t(lang,'Работы на проверку','Submissions to review')}</h2>
    {!work.length && <p>{t(lang,'Нет работ на проверку.','No submissions to review.')}</p>}
    {work.map(item=>{const rubric=practiceSchema.parse(item.rubric), draft=readAiDraft(item.aiDraft,rubric.criteria.length); return <article key={item.id} className="panel stack">
        <strong>{rubric.prompt}</strong>{isLateSubmission(rubric.dueDate,item.createdAt) && <small className="tag">{t(lang,'Сдано с опозданием','Submitted late')}</small>}{rubric.expected && <details><summary>{t(lang,'Скрытый эталон для проверяющего','Private expected answer')}</summary><p className="preserve">{rubric.expected}</p></details>}<p className="preserve">{item.text}</p>
      {draft ? <section className="panel stack">
        <strong>{draft.source === 'mock' ? t(lang,'Тестовый черновик ИИ','Mock AI draft') : t(lang,'Черновик ИИ','AI draft')}</strong>
        <small>{t(lang,'Это не итоговая оценка. Проверьте работу и выставьте баллы вручную.','This is not a final grade. Review the work and enter scores yourself.')}</small>
        <ul>{rubric.criteria.map((criterion,i)=><li key={i}>{criterion}: {draft.scores[i]}/2</li>)}</ul>
        <p className="preserve">{draft.comment}</p>
      </section> : canDraft && item.aiDraft === null && <AiGradeForm courseId={courseId} submissionId={item.id} lang={lang}/>}
      <form action={gradePractice} className="stack">
        <input type="hidden" name="lang" value={lang}/><input type="hidden" name="course" value={courseId}/><input type="hidden" name="submission" value={item.id}/>
        {rubric.criteria.map((criterion,i)=><label key={i}>{criterion}<select name="score" defaultValue="" required><option value="" disabled>{t(lang,'Выберите балл','Select a score')}</option><option>0</option><option>1</option><option>2</option></select></label>)}
        <label>{t(lang,'Комментарий к оценке','Feedback')}<textarea name="comment" required maxLength={2000}/></label><button>{t(lang,'Опубликовать оценку','Publish grade')}</button>
      </form>
    </article>;})}
  </section>;
}
