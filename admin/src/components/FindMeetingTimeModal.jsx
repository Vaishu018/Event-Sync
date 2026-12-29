import { useState } from 'react';
import EmployeeSearchSelect from './EmployeeSearchSelect.jsx';
import Spinner from './Spinner.jsx';
import * as api from '../lib/api.js';
import { addDays, findAvailableSlots, toDateKey } from '../lib/calendarUtils.js';

const DURATIONS = [15, 30, 45, 60, 90, 120];
const SEARCH_WINDOWS = [
  { value: 3, label: 'Next 3 days' },
  { value: 7, label: 'Next 7 days' },
  { value: 14, label: 'Next 14 days' },
];

/**
 * Standalone "find event slots" helper -- scans existing events (via the same
 * GET /api/events?dateFrom&dateTo the rest of the Calendar already uses) for open
 * slots across the chosen attendees. Picking a slot hands it back to the caller,
 * which prefills the normal Create Event form (category included) with that slot
 * and those attendees; this modal never creates anything itself.
 */
export default function FindMeetingTimeModal({ employees, onClose, onPickSlot }) {
  const [attendeeIds, setAttendeeIds] = useState([]);
  const [duration, setDuration] = useState(30);
  const [windowDays, setWindowDays] = useState(7);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [results, setResults] = useState(null);

  function addAttendee(id) {
    if (!id || attendeeIds.includes(id)) return;
    setAttendeeIds((prev) => [...prev, id]);
    setResults(null);
  }
  function removeAttendee(id) {
    setAttendeeIds((prev) => prev.filter((a) => a !== id));
    setResults(null);
  }

  async function handleSearch() {
    if (attendeeIds.length === 0) {
      setError('Add at least one attendee to search.');
      return;
    }
    setError(null);
    setLoading(true);
    setResults(null);
    try {
      const from = new Date();
      const to = addDays(from, windowDays);
      const { events } = await api.listEvents({ dateFrom: toDateKey(from), dateTo: toDateKey(to) });
      setResults(findAvailableSlots(attendeeIds, Number(duration), from, to, events));
    } catch (err) {
      setError(err.message || 'Could not search for a meeting time.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="find-meeting-title" className="glass-panel box-border flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden">
        <div className="flex shrink-0 items-center justify-between border-b border-border px-5 py-4">
          <h2 id="find-meeting-title" className="text-base font-semibold text-ink">
            Find event slots
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="text-xl leading-none text-muted transition hover:text-ink">
            &times;
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold text-muted">Attendees</span>
            {attendeeIds.length === 0 ? <p className="text-xs text-muted">No attendees added yet.</p> : null}
            <div className="flex flex-wrap gap-1.5">
              {attendeeIds.map((id) => {
                const emp = employees.find((e) => e.id === id);
                return (
                  <span key={id} className="flex items-center gap-1 rounded-full border border-border/60 bg-[rgba(255,255,255,0.05)] px-2.5 py-1 text-xs text-ink">
                    {emp?.fullName || id}
                    <button type="button" onClick={() => removeAttendee(id)} aria-label={`Remove ${emp?.fullName || id}`} className="text-muted hover:text-danger">
                      &times;
                    </button>
                  </span>
                );
              })}
            </div>
            <EmployeeSearchSelect
              key={attendeeIds.length}
              employees={employees.filter((e) => !attendeeIds.includes(e.id))}
              value=""
              onChange={addAttendee}
              placeholder="Add an attendee…"
              inputClassName="w-full rounded-xl border border-border bg-[rgba(255,255,255,0.06)] px-3 py-2 text-sm text-ink outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-muted">Duration</span>
              <select
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                className="rounded-xl border border-border bg-[rgba(255,255,255,0.06)] px-2.5 py-2 text-sm text-ink outline-none"
              >
                {DURATIONS.map((d) => (
                  <option key={d} value={d}>
                    {d} min
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-muted">Search window</span>
              <select
                value={windowDays}
                onChange={(e) => setWindowDays(Number(e.target.value))}
                className="rounded-xl border border-border bg-[rgba(255,255,255,0.06)] px-2.5 py-2 text-sm text-ink outline-none"
              >
                {SEARCH_WINDOWS.map((w) => (
                  <option key={w.value} value={w.value}>
                    {w.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {error ? <p className="text-xs text-danger">{error}</p> : null}

          <button
            type="button"
            onClick={handleSearch}
            disabled={loading}
            className="rainbow-btn flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
          >
            {loading ? <Spinner size={14} /> : null}
            {loading ? 'Searching…' : 'Search'}
          </button>

          {results !== null ? (
            <div className="flex flex-col gap-2 border-t border-border/60 pt-3">
              <span className="text-xs font-semibold text-muted">
                {results.length > 0 ? `${results.length} open slot(s) found` : 'No open slots in this window -- try fewer attendees or a wider search.'}
              </span>
              {results.map((slot) => (
                <button
                  key={`${slot.date}-${slot.startTime}`}
                  type="button"
                  onClick={() => onPickSlot(slot, attendeeIds)}
                  className="flex items-center justify-between rounded-xl border border-border/60 bg-[rgba(255,255,255,0.03)] px-3 py-2 text-left text-sm text-ink transition hover:bg-[rgba(255,255,255,0.08)]"
                >
                  <span>{slot.date}</span>
                  <span className="text-muted">
                    {slot.startTime} – {slot.endTime}
                  </span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
