'use client';
import { useState } from 'react';
import { api, MakeTask, TaskStatus } from '@/lib/api';
import { errorText } from '@/lib/errors';
import ConfirmDialog from '../ConfirmDialog';
import EmptyState from '../EmptyState';
import ErrorState from '../ErrorState';
import { Field, FormDialog, MakeContext, SkeletonList, useLoad } from './shared';

const COLUMNS: { status: TaskStatus; label: string }[] = [
  { status: 'todo', label: 'To do' },
  { status: 'doing', label: 'Doing' },
  { status: 'blocked', label: 'Blocked' },
  { status: 'done', label: 'Done' },
];

export default function TasksTab({ ctx }: { ctx: MakeContext }) {
  const { teamId, userId, ownerId, members } = ctx;
  const tasks = useLoad(() => api.makeTasks(teamId), ctx.tick, [teamId]);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ title: '', assignee_id: '', due_date: '', priority: 'normal' });
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [actionError, setActionError] = useState('');
  const [deleting, setDeleting] = useState<MakeTask | null>(null);

  async function create() {
    setBusy(true);
    setFormError('');
    try {
      await api.makeCreateTask(teamId, {
        title: form.title,
        assignee_id: form.assignee_id || null,
        due_date: form.due_date || null,
        priority: form.priority as MakeTask['priority'],
      });
      setAdding(false);
      setForm({ title: '', assignee_id: '', due_date: '', priority: 'normal' });
      await tasks.reload(true);
    } catch (err) {
      setFormError(errorText(err, "Couldn't add the task. Try again."));
    } finally {
      setBusy(false);
    }
  }

  async function move(task: MakeTask, status: TaskStatus) {
    setActionError('');
    const before = tasks.data;
    tasks.setData((prev) => (prev || []).map((t) => (t.id === task.id ? { ...t, status } : t)));
    try {
      await api.makeUpdateTask(teamId, task.id, { status });
    } catch (err) {
      tasks.setData(before);
      setActionError(errorText(err, "Couldn't change that task. Try again."));
    }
  }

  async function remove() {
    if (!deleting) return;
    const id = deleting.id;
    setDeleting(null);
    try {
      await api.makeDeleteTask(teamId, id);
      await tasks.reload(true);
    } catch (err) {
      setActionError(errorText(err, "Couldn't delete that task. Try again."));
    }
  }

  if (tasks.loading) return <SkeletonList label="Loading tasks" />;
  if (tasks.error) return <ErrorState message={tasks.error} onRetry={() => tasks.reload()} />;
  const list = tasks.data || [];

  return (
    <section aria-label="Tasks">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
        <p className="muted" style={{ fontSize: '14px' }}>{list.filter((t) => t.status !== 'done').length} open</p>
        <button type="button" className="btn-primary" onClick={() => setAdding(true)}>Add task</button>
      </div>
      {actionError && <p role="alert" className="field-error" style={{ marginBottom: '10px' }}>{actionError}</p>}
      {list.length === 0 ? (
        <EmptyState title="No tasks yet." help="Add the first one: a permit, a rental booking, a location recce. Assign it so it lands in their notifications." />
      ) : (
        <div className="make-board">
          {COLUMNS.map((col) => (
            <div key={col.status} className="make-col" role="group" aria-label={col.label}>
              <h3>{col.label} ({list.filter((t) => t.status === col.status).length})</h3>
              {list.filter((t) => t.status === col.status).map((t) => (
                <div key={t.id} className="make-task" data-testid="task">
                  <strong style={{ fontSize: '14px' }}>{t.title}</strong>
                  <p className="meta" style={{ fontSize: '12px' }}>
                    {t.assignee_name && <span>{t.assignee_name}</span>}
                    {t.due_date && <span>due {t.due_date}</span>}
                    {t.priority === 'high' && <span style={{ color: 'var(--amber-text)' }}>high</span>}
                  </p>
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                    <select aria-label={`Status of ${t.title}`} value={t.status} onChange={(e) => move(t, e.target.value as TaskStatus)}>
                      {COLUMNS.map((c) => <option key={c.status} value={c.status}>{c.label}</option>)}
                    </select>
                    {(ownerId === userId || t.created_by === userId) && (
                      <button type="button" className="btn-link" style={{ fontSize: '13px' }} onClick={() => setDeleting(t)} aria-label={`Delete ${t.title}`}>Delete</button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
      {adding && (
        <FormDialog title="Add task" submitLabel="Add task" busy={busy} error={formError} onClose={() => setAdding(false)} onSubmit={create}>
          <Field label="What needs doing">
            <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} maxLength={200} required />
          </Field>
          <div className="make-form-row">
            <Field label="Assign to">
              <select value={form.assignee_id} onChange={(e) => setForm({ ...form, assignee_id: e.target.value })}>
                <option value="">Nobody yet</option>
                {members.map((m) => <option key={m.user_id} value={m.user_id}>{m.full_name}</option>)}
              </select>
            </Field>
            <Field label="Due">
              <input type="date" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} />
            </Field>
            <Field label="Priority">
              <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
              </select>
            </Field>
          </div>
        </FormDialog>
      )}
      {deleting && (
        <ConfirmDialog title="Delete this task?" body={`"${deleting.title}" is removed for everyone on the team.`} confirmLabel="Delete" danger onConfirm={remove} onCancel={() => setDeleting(null)} />
      )}
    </section>
  );
}
