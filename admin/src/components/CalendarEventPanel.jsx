import { useState } from 'react';
import AgendaItemsPanel from './AgendaItemsPanel.jsx';
import AttachmentsPanel from './AttachmentsPanel.jsx';
import ConfirmDialog from './ConfirmDialog.jsx';
import PreparationTasksPanel from './PreparationTasksPanel.jsx';
import { categoryColor } from '../lib/calendarUtils.js';
import { useToast } from './ToastProvider.jsx';
import * as api from '../lib/api.js';

const OFFSET_LABELS = {
  at_event_time: 'At the event time',
  '15_min_before': '15 minutes before',
  '30_min_before': '30 minutes before',
  '1_hour_before': '1 hour before',
  on_day: 'On the event day',
  '1_day_before': '1 day before',
  '3_days_before': '3 days before',
  '7_days_before': '7 days before',
  custom: 'Custom date & time',
};

const RECURRENCE_LABELS = { daily: 'day(s)', weekly: 'week(s)', monthly: 'month(s)', yearly: 'year(s)' };

function recipientLabel(r, employees) {
  if (r.type === 'all') return 'All employees';
  if (r.type === 'department') return `Department: ${r.value}`;
  if (r.type === 'employee') return employees.find((e) => e.id === r.value)?.fullName || 'Unknown employee';
  return r.value;
}

/** The Calendar page's right-side event panel -- view, edit, duplicate, delete, or (for a real event) manage attachments/agenda/prep tasks. A synthesized birthday entry is read-only. */
export default function CalendarEventPanel({ event, employees, onClose, onEdit, onChanged }) {
  const notify = useToast();
  const [pendingDelete, setPendingDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const color = categoryColor(event.category);

  if (event.isVirtualBirthday) {
    return (
      <div className="fixed inset-0 z-50 flex justify-end bg-black/50" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
        <div className="glass-panel flex h-full w-full max-w-sm flex-col overflow-y-auto p-6">
          <div className="mb-4 flex items-center justify-between">
            <span className="rounded-full px-2.5 py-0.5 text-xs font-semibold" style={{ backgroundColor: color.bg, color: color.text }}>
              Birthday
            </span>
            <button type="button" onClick={onClose} aria-label="Close" className="text-xl leading-none text-muted transition hover:text-ink">
              &times;
            </button>
          </div>
          <h2 className="text-lg font-semibold text-ink">{event.name}</h2>
          <p className="mt-1 text-sm text-muted">{event.eventDate}</p>
          <p className="mt-4 text-sm text-muted">
            Synced from the employee directory -- edit this employee's birthdate from the Employees page, not here.
          </p>
        </div>
      </div>
    );
  }

  async function handleDuplicate() {
    setBusy(true);
    try {
      await api.duplicateEvent(event.id);
      notify('Event duplicated as a new draft.');
      await onChanged();
      onClose();
    } catch (err) {
      notify(err.message || 'Could not duplicate the event.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete() {
    setBusy(true);
    try {
      await api.deleteEvent(event.id);
      notify('Event removed.');
      await onChanged();
      onClose();
    } catch (err) {
      notify(err.message || 'Could not remove the event.', 'error');
    } finally {
      setBusy(false);
      setPendingDelete(false);
    }
  }

  async function handleRetryReminder(reminderId) {
    try {
      await api.retryReminder(event.id, reminderId);
      notify('Reminder queued for a fresh attempt.');
      await onChanged();
    } catch (err) {
      notify(err.message || 'Could not retry this reminder.', 'error');
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="glass-panel flex h-full w-full max-w-md flex-col overflow-hidden">
        <div className="flex shrink-0 items-start justify-between border-b border-border px-6 py-4">
          <div className="min-w-0">
            <span className="w-fit rounded-full px-2.5 py-0.5 text-xs font-semibold" style={{ backgroundColor: color.bg, color: color.text }}>
              {event.category}
            </span>
            <h2 className="mt-2 truncate text-lg font-semibold text-ink">{event.name}</h2>
            <p className="text-xs text-muted">
              {event.eventDate}
              {event.isAllDay ? ' · all day' : event.eventTime ? ` at ${event.eventTime}` : ''}
              {event.endDate && event.endDate !== event.eventDate ? ` → ${event.endDate}` : ''}
              {event.endTime && !event.isAllDay ? ` - ${event.endTime}` : ''}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="shrink-0 text-xl leading-none text-muted transition hover:text-ink">
            &times;
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          <div className="grid grid-cols-2 gap-3 text-sm">
            <DetailField label="Status" value={event.status} />
            <DetailField label="Priority" value={event.priority} />
            <DetailField label="Owner" value={employees.find((e) => e.id === event.ownerId)?.fullName || '—'} />
            <DetailField label="Location" value={event.location || '—'} />
            <DetailField
              label="Meeting link"
              value={
                event.meetingUrl ? (
                  <a href={event.meetingUrl} target="_blank" rel="noreferrer" className="text-indigo-400 hover:underline">
                    Join
                  </a>
                ) : (
                  '—'
                )
              }
            />
            <DetailField
              label="Recurrence"
              value={event.recurrence ? `Every ${event.recurrence.interval} ${RECURRENCE_LABELS[event.recurrence.frequency]}` : 'One-off'}
            />
          </div>

          {event.tags && event.tags.length > 0 ? (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {event.tags.map((tag) => (
                <span key={tag} className="rounded-full bg-[rgba(99,102,241,0.18)] px-2.5 py-0.5 text-xs font-medium text-indigo-300">
                  {tag}
                </span>
              ))}
            </div>
          ) : null}

          {event.description ? (
            <div className="mt-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">Description</p>
              <p className="mt-1 whitespace-pre-wrap text-sm text-ink">{event.description}</p>
            </div>
          ) : null}

          <div className="mt-5 border-t border-border pt-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Attendees ({event.recipients.length})</p>
            {event.recipients.length === 0 ? (
              <p className="mt-1 text-sm text-muted">No recipients.</p>
            ) : (
              <ul className="mt-2 flex flex-wrap gap-2">
                {event.recipients.map((r) => (
                  <li key={r.id} className="rounded-full border border-border/60 bg-[rgba(255,255,255,0.03)] px-3 py-1 text-xs text-ink">
                    {recipientLabel(r, employees)}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="mt-5 border-t border-border pt-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Reminders ({event.reminders.length})</p>
            {event.reminders.length === 0 ? (
              <p className="mt-1 text-sm text-muted">No reminders configured.</p>
            ) : (
              <div className="mt-2 flex flex-col gap-2">
                {event.reminders.map((r) => (
                  <div key={r.id} className="rounded-xl border border-border/60 bg-[rgba(255,255,255,0.03)] p-2.5 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-ink">{OFFSET_LABELS[r.offset] ?? r.offset}</span>
                      <span className="text-muted">· {r.channel}</span>
                      <span className="rounded-full bg-[rgba(255,255,255,0.08)] px-2 py-0.5 text-[10px] font-semibold uppercase text-muted">{r.status}</span>
                      {r.status === 'failed' ? (
                        <button type="button" onClick={() => handleRetryReminder(r.id)} className="ml-auto text-indigo-400 hover:underline">
                          Retry
                        </button>
                      ) : null}
                    </div>
                    {r.error ? <p className="mt-1 text-danger">{r.error}</p> : null}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="mt-5 border-t border-border pt-4">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Agenda</p>
            <AgendaItemsPanel eventId={event.id} />
          </div>

          <div className="mt-5 border-t border-border pt-4">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Attachments</p>
            <AttachmentsPanel eventId={event.id} />
          </div>

          <div className="mt-5 border-t border-border pt-4">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Preparation tasks</p>
            <PreparationTasksPanel eventId={event.id} employees={employees} />
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap gap-2 border-t border-border px-6 py-4">
          <button
            type="button"
            onClick={() => onEdit(event)}
            className="rainbow-btn rounded-xl px-4 py-2 text-sm font-semibold text-white"
          >
            Edit
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleDuplicate}
            className="rounded-xl border border-border px-4 py-2 text-sm font-medium text-ink transition hover:bg-[rgba(255,255,255,0.08)] disabled:opacity-50"
          >
            Duplicate
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setPendingDelete(true)}
            className="ml-auto rounded-xl border border-border px-4 py-2 text-sm font-medium text-danger transition hover:bg-[rgba(224,82,82,0.1)] disabled:opacity-50"
          >
            Delete
          </button>
        </div>
      </div>

      {pendingDelete ? (
        <ConfirmDialog
          title={`Delete "${event.name}"?`}
          description="This permanently removes the event and its scheduled reminders. This can't be undone."
          confirmLabel="Delete"
          danger
          onCancel={() => setPendingDelete(false)}
          onConfirm={handleDelete}
        />
      ) : null}
    </div>
  );
}

function DetailField({ label, value }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{label}</p>
      <p className="mt-0.5 text-ink">{value}</p>
    </div>
  );
}
