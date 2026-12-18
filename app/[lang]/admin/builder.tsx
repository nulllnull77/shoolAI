'use client';

import { useState } from 'react';
import { saveCourse } from '@/app/actions';
import type { CourseContent, Lesson } from '@/lib/course';
import type { Lang } from '@/lib/ui';

export function Builder({ id, initial, lang }: {id?:string;initial?:CourseContent;lang:Lang}) {
  const [course, setCourse] = useState<CourseContent>(initial ?? {title:'',description:'',language:lang,mode:'manual',modules:[]});
  const [uploads, setUploads] = useState(0);
  const [error, setError] = useState(false);
  const say = (ru:string,en:string) => lang === 'ru' ? ru : en;
  function updateModule(mid: string, change: Partial<CourseContent['modules'][number]>) {
    setCourse(c => ({...c, modules:c.modules.map(m => m.id === mid ? {...m,...change} : m)}));
  }
  function updateLesson(mid: string, lid: string, change: Partial<Lesson>) {
    setCourse(c => ({...c, modules:c.modules.map(m => m.id === mid ? {...m, lessons:m.lessons.map(l => l.id === lid ? {...l,...change} : l)} : m)}));
  }
  async function upload(mid:string,lid:string,kind:'video'|'pdf'|'cover',file?:File) {
    if (!id || !file) return;
    setError(false); setUploads(n => n+1);
    try {
      const form = new FormData(); form.set('file',file); form.set('kind',kind);
      const response = await fetch(`/api/media/${id}`,{method:'POST',body:form});
      if (!response.ok) throw new Error();
      const asset: { id:string } = await response.json();
      if (kind === 'cover' && !mid) setCourse(c=>({...c,cover:asset.id}));
      else updateLesson(mid,lid,{[kind]:asset.id});
    } catch { setError(true); } finally { setUploads(n=>n-1); }
  }
  return <form action={saveCourse} className="panel stack"><input type="hidden" name="lang" value={lang}/><input type="hidden" name="id" value={id ?? ''}/><input type="hidden" name="content" value={JSON.stringify(course)}/>
    <label>{say('Название курса','Course title')}<input required maxLength={120} value={course.title} onChange={e=>setCourse({...course,title:e.target.value})}/></label>
    <fieldset className="stack"><legend>{say('Обложка в каталоге','Catalog cover')}</legend>
      {course.cover && <img className="builder-cover" src={`/api/media/${course.cover}`} width={1440} height={1024} alt=""/>}
      {id ? <label>{say('Загрузить обложку','Upload cover')} · 1440 × 1024 px · JPEG / PNG / WebP · 5 MB<input type="file" accept="image/jpeg,image/png,image/webp" disabled={uploads>0} onChange={e=>void upload('','','cover',e.target.files?.[0])}/></label> : <small>{say('Сначала сохраните черновик курса.','Save a course draft first.')}</small>}
      {course.cover && <div><button type="button" className="quiet" onClick={()=>setCourse(c=>({...c,cover:undefined}))}>{say('Убрать обложку','Remove cover')}</button></div>}
      <small>{say('Новая обложка появится в каталоге после публикации.','The new cover appears in the catalog after publication.')}</small>
    </fieldset>
    <label>{say('Описание','Description')}<textarea maxLength={2000} value={course.description} onChange={e=>setCourse({...course,description:e.target.value})}/></label>
    <label>{say('Язык материалов','Content language')}<select value={course.language} onChange={e=>setCourse({...course,language:e.target.value === 'en'?'en':'ru'})}><option value="ru">Русский</option><option value="en">English</option></select></label>
    <label>{say('Режим записи','Enrollment')}<select value={course.mode} onChange={e=>setCourse({...course,mode:e.target.value === 'open'?'open':'manual'})}><option value="manual">{say('По назначению','By assignment')}</option><option value="open">{say('Открытая запись','Open enrollment')}</option></select></label>
    {course.modules.map((m, mi)=><fieldset className="stack" key={m.id}><legend>{say('Модуль','Module')} {mi+1}</legend>
      <label>{say('Название модуля','Module title')}<input required value={m.title} maxLength={120} onChange={e=>updateModule(m.id,{title:e.target.value})}/></label>
      <label>{say('Условие доступа','Module access')}<select value={m.gate ?? 'immediate'} onChange={e=>updateModule(m.id,{gate:e.target.value as 'immediate'|'previous'|'manual'})}>
        <option value="immediate">{say('Открыт сразу','Open immediately')}</option>
        <option value="previous" disabled={mi===0}>{say('После предыдущего модуля','After previous module')}</option>
        <option value="manual">{say('Вручную администратором','Manually by administrator')}</option>
      </select></label>
      {mi>0 && <button type="button" className="secondary" onClick={()=>setCourse(c=>{const modules=[...c.modules];[modules[mi-1],modules[mi]]=[modules[mi],modules[mi-1]];return {...c,modules};})}>{say('Модуль выше','Move module up')}</button>}
      {m.lessons.map((l,li)=><fieldset className="stack" key={l.id}><legend>{say('Урок','Lesson')} {li+1}</legend>
        <label>{say('Название урока','Lesson title')}<input required maxLength={120} value={l.title} onChange={e=>updateLesson(m.id,l.id,{title:e.target.value})}/></label>
        <label>{say('Краткое описание для витрины','Short lesson description')}<textarea maxLength={500} value={l.description ?? ''} onChange={e=>updateLesson(m.id,l.id,{description:e.target.value})}/></label>
        <label>{say('Результат после урока','Learning outcome')}<input maxLength={300} value={l.outcome ?? ''} onChange={e=>updateLesson(m.id,l.id,{outcome:e.target.value})}/></label>
        <div className="lesson-preview-editor">{l.cover && <img src={`/api/media/${l.cover}`} width={1440} height={1024} alt=""/>}{id ? <label>{say('Обложка урока','Lesson cover')} · 1440 × 1024 px<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>void upload(m.id,l.id,'cover',e.target.files?.[0])}/></label> : <small>{say('Сохраните черновик для загрузки обложки.','Save the draft to upload a cover.')}</small>}{l.cover && <button type="button" className="quiet" onClick={()=>updateLesson(m.id,l.id,{cover:undefined})}>{say('Убрать обложку','Remove cover')}</button>}</div>
        <label>{say('Конспект','Lesson notes')}<textarea maxLength={20000} value={l.body} onChange={e=>updateLesson(m.id,l.id,{body:e.target.value})}/></label>
        {li>0 && <button className="secondary" type="button" onClick={()=>{const lessons=[...m.lessons];[lessons[li-1],lessons[li]]=[lessons[li],lessons[li-1]];updateModule(m.id,{lessons});}}>{say('Урок выше','Move lesson up')}</button>}
        {id ? (['video','pdf'] as const).map(kind=><div key={kind}><label>{kind === 'video' ? 'MP4' : 'PDF'} · 16 MB<input type="file" accept={kind === 'video' ? 'video/mp4' : 'application/pdf'} onChange={e=>void upload(m.id,l.id,kind,e.target.files?.[0])}/></label>{l[kind] && <button className="quiet" type="button" onClick={()=>updateLesson(m.id,l.id,{[kind]:undefined})}>{say('Убрать файл из урока','Detach file')}</button>}</div>) : <small>{say('Сохраните черновик, чтобы загрузить файлы.','Save a draft before uploading files.')}</small>}
        <label><input type="checkbox" checked={l.chat} onChange={e=>updateLesson(m.id,l.id,{chat:e.target.checked})}/>{say('ИИ-практикум','AI practice')}</label>
        {l.quiz ? <fieldset className="stack"><legend>{say('Тест','Quiz')}</legend><label>{say('Вопрос','Question')}<input required maxLength={500} value={l.quiz.question} onChange={e=>updateLesson(m.id,l.id,{quiz:{...l.quiz!,question:e.target.value,version:crypto.randomUUID()}})}/></label>
          {l.quiz.options.map((option,i)=><div key={i}><label>{say('Вариант','Option')} {i+1}<input required maxLength={120} value={option} onChange={e=>updateLesson(m.id,l.id,{quiz:{...l.quiz!,options:l.quiz!.options.map((o,k)=>k===i?e.target.value:o),version:crypto.randomUUID()}})}/></label><label><input type="checkbox" checked={l.quiz!.correct.includes(i)} onChange={e=>updateLesson(m.id,l.id,{quiz:{...l.quiz!,correct:e.target.checked?[...l.quiz!.correct,i]:l.quiz!.correct.filter(n=>n!==i),version:crypto.randomUUID()}})}/>{say('Правильный ответ','Correct answer')}</label></div>)}
          <div className="row">{l.quiz.options.length<8 && <button type="button" className="secondary" onClick={()=>updateLesson(m.id,l.id,{quiz:{...l.quiz!,options:[...l.quiz!.options,''],version:crypto.randomUUID()}})}>{say('Добавить вариант','Add option')}</button>}<button type="button" className="quiet" onClick={()=>updateLesson(m.id,l.id,{quiz:undefined})}>{say('Убрать тест','Remove quiz')}</button></div></fieldset> : <button type="button" className="secondary" onClick={()=>updateLesson(m.id,l.id,{quiz:{version:crypto.randomUUID(),question:'',options:['',''],correct:[0]}})}>{say('Добавить тест','Add quiz')}</button>}
        {l.practice ? <fieldset className="stack"><legend>{say('Письменное задание','Written assignment')}</legend>
          <label>{say('Условие','Assignment instructions')}<textarea required maxLength={5000} value={l.practice.prompt} onChange={e=>updateLesson(m.id,l.id,{practice:{...l.practice!,prompt:e.target.value}})}/></label>
          <label>{say('Эталонный ответ для ИИ и проверяющего (скрыт от ученика)','Expected answer for AI and reviewer (hidden from students)')}<textarea maxLength={5000} value={l.practice.expected ?? ''} onChange={e=>updateLesson(m.id,l.id,{practice:{...l.practice!,expected:e.target.value}})}/></label>
          {l.practice.criteria.map((criterion,i)=><label key={i}>{say('Критерий (0–2 балла)','Criterion (0–2 points)')} {i+1}<input required maxLength={120} value={criterion} onChange={e=>updateLesson(m.id,l.id,{practice:{...l.practice!,criteria:l.practice!.criteria.map((value,index)=>index===i?e.target.value:value)}})}/></label>)}
          <label>{say('Проходной балл','Passing score')}<input required type="number" min={1} max={l.practice.criteria.length*2} value={l.practice.threshold} onChange={e=>updateLesson(m.id,l.id,{practice:{...l.practice!,threshold:Number(e.target.value)}})}/></label>
          <label>{say('Учебный срок (до конца дня UTC)','Assignment due date (end of day UTC)')}<input type="date" value={l.practice.dueDate ?? ''} onChange={e=>updateLesson(m.id,l.id,{practice:{...l.practice!,dueDate:e.target.value || undefined}})}/></label>
          <div className="row"><button type="button" className="secondary" disabled={l.practice.criteria.length>=5} onClick={()=>updateLesson(m.id,l.id,{practice:{...l.practice!,criteria:[...l.practice!.criteria,'']}})}>{say('Добавить критерий','Add criterion')}</button><button type="button" className="quiet" onClick={()=>updateLesson(m.id,l.id,{practice:undefined})}>{say('Убрать задание','Remove assignment')}</button></div>
        </fieldset> : <button type="button" className="secondary" onClick={()=>updateLesson(m.id,l.id,{practice:{version:crypto.randomUUID(),prompt:'',criteria:[''],threshold:2}})}>{say('Добавить письменное задание','Add written assignment')}</button>}
        <button type="button" className="quiet" onClick={()=>updateModule(m.id,{lessons:m.lessons.filter(item=>item.id!==l.id)})}>{say('Убрать урок','Remove lesson')}</button>
      </fieldset>)}
      <button type="button" className="secondary" disabled={m.lessons.length>=40} onClick={()=>updateModule(m.id,{lessons:[...m.lessons,{id:crypto.randomUUID(),title:'',body:'',chat:false}]})}>{say('Добавить урок','Add lesson')}</button>
    </fieldset>)}
    {error && <p role="alert">{say('Файл не загружен. Проверьте формат и размер.','Upload failed. Check format and size.')}</p>}
    <div className="row"><button type="button" className="secondary" disabled={course.modules.length>=20} onClick={()=>setCourse({...course,modules:[...course.modules,{id:crypto.randomUUID(),title:'',lessons:[]}]})}>{say('Добавить модуль','Add module')}</button><button className="secondary" disabled={uploads>0} name="action" value="draft">{say('Сохранить черновик','Save draft')}</button><button className="secondary" disabled={uploads>0} name="action" value="announce">{say('Опубликовать анонс','Publish announcement')}</button><button disabled={uploads>0} name="action" value="publish">{say('Опубликовать','Publish')}</button></div>
  </form>;
}
