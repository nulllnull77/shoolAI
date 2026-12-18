import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { PrismaClient } from '@prisma/client';
import sharp from 'sharp';
import { hashPassword } from '../lib/password.mjs';

const origin = 'http://127.0.0.1:3010';
const chrome = 'http://127.0.0.1:9234';
const db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL || 'file:./smoke.db' });
const marker = randomUUID();
const admin = `admin-${marker}@example.test`, student = `student-${marker}@example.test`, reviewer = `reviewer-${marker}@example.test`;
const password = randomUUID(), title = `Smoke ${marker}`;
const target = await fetch(`${chrome}/json/new?about:blank`, { method: 'PUT' }).then(r => r.json());
const socket = new WebSocket(target.webSocketDebuggerUrl);
const pending = new Map();
let serial = 0;
socket.addEventListener('message', event => {
  const packet = JSON.parse(event.data);
  pending.get(packet.id)?.(packet);
});
function call(method, params = {}) {
  const id = ++serial;
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => { pending.delete(id); reject(new Error(method)); }, 20000);
    pending.set(id, packet => { clearTimeout(timeout); pending.delete(id); packet.error ? reject(new Error(packet.error.message)) : resolve(packet.result); });
    socket.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(fn, ...args) {
  const result = await call('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(args)})`, returnByValue: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result.value;
}
async function until(fn, ...args) {
  for (let i = 0; i < 100; i++) {
    const result = await evaluate(fn, ...args).catch(() => null);
    if (result) return result;
    await delay(250);
  }
  throw new Error(`Browser did not reach ${JSON.stringify(args)} (${await evaluate(() => document.body.innerText.slice(0,500))})`);
}
async function go(path) {
  await call('Page.navigate', { url: origin + path });
  await until(p => location.pathname + location.search === p && document.readyState === 'complete', path);
}
const text = value => until(v => document.body.innerText.includes(v), value);
const unread = count => until(n => document.querySelector('#notifications [data-unread]')?.textContent === String(n), count);
const metrics = expected => until(values => {
  const actual = [...document.querySelectorAll('[aria-labelledby="course-summary-heading"] dd')].map(node => node.textContent.trim());
  return JSON.stringify(actual) === JSON.stringify(values);
}, expected);
async function click(label) {
  await until(v => [...document.querySelectorAll('button')].some(e => e.textContent.trim() === v && !e.disabled), label);
  await evaluate(v => [...document.querySelectorAll('button')].find(e => e.textContent.trim() === v).click(), label);
}
async function fill(selector, value) {
  await evaluate((s,v) => {
    const el = document.querySelector(s);
    if (!el) throw new Error(`Missing field: ${s}`);
    const prototype = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype,'value').set.call(el,v);
    el.dispatchEvent(new Event('input',{bubbles:true}));
  }, selector,value);
}
try {
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once:true }); socket.addEventListener('error', reject, { once:true }); });
  const hash = await hashPassword(password);
  await db.rateBucket.deleteMany();
  await db.user.createMany({ data: [{ email:admin, password:hash, role:'admin', verified:true },{ email:student, password:hash, verified:true },{ email:reviewer, password:hash, verified:true }] });
  const login = async email => {
    await db.rateBucket.deleteMany();
    await go('/en/account');
    await fill('input[name=email]',email); await fill('input[name=password]',password); await click('Sign in'); await text('My learning');
  };
  await login(admin);
  await go('/en/admin/ai'); await text('AI settings');
  await evaluate(() => { const field = document.querySelector('input[name=gradingEnabled]'); if (!field.checked) field.click(); });
  await click('Save settings'); await text('Settings saved.');
  await go('/en/admin'); await text('Course builder');
  await fill('label > input[maxlength="120"]',title);
  await until(value => { try { return JSON.parse(document.querySelector('input[name=content]').value).title === value; } catch { return false; } },title);
  await click('Save draft'); await text('Changes saved');
  const uploadCover = async (width, height) => {
    const bytes = await sharp({create:{width,height,channels:3,background:'#3d81ff'}}).png().toBuffer();
    await evaluate(encoded => {
      const input = document.querySelector('input[type=file][accept="image/jpeg,image/png,image/webp"]');
      const transfer = new DataTransfer();
      transfer.items.add(new File([Uint8Array.from(atob(encoded), c => c.charCodeAt(0))],'cover.png',{type:'image/png'}));
      input.files = transfer.files;
      input.dispatchEvent(new Event('change',{bubbles:true}));
    },bytes.toString('base64'));
  };
  await uploadCover(320,240); await text('Upload failed');
  await uploadCover(1440,1024);
  const cover = await until(() => document.querySelector('img.builder-cover')?.getAttribute('src'));
  assert.equal((await fetch(origin + cover)).status,404);
  await click('Add module'); await until(() => document.querySelectorAll('input[maxlength="120"]').length === 2);
  await fill('fieldset input[maxlength="120"]','Module smoke');
  await click('Add lesson'); await until(() => Boolean(document.querySelector('textarea[maxlength="20000"]')));
  await fill('fieldset fieldset input[maxlength="120"]','Lesson smoke');
  await fill('textarea[maxlength="20000"]','Private smoke notes');
  await evaluate(() => document.querySelector('input[type=checkbox]').click());
  await click('Add quiz'); await until(() => Boolean(document.querySelector('input[maxlength="500"]')));
  await fill('input[maxlength="500"]','Smoke question');
  await fill('fieldset fieldset fieldset div:nth-of-type(1) input[maxlength="120"]','Right answer');
  await fill('fieldset fieldset fieldset div:nth-of-type(2) input[maxlength="120"]','Wrong answer');
  await click('Add written assignment');
  await until(() => Boolean(document.querySelector('textarea[maxlength="5000"]')));
  await fill('fieldset:has(> legend) textarea[maxlength="5000"]','Write a short answer');
  await fill('fieldset:has(> label > textarea[maxlength="5000"]) > label > input[maxlength="120"]','Clarity');
  await fill('fieldset input[type=date]','2020-01-01');
  for (const [index, gate, name] of [[3,'previous','Sequential'],[4,'manual','Manual']]) {
    const module = `form > fieldset:nth-of-type(${index})`;
    await click('Add module');
    await until(s => Boolean(document.querySelector(s)),module);
    await fill(`${module} > label > input`,`${name} module`);
    await evaluate((s,value) => {
      const select = document.querySelector(s+' > label > select');
      select.value = value;
      select.dispatchEvent(new Event('change',{bubbles:true}));
    },module,gate);
    await evaluate(s => [...document.querySelector(s).children].find(e=>e.textContent==='Add lesson').click(),module);
    await until(s => Boolean(document.querySelector(s+' textarea[maxlength="20000"]')),module);
    await fill(`${module} fieldset input`,`${name} lesson`);
    await fill(`${module} textarea[maxlength="20000"]`,`${name} private notes`);
  }
  await click('Publish'); await until(() => location.search.includes('status=saved') && Boolean(document.querySelector('#course-summary-heading')));
  const courseId = await evaluate(() => new URLSearchParams(location.search).get('course'));
  assert.ok(courseId);
  const course = `/en/courses/${courseId}`;
  const published = (await db.course.findUniqueOrThrow({where:{id:courseId}})).live;
  const coverResponse = await fetch(origin + cover);
  assert.equal(coverResponse.status,200);
  assert.equal(coverResponse.headers.get('content-type'),'image/webp');
  const coverMeta = await sharp(Buffer.from(await coverResponse.arrayBuffer())).metadata();
  assert.deepEqual([coverMeta.width,coverMeta.height],[1440,1024]);
  const [first, sequential, manual] = published.modules;
  const lessonPath = module => `${course}?lesson=${module.lessons[0].id}`;
  assert.equal(sequential.gate,'previous');
  assert.equal(manual.gate,'manual');
  await click('Sign out'); await text('Learn to work with AI');
  await until(src => Boolean(document.querySelector(`.course-card img[src="${src}"]`)),cover);
  await login(student); await go(course); await text('An administrator grants access.');
  assert.equal(await evaluate(() => document.body.innerText.includes('Private smoke notes')),false);
  await click('Sign out'); await text('Learn to work with AI'); await login(admin);
  await go(`/en/admin?course=${courseId}`); await fill('input[name=email]',student); await fill('input[name=reason]','Smoke test');
  await click('Grant or update'); await text('Changes saved');
  await go(`/en/admin?course=${courseId}`); await fill('input[name=email]',student); await fill('input[name=reason]','Repeat grant');
  await click('Grant or update'); await text('Changes saved');
  await click('Sign out'); await text('Learn to work with AI'); await login(student);
  await call('Emulation.setDeviceMetricsOverride',{width:360,height:800,deviceScaleFactor:2,mobile:true});
  await go('/en'); await text('Personal tasks');
  await until(() => document.querySelector('#assignment-deadlines')?.textContent.includes('Overdue'));
  await text('Course access granted'); await unread(1);
  await click('Mark as read'); await unread(0);
  await go('/en'); await unread(0);
  const taskTitle = `Private task ${marker}`;
  const dateOffset = days => new Date(Date.now() + days * 86400_000).toISOString().slice(0,10);
  await fill('input[name=title]',taskTitle);
  await fill('input[name=due]',dateOffset(-2));
  await click('Add task'); await until(() => document.querySelector('#personal-tasks aside')?.textContent.includes('Overdue'));
  await fill('article input[name=due]',dateOffset(3));
  await click('Update due date'); await until(() => !document.querySelector('aside[aria-label="Task reminders"]'));
  await fill('article input[name=due]',dateOffset(-2));
  await click('Update due date'); await until(() => document.querySelector('#personal-tasks aside')?.textContent.includes('Overdue'));
  await click('Complete task'); await text('Reopen task');
  assert.equal(await evaluate(() => Boolean(document.querySelector('aside[aria-label="Task reminders"]'))),false);
  await go(course); await text('Lesson smoke');
  await until(() => Boolean(document.querySelector('.learning-showcase')));
  assert.equal(await evaluate(() => document.querySelectorAll('.lesson-tile').length), 3);
  assert.equal(await evaluate(() => document.body.innerText.includes('Lesson completed.')), false);
  await go(lessonPath(sequential)); await text('Sequential lesson'); await text('UPCOMING MODULE');
  assert.equal(await evaluate(() => document.body.innerText.includes('Sequential private notes')),false);
  await go(lessonPath(manual)); await text('Manual lesson'); await text('UPCOMING MODULE');
  await go(lessonPath(first)); await text('Private smoke notes');
  assert.equal(await evaluate(() => innerWidth === 360 && document.documentElement.scrollWidth <= innerWidth),true);
  await evaluate(() => document.querySelector('input[name=choice]').click());
  await click('Check answer'); await text('Quiz passed');
  assert.equal(await evaluate(() => document.body.innerText.includes('Lesson complete')), false);
  await fill('textarea[name=text]','Private written answer');
  await click('Save answer'); await text('Draft saved.');
  await go(lessonPath(first));
  assert.equal(await evaluate(() => document.querySelector('textarea[name=text]').value), 'Private written answer');
  await click('Submit assignment'); await text('Awaiting review');
  await text('Submitted late');
  const submittedPath = await evaluate(() => location.pathname + location.search);
  await go('/en');
  assert.equal(await evaluate(() => Boolean(document.querySelector('#assignment-deadlines'))),false);
  await go(submittedPath);
  await fill('textarea:not([name])','Help me improve a prompt'); await click('Send'); await text('Demo response, no model called.');
  await click('Delete conversation');
  await until(() => !document.body.innerText.includes('Demo response, no model called.'));
  await click('Sign out'); await text('Learn to work with AI'); await login(admin);
  assert.equal(await evaluate(title => document.body.innerText.includes(title),taskTitle),false);
  await unread(0);
  await go(`/en/admin?course=${courseId}`); await text('Private written answer');
  await text('Submitted late');
  await metrics(['1','0','1','100%']);
  assert.equal(await evaluate(() => {
    const summary = document.getElementById('course-summary-heading').parentElement;
    return summary.scrollWidth <= summary.clientWidth && summary.getBoundingClientRect().right <= innerWidth;
  }), true);
  const reviewerForm = 'form:has(button[value=assign])';
  const reviewPath = `/en/reviews?course=${courseId}`;
  const other = await db.course.create({data:{draft:published,live:published}});
  await fill(`${reviewerForm} input[name=email]`,reviewer);
  await click('Assign reviewer'); await text(reviewer);
  await click('Sign out'); await text('Learn to work with AI'); await login(reviewer);
  await go(`/en/reviews?course=${other.id}`); await text('404');
  await go(reviewPath); await text('Private written answer');
  assert.equal(await evaluate(() => Boolean(document.querySelector('header a[href="/en/admin"]'))),false);
  await click('Generate AI draft'); await text('Mock AI draft');
  const pending = await db.practiceSubmission.findFirstOrThrow({where:{courseId,passed:null}});
  assert.equal(pending.passed,null);
  assert.equal(pending.aiDraft.source,'mock');
  await evaluate(() => { document.querySelector('select[name=score]').value = '2'; });
  await fill('textarea[name=comment]','Clear and complete.');
  await click('Publish grade'); await text('No submissions to review.');
  await click('Sign out'); await text('Learn to work with AI'); await login(admin);
  await go(`/en/admin?course=${courseId}`);
  await metrics(['1','0','0','100%']);
  await fill(`${reviewerForm} input[name=email]`,reviewer);
  await click('Remove reviewer'); await text('No reviewers assigned.');
  await click('Sign out'); await text('Learn to work with AI'); await login(reviewer);
  await go(reviewPath); await text('404');
  await go('/en');
  await click('Sign out'); await text('Learn to work with AI'); await login(admin);
  await go(`/en/admin?course=${courseId}`);
  const overrideForm = 'form:has(select[name=module])';
  await fill(`${overrideForm} input[name=email]`,student);
  await fill(`${overrideForm} input[name=reason]`,'Manual module smoke');
  await evaluate(id => { document.querySelector('select[name=module]').value = id; },manual.id);
  await click('Unlock module');
  await text('Changes saved');
  await click('Sign out'); await text('Learn to work with AI'); await login(student);
  await unread(3);
  await text('Grade published');
  assert.equal(await evaluate(() => [...document.querySelectorAll('#notifications h3')].filter(node => node.textContent === 'Module unlocked').length),2);
  await click('Mark all as read'); await unread(0);
  await go(course); await text('Assignment accepted');
  assert.equal(await evaluate(() => [...document.querySelectorAll('.lesson-tile.is-complete')].length),1);
  await go(lessonPath(first)); await text('Lesson complete'); await text('Accepted');
  await go(lessonPath(sequential)); await text('Sequential private notes');
  await click('Complete lesson'); await text('Lesson complete');
  await go(lessonPath(manual)); await text('Manual private notes');
  await click('Complete lesson'); await text('Lesson complete');
  await click('Sign out'); await text('Learn to work with AI'); await login(admin);
  await go(`/en/admin?course=${courseId}`); await fill('input[name=email]',student); await fill('input[name=reason]','Smoke test complete');
  await metrics(['1','1','0','100%']);
  await click('Revoke'); await text('revoked');
  await metrics(['0','0','0','No grades']);
  await click('Sign out'); await text('Learn to work with AI'); await login(student);
  await go(lessonPath(manual)); await text('An administrator grants access.');
  await go('/en');
  await click('Reopen task'); await text('Overdue');
  await go('/en/profile'); await text('Interface language');
  await evaluate(() => {
    document.querySelector('select[name=language]').value = 'ru';
    document.querySelector('select[name=timeZone]').value = 'Europe/Moscow';
    document.querySelector('input[name=taskReminders]').click();
  });
  await click('Save settings'); await text('Настройки сохранены.');
  assert.equal(await evaluate(() => location.pathname), '/ru/profile');
  await go('/ru'); await text('Europe/Moscow');
  assert.equal(await evaluate(() => Boolean(document.querySelector('#personal-tasks aside'))),false);
  const secondToken = randomUUID();
  const learner = await db.user.findUniqueOrThrow({where:{email:student},select:{id:true}});
  await db.session.create({data:{userId:learner.id,digest:createHash('sha256').update(secondToken).digest('hex'),expiresAt:new Date(Date.now()+3600000)}});
  const secondSessionShowsCabinet = async () => {
    const response = await fetch(`${origin}/en`,{headers:{Cookie:`school_session=${secondToken}`}});
    return (await response.text()).includes('My learning');
  };
  assert.equal(await secondSessionShowsCabinet(),true);
  await go('/ru/profile'); await click('Выйти со всех устройств'); await text('Все сессии завершены.');
  assert.equal(await db.session.count({where:{userId:learner.id}}),0);
  assert.equal(await secondSessionShowsCabinet(),false);
  await go('/en/account');
  await fill('input[name=email]',student); await fill('input[name=password]',password); await click('Sign in'); await text('Моё обучение');
  assert.equal(await evaluate(() => location.pathname),'/ru');
  console.log('PASS: course access, mobile learning, assigned reviewer grading and revocation, chat, modules, deadlines, analytics, notifications, profile and sessions');
} finally {
  socket.close();
  await fetch(`${chrome}/json/close/${target.id}`).catch(() => {});
  await db.$disconnect();
}
