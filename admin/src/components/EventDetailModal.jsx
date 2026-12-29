import { useEffect, useState } from 'react';
import AgendaItemsPanel from './AgendaItemsPanel.jsx';
import AttachmentsPanel from './AttachmentsPanel.jsx';
import PreparationTasksPanel from './PreparationTasksPanel.jsx';

const STATUS_STYLES = {
  scheduled: 'bg-[rgba(250,204,21,0.15)] text-[#facc15]',
  processing: 'bg-[rgba(56,168,245,0.15)] text-[#38a8f5]',
  sent: 'bg-[rgba(52,211,153,0.15)] text-[#34d399]',
  failed: 'bg-[rgba(224,82,82,0.15)] text-danger',
  cancelled: 'bg-[rgba(148,163,184,0.15)] text-muted',
  disabled: 'bg-[rgba(148,163,184,0.15)] text-muted',
};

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

function recipientLabel(r) {
  if (r.type === 'all') return 'All employees';
  if (r.type === 'department') return `Department: ${r.value}`;
  if (r.type === 'employee') return `Employee: ${r.value}`;
  return r.value;
}

export default function EventDetailModal({ event, employees = [], onClose, onRetryReminder, onEdit }) {
  const [retrying, setRetrying] = useState(null);

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  async function handleRetry(reminderId) {
    setRetrying(reminderId);
    try {
      await onRetryReminder(event.id, reminderId);
    } finally {
      setRetrying(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" className="glass-panel box-border flex max-h-[90vh] w-full max-w-[820px] flex-col overflow-hidden">
        <div className="flex shrink-0 items-center justify-between border-b border-border px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-ink">{event.name}</h2>
            <p className="text-xs text-muted">
              {event.category} · {event.eventDate}
              {event.isAllDay ? ' (all day)' : event.eventTime ? ` at ${event.eventTime}` : ''}
              {event.seriesId ? ` · occurrence #${(event.seriesIndex ?? 0) + 1} of a recurring series` : ''}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="text-xl leading-none text-muted transition hover:text-ink">
            &times;
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-6 py-5">
          <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
            <DetailField label="Status" value={event.status} />
            <DetailField label="Priority" value={event.priority} />
            <DetailField label="Organizer" value={event.organizer || '—'} />
            <DetailField label="Location" value={event.location || '—'} />
            <DetailField label="Owner" value={employees.find((e) => e.id === event.ownerId)?.fullName || '—'} />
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
            <DetailField label="Created" value={new Date(event.createdAt).toLocaleString()} />
            <DetailField label="Updated" value={new Date(event.updatedAt).toLocaleString()} />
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
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Recipients ({event.recipients.length})</p>
            {event.recipients.length === 0 ? (
              <p className="mt-1 text-sm text-muted">No recipients.</p>
            ) : (
              <ul className="mt-2 flex flex-wrap gap-2">
                {event.recipients.map((r) => (
                  <li key={r.id} className="rounded-full border border-border/60 bg-[rgba(255,255,255,0.03)] px-3 py-1 text-xs text-ink">
                    {recipientLabel(r)}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="mt-5 border-t border-border pt-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Reminder & notification history ({event.reminders.length})</p>
            {event.reminders.length === 0 ? (
              <p className="mt-1 text-sm text-muted">No reminders configured.</p>
            ) : (
              <div className="mt-2 flex flex-col gap-2">
                {event.reminders.map((r) => (
                  <div key={r.id} className="rounded-xl border border-border/60 bg-[rgba(255,255,255,0.03)] p-3 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-ink">{OFFSET_LABELS[r.offset] ?? r.offset}</span>
                      <span className="text-xs text-muted">· {r.channel}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${STATUS_STYLES[r.status] ?? 'bg-[rgba(255,255,255,0.08)] text-muted'}`}>
                        {r.status}
                      </span>
                      {r.retryCount > 0 ? <span className="text-xs text-muted">retries: {r.retryCount}</span> : null}
                      {r.status === 'failed' ? (
                        <button
                          type="button"
                          disabled={retrying === r.id}
                          onClick={() => handleRetry(r.id)}
                          className="ml-auto rounded-lg border border-border px-2 py-1 text-xs font-medium text-ink transition hover:bg-[rgba(255,255,255,0.08)] disabled:opacity-50"
                        >
                          {retrying === r.id ? 'Retrying…' : 'Retry'}
                        </button>
                      ) : null}
                    </div>
                    <p className="mt-1 text-xs text-muted">Scheduled for: {new Date(r.scheduledFor).toLocaleString()}</p>
                    {r.sentAt ? <p className="text-xs text-[#34d399]">Delivered: {new Date(r.sentAt).toLocaleString()}</p> : null}
                    {r.error ? <p className="text-xs text-danger">Error: {r.error}</p> : null}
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

        <div className="flex shrink-0 justify-end gap-3 border-t border-border px-6 py-4">
          <button type="button" onClick={onClose} className="rounded-xl border border-border px-4 py-2 text-sm font-medium text-ink transition hover:bg-[rgba(255,255,255,0.08)]">
            Close
          </button>
          {onEdit ? (
            <button type="button" onClick={() => onEdit(event)} className="rainbow-btn rounded-xl px-4 py-2 text-sm font-semibold text-white">
              Edit event
            </button>
          ) : null}
        </div>
      </div>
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
