import { useEffect, useState } from 'react';
import { minutesToTimeString, timeToMinutes, toDateKey } from '../lib/calendarUtils.js';

const REPEAT_OPTIONS = [
  { value: 'never', label: "Doesn't repeat" },
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
];

const inputClasses =
  'w-full rounded-xl border border-border bg-[rgba(255,255,255,0.06)] px-3 py-2 text-sm text-ink outline-none transition focus-visible:ring-2 focus-visible:ring-indigo-400';

/**
 * A deliberately minimal "add an appointment" modal -- the fast path for Month/Day/Week
 * slot-clicks and the "+ Create Event" button. The full EventFormModal (attendees,
 * reminders list, attachments, prep tasks, full recurrence rules) stays untouched and is
 * still reachable from "Edit" on an existing event; this one only ever creates.
 *
 * No reminder field here on purpose: this app's event rules require >=1 recipient to ever
 * reach "active" status, and only "active" events get their reminders fired (both are
 * deliberate, tested rules -- see tests/eventService.test.ts and
 * tests/eventReminderProcessor.test.ts's "draft event" case). Since this modal has no
 * attendee picker, its events always stay "draft", so a reminder offered here could never
 * actually fire. Add attendees via "Edit" (the full form) if you need a working reminder.
 */
export default function QuickAddEventModal({ initialValues, onClose, onSubmit }) {
  const defaultDate = initialValues?.eventDate || toDateKey(new Date());
  const defaultStart = initialValues?.eventTime || '';
  // Leave it blank (forcing the required-field check) rather than silently clamping to a
  // shorter-than-requested default when the start time is within 30 minutes of midnight.
  const defaultEndMinutes = defaultStart ? timeToMinutes(defaultStart) + 30 : null;
  const defaultEnd = defaultEndMinutes !== null && defaultEndMinutes <= 23 * 60 + 59 ? minutesToTimeString(defaultEndMinutes) : '';

  const [title, setTitle] = useState('');
  const [date, setDate] = useState(defaultDate);
  const [startTime, setStartTime] = useState(defaultStart);
  const [endTime, setEndTime] = useState(defaultEnd);
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [repeat, setRepeat] = useState('never');
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  function validate() {
    const next = {};
    if (!title.trim()) next.title = 'Event title is required.';
    if (!date) next.date = 'Date is required.';
    if (!startTime) next.startTime = 'Start time is required.';
    if (!endTime) next.endTime = 'End time is required.';
    if (startTime && endTime && endTime <= startTime) {
      next.endTime = 'End time must be after the start time.';
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function handleSave(e) {
    e.preventDefault();
    if (saving) return;
    if (!validate()) return;

    const input = {
      name: title.trim(),
      category: 'Custom Event',
      eventDate: date,
      eventTime: startTime,
      endDate: date,
      endTime,
      description: description.trim() || null,
      organizer: null,
      location: location.trim() || null,
      priority: 'normal',
      // Quick-add events have no recipients, and the backend blocks "active" status
      // without at least one recipient (it's meant to guarantee reminders have someone
      // to notify). "draft" has no such requirement and still shows/edits/deletes normally.
      status: 'draft',
      posterTemplateId: null,
      messageTemplateId: null,
      meetingUrl: null,
      isAllDay: false,
      tags: [],
      ownerId: null,
      recurrence:
        repeat === 'never'
          ? null
          : { frequency: repeat, interval: 1, endType: 'after_count', endCount: 12, endDate: null },
      recipients: [],
      reminders: [],
    };

    setSaving(true);
    const ok = await onSubmit(input);
    setSaving(false);
    if (ok) onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form
        onSubmit={handleSave}
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-add-title"
        className="glass-panel box-border flex max-h-[85vh] w-full max-w-sm flex-col overflow-hidden"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-border px-5 py-4">
          <h2 id="quick-add-title" className="text-base font-semibold text-ink">
            Add event
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="text-xl leading-none text-muted transition hover:text-ink">
            &times;
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-5 py-4">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-muted">Event title</span>
            <input
              type="text"
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Dentist appointment"
              className={`${inputClasses} ${errors.title ? 'border-danger' : ''}`}
            />
            {errors.title ? <span className="text-xs text-danger">{errors.title}</span> : null}
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-muted">Date</span>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`${inputClasses} ${errors.date ? 'border-danger' : ''}`} />
            {errors.date ? <span className="text-xs text-danger">{errors.date}</span> : null}
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-muted">Start time</span>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className={`${inputClasses} ${errors.startTime ? 'border-danger' : ''}`}
              />
              {errors.startTime ? <span className="text-xs text-danger">{errors.startTime}</span> : null}
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-muted">End time</span>
              <input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className={`${inputClasses} ${errors.endTime ? 'border-danger' : ''}`}
              />
              {errors.endTime ? <span className="text-xs text-danger">{errors.endTime}</span> : null}
            </label>
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-muted">Description (optional)</span>
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} className={inputClasses} />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-muted">Location (optional)</span>
            <input type="text" value={location} onChange={(e) => setLocation(e.target.value)} className={inputClasses} />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold text-muted">Repeat</span>
            <select value={repeat} onChange={(e) => setRepeat(e.target.value)} className={inputClasses}>
              {REPEAT_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex shrink-0 items-center justify-end gap-3 border-t border-border px-5 py-4">
          <button type="button" onClick={onClose} className="rounded-xl border border-border px-4 py-2 text-sm font-medium text-ink transition hover:bg-[rgba(255,255,255,0.08)]">
            Cancel
          </button>
          <button type="submit" disabled={saving} className="rainbow-btn rounded-xl px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
            {saving ? 'Saving…' : 'Save event'}
          </button>
        </div>
      </form>
    </div>
  );
}
