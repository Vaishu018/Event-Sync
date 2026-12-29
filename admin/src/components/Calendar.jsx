import { useCallback, useEffect, useMemo, useState } from 'react';
import CalendarEventPanel from './CalendarEventPanel.jsx';
import CalendarFilterBar, { emptyCalendarFilters, isCalendarFilterActive } from './CalendarFilterBar.jsx';
import CalendarMonthGrid from './CalendarMonthGrid.jsx';
import CalendarTimeGrid from './CalendarTimeGrid.jsx';
import EventFormModal from './EventFormModal.jsx';
import FindMeetingTimeModal from './FindMeetingTimeModal.jsx';
import QuickAddEventModal from './QuickAddEventModal.jsx';
import MiniMonthPicker from './MiniMonthPicker.jsx';
import { useToast } from './ToastProvider.jsx';
import * as api from '../lib/api.js';
import {
  addDays,
  computeVirtualBirthdayEvents,
  eventAttendeeIds,
  findConflict,
  formatDayHeading,
  formatMonthYear,
  getMonthGridDays,
  getWeekDays,
  minutesToTimeString,
  parseDateKey,
  timeToMinutes,
  toDateKey,
} from '../lib/calendarUtils.js';

const VIEW_MODES = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
];

export default function Calendar({ employees, departments, posterTemplates, messageTemplates, allTags }) {
  const notify = useToast();
  const [viewMode, setViewMode] = useState('week');
  const [anchorDate, setAnchorDate] = useState(() => new Date());
  const [selectedDate, setSelectedDate] = useState(() => new Date());
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [viewingEventId, setViewingEventId] = useState(null);
  const [formEvent, setFormEvent] = useState(undefined); // undefined = closed, null = add, object = edit
  const [formInitialValues, setFormInitialValues] = useState(undefined);
  const [filters, setFilters] = useState(emptyCalendarFilters);
  const [findMeetingOpen, setFindMeetingOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddInitialValues, setQuickAddInitialValues] = useState(null);

  const range = useMemo(() => {
    if (viewMode === 'month') {
      const days = getMonthGridDays(anchorDate);
      return { from: days[0], to: days[days.length - 1] };
    }
    if (viewMode === 'week') {
      const days = getWeekDays(anchorDate);
      return { from: days[0], to: days[days.length - 1] };
    }
    return { from: anchorDate, to: anchorDate };
  }, [viewMode, anchorDate]);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    try {
      const { events: result } = await api.listEvents({ dateFrom: toDateKey(range.from), dateTo: toDateKey(range.to) });
      setEvents(result);
    } catch (err) {
      notify(err.message || 'Could not load calendar events.', 'error');
    } finally {
      setLoading(false);
    }
  }, [range, notify]);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  const allDisplayEvents = useMemo(() => {
    const birthdays = computeVirtualBirthdayEvents(employees, range.from, range.to);
    return [...events, ...birthdays];
  }, [events, employees, range]);

  const filteredEvents = useMemo(() => {
    const needle = filters.search.trim().toLowerCase();
    return allDisplayEvents.filter((event) => {
      if (filters.category && event.category !== filters.category) return false;
      if (filters.status && event.status !== filters.status) return false;
      if (filters.priority && event.priority !== filters.priority) return false;
      if (filters.ownerId && event.ownerId !== filters.ownerId) return false;
      if (filters.attendeeId && !eventAttendeeIds(event).has(filters.attendeeId)) return false;
      if (filters.reminders === 'with' && (event.reminders?.length ?? 0) === 0) return false;
      if (filters.reminders === 'without' && (event.reminders?.length ?? 0) > 0) return false;
      if (needle) {
        const attendeeNames = event.recipients
          ?.filter((r) => r.type === 'employee')
          .map((r) => employees.find((e) => e.id === r.value)?.fullName || '')
          .join(' ')
          .toLowerCase();
        const haystack = `${event.name} ${event.description || ''} ${event.organizer || ''} ${attendeeNames || ''}`.toLowerCase();
        if (!haystack.includes(needle)) return false;
      }
      return true;
    });
  }, [allDisplayEvents, filters, employees]);

  const eventsByDate = useMemo(() => {
    const map = new Map();
    for (const event of filteredEvents) {
      const list = map.get(event.eventDate) || [];
      list.push(event);
      map.set(event.eventDate, list);
    }
    return map;
  }, [filteredEvents]);

  const viewingEvent = filteredEvents.find((e) => e.id === viewingEventId) || null;

  function navigate(delta) {
    if (viewMode === 'month') setAnchorDate((d) => new Date(d.getFullYear(), d.getMonth() + delta, 1));
    else if (viewMode === 'week') setAnchorDate((d) => addDays(d, delta * 7));
    else setAnchorDate((d) => addDays(d, delta));
  }

  function goToday() {
    setAnchorDate(new Date());
  }

  function drillIntoDay(day) {
    setAnchorDate(day);
    setSelectedDate(day);
    setViewMode('day');
  }

  function openCreateAt(day, time) {
    setSelectedDate(day);
    setQuickAddInitialValues({ eventDate: toDateKey(day), eventTime: time || '' });
    setQuickAddOpen(true);
  }

  function handlePickMeetingSlot(slot, attendeeIds) {
    setFindMeetingOpen(false);
    setFormInitialValues({
      eventDate: slot.date,
      eventTime: slot.startTime,
      endDate: slot.date,
      endTime: slot.endTime,
      recipients: attendeeIds.map((id) => ({ type: 'employee', value: id })),
    });
    setFormEvent(null);
  }

  async function handleCreateEvent(input) {
    try {
      await api.createEvent(input);
      notify('Event created.');
      await loadEvents();
      return true;
    } catch (err) {
      notify(err.message || 'Could not save the event. Please try again.', 'error');
      return false;
    }
  }

  async function handleUpdateEvent(id, input) {
    try {
      await api.updateEvent(id, input);
      notify('Event updated.');
      await loadEvents();
      return true;
    } catch (err) {
      notify(err.message || 'Could not save the event. Please try again.', 'error');
      return false;
    }
  }

  async function handleEventChange({ eventId, mode, newDate, newStartTime, newEndTime }) {
    const event = events.find((e) => e.id === eventId);
    if (!event) return;

    let payload;
    if (mode === 'resize') {
      payload = { eventDate: event.eventDate, eventTime: event.eventTime, endDate: event.eventDate, endTime: newEndTime };
    } else {
      const dayDelta = Math.round((parseDateKey(newDate) - parseDateKey(event.eventDate)) / 86400000);
      const sameDaySpan = event.endDate === event.eventDate;
      let newEnd = event.endTime;
      if (sameDaySpan && event.endTime) {
        const durationMinutes = timeToMinutes(event.endTime) - timeToMinutes(event.eventTime);
        newEnd = minutesToTimeString(timeToMinutes(newStartTime) + durationMinutes);
      }
      payload = {
        eventDate: newDate,
        eventTime: newStartTime,
        endDate: event.endDate ? toDateKey(addDays(parseDateKey(event.endDate), dayDelta)) : null,
        endTime: newEnd,
      };
    }

    const conflict = findConflict(event, payload.eventDate, payload.eventTime, payload.endTime, events);
    if (conflict && !window.confirm(`This overlaps with "${conflict.name}" for a shared attendee/owner. Move anyway?`)) {
      return;
    }

    await handleUpdateEvent(eventId, payload);
  }

  const heading = viewMode === 'month' ? formatMonthYear(anchorDate) : viewMode === 'week' ? formatMonthYear(anchorDate) : formatDayHeading(anchorDate);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="glass-card flex flex-wrap items-center gap-3 p-4">
        <div className="flex items-center gap-2">
          <button type="button" onClick={goToday} className="rounded-xl border border-border px-3 py-2 text-sm font-medium text-ink transition hover:bg-[rgba(255,255,255,0.08)]">
            Today
          </button>
          <button
            type="button"
            onClick={() => navigate(-1)}
            aria-label="Previous"
            className="rounded-xl border border-border px-2.5 py-2 text-ink transition hover:bg-[rgba(255,255,255,0.08)]"
          >
            &lsaquo;
          </button>
          <button
            type="button"
            onClick={() => navigate(1)}
            aria-label="Next"
            className="rounded-xl border border-border px-2.5 py-2 text-ink transition hover:bg-[rgba(255,255,255,0.08)]"
          >
            &rsaquo;
          </button>
          <p className="ml-1 text-base font-semibold text-ink">{heading}</p>
        </div>

        <div className="ml-auto flex items-center gap-2">
          <div className="flex rounded-xl border border-border p-0.5">
            {VIEW_MODES.map((mode) => (
              <button
                key={mode.value}
                type="button"
                onClick={() => setViewMode(mode.value)}
                className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                  viewMode === mode.value ? 'rainbow-btn text-white' : 'text-muted hover:text-ink'
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setFindMeetingOpen(true)}
            className="shrink-0 rounded-xl border border-border px-3 py-2 text-sm font-medium text-ink transition hover:bg-[rgba(255,255,255,0.08)]"
          >
            Find event slots
          </button>
          <button
            type="button"
            onClick={() => {
              setQuickAddInitialValues({ eventDate: toDateKey(anchorDate) });
              setQuickAddOpen(true);
            }}
            className="rainbow-btn shrink-0 rounded-xl px-4 py-2 text-sm font-semibold text-white"
          >
            + Create Event
          </button>
        </div>
      </div>

      <div className="glass-card p-4">
        <CalendarFilterBar filters={filters} onChange={setFilters} employees={employees} />
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[1fr_260px]">
        <div className="glass-card flex min-h-0 flex-1 flex-col p-4">
          {loading ? (
            <div className="flex flex-1 items-center justify-center text-sm text-muted">Loading…</div>
          ) : (
            <>
              {/* An empty state that REPLACED the grid used to also block slot-click-to-create --
                  exactly when it's needed most. Show it as a note above the (still-interactive) grid instead. */}
              {filteredEvents.length === 0 ? (
                <div className="mb-3 flex items-center gap-2 rounded-xl border border-border/60 bg-[rgba(255,255,255,0.03)] px-3 py-2 text-xs text-muted">
                  <span aria-hidden="true">🗓️</span>
                  {isCalendarFilterActive(filters)
                    ? 'No events match your current search/filters.'
                    : 'Nothing on the calendar for this range yet -- click a date or time slot to add something.'}
                </div>
              ) : null}
              {viewMode === 'month' ? (
                <CalendarMonthGrid
                  anchorDate={anchorDate}
                  eventsByDate={eventsByDate}
                  onSelectEvent={(e) => setViewingEventId(e.id)}
                  onDrillIntoDay={drillIntoDay}
                  onSlotClick={(day) => openCreateAt(day)}
                  onMoveEvent={(eventId, newDateKey) => handleEventChange({ eventId, mode: 'move', newDate: newDateKey, newStartTime: events.find((e) => e.id === eventId)?.eventTime })}
                  selectedDate={selectedDate}
                />
              ) : (
                <CalendarTimeGrid
                  days={viewMode === 'week' ? getWeekDays(anchorDate) : [anchorDate]}
                  eventsByDate={eventsByDate}
                  onSelectEvent={(e) => setViewingEventId(e.id)}
                  onSlotClick={(day, time) => openCreateAt(day, time)}
                  onEventChange={handleEventChange}
                />
              )}
            </>
          )}
        </div>

        <div className="hidden lg:flex lg:flex-col lg:gap-3">
          <MiniMonthPicker
            month={anchorDate}
            selectedDate={selectedDate}
            onSelectDate={(day) => {
              setAnchorDate(day);
              setSelectedDate(day);
            }}
            onChangeMonth={setAnchorDate}
          />
        </div>
      </div>

      {viewingEvent ? (
        <CalendarEventPanel
          event={viewingEvent}
          employees={employees}
          onClose={() => setViewingEventId(null)}
          onChanged={loadEvents}
          onEdit={(e) => {
            setViewingEventId(null);
            setFormInitialValues(undefined);
            setFormEvent(e);
          }}
        />
      ) : null}

      {quickAddOpen ? (
        <QuickAddEventModal initialValues={quickAddInitialValues} onClose={() => setQuickAddOpen(false)} onSubmit={handleCreateEvent} />
      ) : null}

      {findMeetingOpen ? (
        <FindMeetingTimeModal employees={employees} onClose={() => setFindMeetingOpen(false)} onPickSlot={handlePickMeetingSlot} />
      ) : null}

      {formEvent !== undefined ? (
        <EventFormModal
          event={formEvent}
          initialValues={formInitialValues}
          employees={employees}
          departments={departments}
          posterTemplates={posterTemplates}
          messageTemplates={messageTemplates}
          allTags={allTags}
          onClose={() => setFormEvent(undefined)}
          onSubmit={(input) => (formEvent ? handleUpdateEvent(formEvent.id, input) : handleCreateEvent(input))}
        />
      ) : null}
    </div>
  );
}
