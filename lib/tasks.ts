export function parseTaskDeadline(date: string) {
  if (!date) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return undefined;
  const due = new Date(`${date}T23:59:59.999Z`);
  return Number.isFinite(+due) && due.toISOString().slice(0, 10) === date ? due : undefined;
}

export function taskReminder(task: { completedAt: Date | null; dueAt: Date | null }, now: Date) {
  if (task.completedAt || !task.dueAt) return null;
  const remaining = +task.dueAt - +now;
  return remaining <= 0 ? 'overdue' : remaining <= 86_400_000 ? 'soon' : null;
}

export function isLateSubmission(dueDate: string | undefined, submittedAt: Date) {
  const deadline = parseTaskDeadline(dueDate ?? '');
  return Boolean(deadline && submittedAt > deadline);
}
