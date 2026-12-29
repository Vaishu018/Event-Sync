import { useEffect, useState } from 'react';
import EmployeeSearchSelect from './EmployeeSearchSelect.jsx';
import { useToast } from './ToastProvider.jsx';
import * as api from '../lib/api.js';

const REMINDER_OPTIONS = [
  { value: '', label: 'No reminder' },
  { value: '0', label: 'At the deadline' },
  { value: '60', label: '1 hour before' },
  { value: '1440', label: '1 day before' },
  { value: '4320', label: '3 days before' },
];

const emptyDraft = { title: '', dueDate: '', dueTime: '', assigneeId: '', reminderOffsetMinutes: '' };

export default function PreparationTasksPanel({ eventId, employees }) {
  const notify = useToast();
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState(emptyDraft);
  const [adding, setAdding] = useState(false);
  const [formOpen, setFormOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .listPreparationTasks(eventId)
      .then((result) => !cancelled && setTasks(result))
      .catch((err) => !cancelled && notify(err.message || 'Could not load preparation tasks.', 'error'))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [eventId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleAdd(e) {
    e.preventDefault();
    if (!draft.title.trim() || !draft.dueDate) return;
    setAdding(true);
    try {
      const task = await api.addPreparationTask(eventId, {
        title: draft.title.trim(),
        dueDate: draft.dueDate,
        dueTime: draft.dueTime || null,
        assigneeId: draft.assigneeId || null,
        reminderOffsetMinutes: draft.reminderOffsetMinutes === '' ? null : Number(draft.reminderOffsetMinutes),
      });
      setTasks((prev) => [...prev, task].sort((a, b) => a.dueDate.localeCompare(b.dueDate)));
      setDraft(emptyDraft);
      setFormOpen(false);
    } catch (err) {
      notify(err.message || 'Could not add that task.', 'error');
    } finally {
      setAdding(false);
    }
  }

  async function handleToggleDone(task) {
    try {
      const updated = await api.updatePreparationTask(task.id, { status: task.status === 'done' ? 'pending' : 'done' });
      setTasks((prev) => prev.map((t) => (t.id === task.id ? updated : t)));
    } catch (err) {
      notify(err.message || 'Could not update that task.', 'error');
    }
  }

  async function handleRemove(id) {
    try {
      await api.deletePreparationTask(id);
      setTasks((prev) => prev.filter((t) => t.id !== id));
    } catch (err) {
      notify(err.message || 'Could not remove that task.', 'error');
    }
  }

  function assigneeName(id) {
    return employees.find((e) => e.id === id)?.fullName;
  }

  return (
    <div className="flex flex-col gap-2">
      {loading ? (
        <p className="text-xs text-muted">Loading…</p>
      ) : tasks.length === 0 ? (
        <p className="text-xs text-muted">No preparation tasks yet.</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {tasks.map((task) => (
            <li key={task.id} className="flex items-start gap-2 rounded-xl border border-border/60 bg-[rgba(255,255,255,0.03)] px-3 py-2 text-sm">
              <input
                type="checkbox"
                checked={task.status === 'done'}
                onChange={() => handleToggleDone(task)}
                className="mt-0.5 shrink-0"
                aria-label={`Mark "${task.title}" ${task.status === 'done' ? 'not done' : 'done'}`}
              />
              <div className="min-w-0 flex-1">
                <p className={task.status === 'done' ? 'text-muted line-through' : 'text-ink'}>{task.title}</p>
                <p className="text-xs text-muted">
                  Due {task.dueDate}
                  {task.dueTime ? ` at ${task.dueTime}` : ''}
                  {task.assigneeId ? ` · ${assigneeName(task.assigneeId) || 'Unknown'}` : ''}
                </p>
              </div>
              <button type="button" onClick={() => handleRemove(task.id)} aria-label="Remove task" className="shrink-0 text-muted transition hover:text-danger">
                &times;
              </button>
            </li>
          ))}
        </ul>
      )}

      {formOpen ? (
        <form onSubmit={handleAdd} className="flex flex-col gap-2 rounded-xl border border-border/60 bg-[rgba(255,255,255,0.03)] p-3">
          <input
            type="text"
            value={draft.title}
            onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
            placeholder="Task title"
            className="rounded-xl border border-border bg-[rgba(255,255,255,0.06)] px-3 py-2 text-sm text-ink outline-none"
          />
          <div className="flex flex-wrap gap-2">
            <input
              type="date"
              value={draft.dueDate}
              onChange={(e) => setDraft((d) => ({ ...d, dueDate: e.target.value }))}
              className="rounded-xl border border-border bg-[rgba(255,255,255,0.06)] px-3 py-2 text-sm text-ink outline-none"
            />
            <input
              type="time"
              value={draft.dueTime}
              onChange={(e) => setDraft((d) => ({ ...d, dueTime: e.target.value }))}
              className="rounded-xl border border-border bg-[rgba(255,255,255,0.06)] px-3 py-2 text-sm text-ink outline-none"
            />
            <select
              value={draft.reminderOffsetMinutes}
              onChange={(e) => setDraft((d) => ({ ...d, reminderOffsetMinutes: e.target.value }))}
              className="rounded-xl border border-border bg-[rgba(255,255,255,0.06)] px-3 py-2 text-sm text-ink outline-none"
            >
              {REMINDER_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <EmployeeSearchSelect
            employees={employees}
            value={draft.assigneeId}
            onChange={(id) => setDraft((d) => ({ ...d, assigneeId: id }))}
            placeholder="Assign to (optional)…"
            inputClassName="w-full rounded-xl border border-border bg-[rgba(255,255,255,0.06)] px-3 py-2 text-sm text-ink outline-none"
          />
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={!draft.title.trim() || !draft.dueDate || adding}
              className="rounded-xl border border-border bg-[rgba(255,255,255,0.06)] px-3 py-2 text-xs font-semibold text-ink transition hover:bg-[rgba(255,255,255,0.1)] disabled:opacity-50"
            >
              Add task
            </button>
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setDraft(emptyDraft);
              }}
              className="text-xs font-medium text-muted underline underline-offset-2 hover:text-ink"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button type="button" onClick={() => setFormOpen(true)} className="w-fit text-xs font-medium text-ink underline underline-offset-2 hover:no-underline">
          + Add preparation task
        </button>
      )}
    </div>
  );
}
