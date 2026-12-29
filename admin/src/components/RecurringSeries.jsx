import { useCallback, useEffect, useMemo, useState } from 'react';
import * as api from '../lib/api.js';
import ConfirmDialog from './ConfirmDialog.jsx';
import EventDetailModal from './EventDetailModal.jsx';
import EventFormModal from './EventFormModal.jsx';
import { useToast } from './ToastProvider.jsx';

const STATUS_BADGE = {
  draft: 'bg-[rgba(148,163,184,0.15)] text-muted',
  active: 'bg-[rgba(56,168,245,0.15)] text-[#38a8f5]',
  completed: 'bg-[rgba(52,211,153,0.15)] text-[#34d399]',
  cancelled: 'bg-[rgba(224,82,82,0.15)] text-[var(--color-danger)]',
};

const FREQUENCY_UNIT = { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' };

function formatRecurrenceRule(rule) {
  if (!rule) return 'One-time';
  const unit = FREQUENCY_UNIT[rule.frequency] || rule.frequency;
  const every = rule.interval > 1 ? `Every ${rule.interval} ${unit}s` : `Every ${unit}`;
  if (rule.endType === 'until_date' && rule.endDate) return `${every}, until ${rule.endDate}`;
  if (rule.endType === 'after_count' && rule.endCount) return `${every}, ${rule.endCount} occurrence(s)`;
  return `${every}, no end date set`;
}

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Groups the recurring events Phase C already generates (sharing a seriesId) into one
 * card per series, instead of leaving them scattered across the flat Events list.
 * Frontend-only: reuses GET /api/events (unpaginated when no page/pageSize is passed --
 * the same thing Calendar.jsx already relies on) and the existing cancel-series/edit/delete
 * actions, same as the Events page.
 */
export default function RecurringSeries({ employees = [] }) {
  const notify = useToast();
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expandedSeriesId, setExpandedSeriesId] = useState(null);
  const [viewingEventId, setViewingEventId] = useState(null);
  const [formEvent, setFormEvent] = useState(undefined);
  const [pendingCancelSeriesId, setPendingCancelSeriesId] = useState(null);
  const [pendingDeleteId, setPendingDeleteId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { events: all } = await api.listEvents({});
      setEvents(all);
    } catch (err) {
      notify(err.message || 'Could not load recurring series.', 'error');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  const series = useMemo(() => {
    const groups = new Map();
    for (const event of events) {
      if (!event.seriesId) continue;
      const list = groups.get(event.seriesId) || [];
      list.push(event);
      groups.set(event.seriesId, list);
    }
    const today = todayKey();
    return Array.from(groups.entries())
      .map(([seriesId, occurrences]) => {
        const sorted = occurrences.slice().sort((a, b) => a.eventDate.localeCompare(b.eventDate));
        const first = sorted[0];
        const next = sorted.find((e) => e.eventDate >= today && e.status !== 'cancelled') || null;
        const statusCounts = sorted.reduce((acc, e) => {
          acc[e.status] = (acc[e.status] || 0) + 1;
          return acc;
        }, {});
        return { seriesId, name: first.name, category: first.category, rule: first.recurrence, occurrences: sorted, next, statusCounts };
      })
      .sort((a, b) => {
        if (a.next && b.next) return a.next.eventDate.localeCompare(b.next.eventDate);
        if (a.next) return -1;
        if (b.next) return 1;
        return b.occurrences[0].eventDate.localeCompare(a.occurrences[0].eventDate);
      });
  }, [events]);

  const viewingEvent = events.find((e) => e.id === viewingEventId) || null;
  const pendingCancelSeries = series.find((s) => s.seriesId === pendingCancelSeriesId) || null;
  const pendingDeleteEvent = events.find((e) => e.id === pendingDeleteId) || null;
  const nonCancellableCount = pendingCancelSeries?.occurrences.filter((e) => e.status === 'cancelled' || e.status === 'completed').length ?? 0;

  async function handleUpdateEvent(id, input) {
    try {
      await api.updateEvent(id, input);
      notify('Event updated.');
      await load();
      return true;
    } catch (err) {
      notify(err.message || 'Could not save the event. Please try again.', 'error');
      return false;
    }
  }

  async function handleCancelSeries() {
    const target = pendingCancelSeries;
    setPendingCancelSeriesId(null);
    if (!target) return;
    try {
      // Cancels the given occurrence and every later one in the series -- calling it on
      // the FIRST occurrence covers the whole (not-yet-cancelled/completed) series.
      const { cancelled } = await api.cancelEventSeries(target.occurrences[0].id);
      notify(`Cancelled ${cancelled} occurrence(s) in this series.`);
      await load();
    } catch (err) {
      notify(err.message || 'Could not cancel this series. Please try again.', 'error');
    }
  }

  async function handleDeleteOccurrence() {
    const id = pendingDeleteId;
    setPendingDeleteId(null);
    try {
      await api.deleteEvent(id);
      notify('Occurrence deleted.');
      await load();
    } catch (err) {
      notify(err.message || 'Could not delete this occurrence. Please try again.', 'error');
    }
  }

  if (loading) {
    return <div className="flex items-center justify-center py-16 text-sm text-muted">Loading…</div>;
  }

  if (series.length === 0) {
    return (
      <div className="glass-card flex flex-col items-center justify-center gap-2 p-10 text-center">
        <span className="text-3xl" aria-hidden="true">
          🔁
        </span>
        <p className="text-sm font-medium text-ink">No recurring series yet</p>
        <p className="text-xs text-muted">Create an event with "This event repeats" turned on, and it'll show up here.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {series.map((s) => {
        const expanded = expandedSeriesId === s.seriesId;
        return (
          <div key={s.seriesId} className="glass-card flex flex-col gap-3 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <button type="button" onClick={() => setExpandedSeriesId(expanded ? null : s.seriesId)} className="flex min-w-0 flex-1 items-start gap-2 text-left">
                <span className="mt-0.5 text-muted">{expanded ? '▾' : '▸'}</span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-ink">{s.name}</p>
                  <p className="text-xs text-muted">
                    {s.category} · {formatRecurrenceRule(s.rule)}
                  </p>
                </div>
              </button>
              <div className="flex shrink-0 items-center gap-3 text-right">
                <div>
                  <p className="text-xs text-muted">{s.occurrences.length} occurrence(s)</p>
                  <p className="text-xs font-medium text-ink">{s.next ? `Next: ${s.next.eventDate}${s.next.eventTime ? ` at ${s.next.eventTime}` : ''}` : 'No upcoming occurrence'}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingCancelSeriesId(s.seriesId)}
                  className="shrink-0 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-ink transition hover:bg-[rgba(255,255,255,0.08)]"
                >
                  Cancel series
                </button>
              </div>
            </div>

            {expanded ? (
              <div className="flex flex-col gap-1.5 border-t border-border/60 pt-3">
                {s.occurrences.map((e) => (
                  <div key={e.id} className="flex items-center gap-3 rounded-lg px-2 py-1.5 transition hover:bg-[rgba(255,255,255,0.04)]">
                    <button type="button" onClick={() => setViewingEventId(e.id)} className="min-w-0 flex-1 text-left text-sm text-ink hover:underline">
                      {e.eventDate}
                      {e.eventTime ? ` at ${e.eventTime}` : ''}
                    </button>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${STATUS_BADGE[e.status] || STATUS_BADGE.draft}`}>{e.status}</span>
                    <button type="button" onClick={() => setFormEvent(e)} className="rounded-lg border border-border px-2 py-1 text-xs font-medium text-ink transition hover:bg-[rgba(255,255,255,0.08)]">
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDeleteId(e.id)}
                      className="rounded-lg border border-border px-2 py-1 text-xs font-medium text-ink transition hover:bg-[rgba(255,255,255,0.08)] hover:text-danger"
                    >
                      Delete
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        );
      })}

      {viewingEvent ? (
        <EventDetailModal
          event={viewingEvent}
          employees={employees}
          onClose={() => setViewingEventId(null)}
          onEdit={(e) => {
            setViewingEventId(null);
            setFormEvent(e);
          }}
        />
      ) : null}

      {formEvent !== undefined ? (
        <EventFormModal event={formEvent} employees={employees} onClose={() => setFormEvent(undefined)} onSubmit={(input) => handleUpdateEvent(formEvent.id, input)} />
      ) : null}

      {pendingCancelSeries ? (
        <ConfirmDialog
          title={`Cancel "${pendingCancelSeries.name}"?`}
          description={`This stops pending reminders for every not-yet-cancelled/completed occurrence in this series (${
            pendingCancelSeries.occurrences.length - nonCancellableCount
          } of ${pendingCancelSeries.occurrences.length}). Already-sent or already-cancelled occurrences are left alone.`}
          confirmLabel="Cancel series"
          danger
          onCancel={() => setPendingCancelSeriesId(null)}
          onConfirm={handleCancelSeries}
        />
      ) : null}

      {pendingDeleteEvent ? (
        <ConfirmDialog
          title={`Delete "${pendingDeleteEvent.name}"?`}
          description={`This permanently removes this occurrence (${pendingDeleteEvent.eventDate}) and its scheduled reminders. This can't be undone.`}
          confirmLabel="Delete"
          danger
          onCancel={() => setPendingDeleteId(null)}
          onConfirm={handleDeleteOccurrence}
        />
      ) : null}
    </div>
  );
}
