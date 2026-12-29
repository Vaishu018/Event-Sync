import { useMemo, useState } from 'react';
import { eventsExportUrl } from '../lib/api.js';
import ConfirmDialog from './ConfirmDialog.jsx';
import EventDetailModal from './EventDetailModal.jsx';

const CATEGORIES = ['Birthday', 'Anniversary', 'Meeting', 'Company Event', 'Festival', 'Holiday', 'Custom Event'];

const STATUS_STYLES = {
  draft: 'bg-[rgba(148,163,184,0.15)] text-muted',
  active: 'bg-[rgba(56,168,245,0.15)] text-[#38a8f5]',
  completed: 'bg-[rgba(52,211,153,0.15)] text-[#34d399]',
  cancelled: 'bg-[rgba(224,82,82,0.15)] text-[var(--color-danger)]',
};

function todayDateString() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export default function Events({ events, total, filters, onFiltersChange, onAdd, onEdit, onDelete, onCancel, onCancelSeries, onDuplicate, onRetryReminder, employees = [], loading }) {
  const [pendingDeleteId, setPendingDeleteId] = useState(null);
  const [pendingCancelId, setPendingCancelId] = useState(null);
  const [pendingCancelSeriesId, setPendingCancelSeriesId] = useState(null);
  const [viewingEventId, setViewingEventId] = useState(null);
  const pendingDeleteEvent = useMemo(() => events.find((e) => e.id === pendingDeleteId) || null, [events, pendingDeleteId]);
  const pendingCancelEvent = useMemo(() => events.find((e) => e.id === pendingCancelId) || null, [events, pendingCancelId]);
  const pendingCancelSeriesEvent = useMemo(() => events.find((e) => e.id === pendingCancelSeriesId) || null, [events, pendingCancelSeriesId]);
  const viewingEvent = useMemo(() => events.find((e) => e.id === viewingEventId) || null, [events, viewingEventId]);

  const today = todayDateString();
  const upcoming = events.filter((e) => e.eventDate >= today);
  const past = events.filter((e) => e.eventDate < today);

  const page = filters.page || 1;
  const pageSize = filters.pageSize || 20;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  function clearFilters() {
    onFiltersChange({ search: '', category: '', status: '', dateFrom: '', dateTo: '', sortBy: 'eventDate', sortDir: 'asc', page: 1, pageSize });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="glass-card flex flex-wrap items-center gap-4 p-5">
        <div>
          <h3 className="text-base font-semibold text-ink">Events</h3>
          <p className="text-sm text-muted">Create and manage company events, and configure their reminders.</p>
        </div>
        <div className="ml-auto flex shrink-0 gap-2">
          <a
            href={eventsExportUrl(filters)}
            className="rounded-xl border border-border px-4 py-2.5 text-sm font-medium text-ink transition hover:bg-[rgba(255,255,255,0.08)]"
          >
            Export CSV
          </a>
          <button type="button" onClick={onAdd} className="rainbow-btn shrink-0 rounded-xl px-4 py-2.5 text-sm font-semibold text-white">
            + Add event
          </button>
        </div>
      </div>

      <div className="glass-card flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="search"
            value={filters.search}
            onChange={(e) => onFiltersChange({ ...filters, search: e.target.value, page: 1 })}
            placeholder="Search by name, description, or organizer…"
            className="w-full rounded-xl border border-border bg-[rgba(255,255,255,0.06)] px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 sm:max-w-xs"
          />
          <select
            value={filters.category}
            onChange={(e) => onFiltersChange({ ...filters, category: e.target.value, page: 1 })}
            className="rounded-xl border border-border bg-[rgba(255,255,255,0.06)] px-3 py-2 text-sm text-ink"
          >
            <option value="">All categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={filters.status}
            onChange={(e) => onFiltersChange({ ...filters, status: e.target.value, page: 1 })}
            className="rounded-xl border border-border bg-[rgba(255,255,255,0.06)] px-3 py-2 text-sm text-ink"
          >
            <option value="">All statuses</option>
            <option value="draft">Draft</option>
            <option value="active">Active</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>
          <select
            value={`${filters.sortBy || 'eventDate'}:${filters.sortDir || 'asc'}`}
            onChange={(e) => {
              const [sortBy, sortDir] = e.target.value.split(':');
              onFiltersChange({ ...filters, sortBy, sortDir });
            }}
            className="rounded-xl border border-border bg-[rgba(255,255,255,0.06)] px-3 py-2 text-sm text-ink"
          >
            <option value="eventDate:asc">Date (soonest first)</option>
            <option value="eventDate:desc">Date (latest first)</option>
            <option value="createdAt:desc">Recently created</option>
            <option value="name:asc">Name (A-Z)</option>
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs text-muted">
            From
            <input
              type="date"
              value={filters.dateFrom || ''}
              onChange={(e) => onFiltersChange({ ...filters, dateFrom: e.target.value, page: 1 })}
              className="rounded-lg border border-border bg-[rgba(255,255,255,0.06)] px-2 py-1.5 text-xs text-ink"
            />
          </label>
          <label className="flex items-center gap-2 text-xs text-muted">
            To
            <input
              type="date"
              value={filters.dateTo || ''}
              onChange={(e) => onFiltersChange({ ...filters, dateTo: e.target.value, page: 1 })}
              className="rounded-lg border border-border bg-[rgba(255,255,255,0.06)] px-2 py-1.5 text-xs text-ink"
            />
          </label>
          <button type="button" onClick={clearFilters} className="text-xs font-medium text-ink underline underline-offset-2 hover:no-underline">
            Clear all filters
          </button>
          <span className="ml-auto text-xs text-muted">{total} matching event{total === 1 ? '' : 's'}</span>
        </div>
      </div>

      {loading ? (
        <div className="glass-card p-10 text-center text-sm text-muted">Loading…</div>
      ) : events.length === 0 ? (
        <div className="glass-card flex flex-col items-center gap-3 p-16 text-center">
          <span className="text-4xl" aria-hidden="true">
            📅
          </span>
          <h2 className="text-lg font-semibold text-ink">No events found</h2>
          <p className="text-sm text-muted">
            {total === 0 && !filters.search && !filters.category && !filters.status
              ? 'Create your first event to start scheduling reminders.'
              : 'No events match your current filters.'}
          </p>
          <button type="button" onClick={onAdd} className="rainbow-btn mt-2 rounded-xl px-4 py-2 text-sm font-semibold text-white">
            Add event
          </button>
        </div>
      ) : (
        <>
          <EventGroup
            title="Upcoming"
            events={upcoming}
            onEdit={onEdit}
            onDelete={setPendingDeleteId}
            onCancel={setPendingCancelId}
            onCancelSeries={setPendingCancelSeriesId}
            onDuplicate={onDuplicate}
            onView={setViewingEventId}
          />
          <EventGroup
            title="Past"
            events={past}
            onEdit={onEdit}
            onDelete={setPendingDeleteId}
            onCancel={setPendingCancelId}
            onCancelSeries={setPendingCancelSeriesId}
            onDuplicate={onDuplicate}
            onView={setViewingEventId}
          />

          {totalPages > 1 ? (
            <div className="glass-card flex items-center justify-center gap-3 p-3 text-sm">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => onFiltersChange({ ...filters, page: page - 1 })}
                className="rounded-lg border border-border px-3 py-1.5 text-ink transition hover:bg-[rgba(255,255,255,0.08)] disabled:opacity-40"
              >
                Previous
              </button>
              <span className="text-muted">
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => onFiltersChange({ ...filters, page: page + 1 })}
                className="rounded-lg border border-border px-3 py-1.5 text-ink transition hover:bg-[rgba(255,255,255,0.08)] disabled:opacity-40"
              >
                Next
              </button>
            </div>
          ) : null}
        </>
      )}

      {pendingDeleteEvent ? (
        <ConfirmDialog
          title={`Delete "${pendingDeleteEvent.name}"?`}
          description="This permanently removes the event and its scheduled reminders. This can't be undone."
          confirmLabel="Delete"
          danger
          onCancel={() => setPendingDeleteId(null)}
          onConfirm={async () => {
            await onDelete(pendingDeleteEvent.id);
            setPendingDeleteId(null);
          }}
        />
      ) : null}

      {pendingCancelEvent ? (
        <ConfirmDialog
          title={`Cancel "${pendingCancelEvent.name}"?`}
          description="This stops every pending reminder from sending. The event and its history stay on record."
          confirmLabel="Cancel event"
          danger
          onCancel={() => setPendingCancelId(null)}
          onConfirm={async () => {
            await onCancel(pendingCancelEvent.id);
            setPendingCancelId(null);
          }}
        />
      ) : null}

      {pendingCancelSeriesEvent ? (
        <ConfirmDialog
          title={`Cancel "${pendingCancelSeriesEvent.name}" and every later occurrence?`}
          description="This stops pending reminders for this occurrence and every occurrence after it in the series. Earlier occurrences and their history are left alone."
          confirmLabel="Cancel this and future occurrences"
          danger
          onCancel={() => setPendingCancelSeriesId(null)}
          onConfirm={async () => {
            await onCancelSeries(pendingCancelSeriesEvent.id);
            setPendingCancelSeriesId(null);
          }}
        />
      ) : null}

      {viewingEvent ? (
        <EventDetailModal event={viewingEvent} employees={employees} onClose={() => setViewingEventId(null)} onRetryReminder={onRetryReminder} />
      ) : null}
    </div>
  );
}

function EventGroup({ title, events, onEdit, onDelete, onCancel, onCancelSeries, onDuplicate, onView }) {
  if (events.length === 0) return null;
  return (
    <div className="glass-panel overflow-hidden">
      <p className="border-b border-border px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted">
        {title} ({events.length})
      </p>
      <div className="divide-y divide-border/70">
        {events.map((event) => (
          <EventRow
            key={event.id}
            event={event}
            onEdit={onEdit}
            onDelete={onDelete}
            onCancel={onCancel}
            onCancelSeries={onCancelSeries}
            onDuplicate={onDuplicate}
            onView={onView}
          />
        ))}
      </div>
    </div>
  );
}

function EventRow({ event, onEdit, onDelete, onCancel, onCancelSeries, onDuplicate, onView }) {
  const nextReminder = event.reminders
    .filter((r) => r.status === 'scheduled')
    .sort((a, b) => a.scheduledFor.localeCompare(b.scheduledFor))[0];
  const failedCount = event.reminders.filter((r) => r.status === 'failed').length;

  return (
    <div className="flex flex-wrap items-center gap-4 px-4 py-3 transition-colors hover:bg-[rgba(255,255,255,0.04)]">
      <div className="min-w-0 flex-1 cursor-pointer" onClick={() => onView(event.id)}>
        <p className="truncate font-medium text-ink hover:underline">{event.name}</p>
        <p className="truncate text-xs text-muted">
          {event.category} · {event.eventDate}
          {event.eventTime ? ` at ${event.eventTime}` : ''}
          {event.location ? ` · ${event.location}` : ''}
        </p>
      </div>
      <span
        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${
          STATUS_STYLES[event.status] ?? 'bg-[rgba(255,255,255,0.08)] text-muted'
        }`}
      >
        {event.status}
      </span>
      <div className="w-44 shrink-0 text-xs text-muted">
        {event.reminders.length === 0
          ? 'No reminders'
          : nextReminder
            ? `Next reminder: ${new Date(nextReminder.scheduledFor).toLocaleString()}`
            : failedCount > 0
              ? `${failedCount} failed reminder(s)`
              : `${event.reminders.length} reminder(s), none pending`}
      </div>
      <div className="flex shrink-0 gap-1.5">
        <ActionButton label="View details" onClick={() => onView(event.id)} tone="bg-blue-500/15 text-blue-600 hover:bg-blue-500 hover:text-white">
          👁
        </ActionButton>
        <ActionButton label="Edit" onClick={() => onEdit(event)} tone="bg-violet-500/15 text-violet-600 hover:bg-violet-500 hover:text-white">
          ✎
        </ActionButton>
        <ActionButton label="Duplicate" onClick={() => onDuplicate(event.id)} tone="bg-amber-500/15 text-amber-600 hover:bg-amber-500 hover:text-white">
          ⧉
        </ActionButton>
        {event.status !== 'cancelled' ? (
          <ActionButton label="Cancel event" onClick={() => onCancel(event.id)} tone="bg-orange-500/15 text-orange-600 hover:bg-orange-500 hover:text-white">
            ⊘
          </ActionButton>
        ) : null}
        {event.status !== 'cancelled' && event.seriesId ? (
          <ActionButton
            label="Cancel this and future occurrences"
            onClick={() => onCancelSeries(event.id)}
            tone="bg-rose-500/15 text-rose-600 hover:bg-rose-500 hover:text-white"
          >
            ⊘⊘
          </ActionButton>
        ) : null}
        <ActionButton label="Delete" onClick={() => onDelete(event.id)} tone="bg-red-500/15 text-red-600 hover:bg-red-500 hover:text-white">
          🗑
        </ActionButton>
      </div>
    </div>
  );
}

function ActionButton({ label, onClick, tone, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`rounded-lg p-2 text-base transition-all hover:scale-110 hover:shadow-md ${tone}`}
    >
      {children}
    </button>
  );
}
