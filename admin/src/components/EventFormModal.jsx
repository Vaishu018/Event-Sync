import { useEffect, useMemo, useRef, useState } from 'react';
import AgendaItemsPanel from './AgendaItemsPanel.jsx';
import AttachmentsPanel from './AttachmentsPanel.jsx';
import EmployeeSearchSelect from './EmployeeSearchSelect.jsx';
import PreparationTasksPanel from './PreparationTasksPanel.jsx';
import Spinner from './Spinner.jsx';
import TagInput from './TagInput.jsx';
import * as api from '../lib/api.js';

const CATEGORIES = ['Birthday', 'Anniversary', 'Meeting', 'Company Event', 'Festival', 'Holiday', 'Custom Event'];
const STATUSES = [
  { value: 'draft', label: 'Draft' },
  { value: 'active', label: 'Active' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];
const PRIORITIES = [
  { value: 'low', label: 'Low' },
  { value: 'normal', label: 'Normal' },
  { value: 'high', label: 'High' },
  { value: 'urgent', label: 'Urgent' },
];
const REMINDER_OFFSETS = [
  { value: 'at_event_time', label: 'At the event time' },
  { value: '15_min_before', label: '15 minutes before' },
  { value: '30_min_before', label: '30 minutes before' },
  { value: '1_hour_before', label: '1 hour before' },
  { value: 'on_day', label: 'On the event day' },
  { value: '1_day_before', label: '1 day before' },
  { value: '3_days_before', label: '3 days before' },
  { value: '7_days_before', label: '7 days before' },
  { value: 'custom', label: 'Custom date & time' },
];
const SUB_HOUR_OFFSETS = new Set(['15_min_before', '30_min_before', '1_hour_before']);

const emptyForm = {
  name: '',
  category: 'Meeting',
  eventDate: '',
  eventTime: '',
  endDate: '',
  endTime: '',
  description: '',
  organizer: '',
  location: '',
  priority: 'normal',
  status: 'draft',
  posterTemplateId: '',
  messageTemplateId: '',
  meetingUrl: '',
  isAllDay: false,
  tags: [],
  ownerId: '',
  repeats: false,
  recurrenceFrequency: 'weekly',
  recurrenceInterval: 1,
  recurrenceEndType: 'after_count',
  recurrenceEndCount: 10,
  recurrenceEndDate: '',
};

function fieldsFromEvent(event) {
  if (!event) return emptyForm;
  return {
    name: event.name,
    category: event.category,
    eventDate: event.eventDate,
    eventTime: event.eventTime || '',
    endDate: event.endDate || '',
    endTime: event.endTime || '',
    description: event.description || '',
    organizer: event.organizer || '',
    location: event.location || '',
    priority: event.priority || 'normal',
    status: event.status,
    posterTemplateId: event.posterTemplateId || '',
    messageTemplateId: event.messageTemplateId || '',
    meetingUrl: event.meetingUrl || '',
    isAllDay: event.isAllDay || false,
    tags: event.tags || [],
    ownerId: event.ownerId || '',
  };
}

function recipientsFromEvent(event) {
  if (!event || event.recipients.length === 0) return [];
  return event.recipients.map((r) => ({ type: r.type, value: r.value }));
}

function remindersFromEvent(event) {
  if (!event || event.reminders.length === 0) return [];
  return event.reminders.map((r) => ({
    id: r.id,
    offset: r.offset,
    customDateTime: r.customDateTime ? r.customDateTime.slice(0, 16) : '',
    enabled: r.enabled,
    channel: r.channel || 'email',
    status: r.status,
  }));
}

export default function EventFormModal({ event, initialValues, employees = [], departments = [], posterTemplates = [], messageTemplates = [], allTags = [], onClose, onSubmit }) {
  const isEdit = Boolean(event);
  const [fields, setFields] = useState(() => ({ ...fieldsFromEvent(event), ...(event ? {} : initialValues) }));
  const [recipients, setRecipients] = useState(() => (event ? recipientsFromEvent(event) : initialValues?.recipients || []));
  const [reminders, setReminders] = useState(() => remindersFromEvent(event));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [dirty, setDirty] = useState(false);
  const nameInputRef = useRef(null);

  const availableMessageTemplates = messageTemplates.filter((t) => t.category === fields.category || t.category === 'General');

  async function handlePreviewMessage() {
    const template = messageTemplates.find((t) => t.id === fields.messageTemplateId);
    if (!template) return;
    setPreviewLoading(true);
    try {
      const rendered = await api.previewEventMessage(template.subject, template.body, {
        name: fields.name,
        category: fields.category,
        eventDate: fields.eventDate,
        eventTime: fields.eventTime || null,
        location: fields.location || null,
        organizer: fields.organizer || null,
      });
      setPreview(rendered);
    } catch {
      setPreview(null);
    } finally {
      setPreviewLoading(false);
    }
  }

  useEffect(() => {
    nameInputRef.current?.focus();
  }, []);

  function requestClose() {
    if (dirty && !window.confirm('Discard unsaved changes to this event?')) return;
    onClose();
  }

  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') requestClose();
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [dirty]); // eslint-disable-line react-hooks/exhaustive-deps

  // Warn before an actual browser navigation/reload/close while there are unsaved changes.
  useEffect(() => {
    function handleBeforeUnload(e) {
      if (!dirty) return;
      e.preventDefault();
      e.returnValue = '';
    }
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [dirty]);

  // Prevent the dashboard behind the modal from scrolling while it's open.
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  function setField(name, value) {
    setDirty(true);
    setFields((prev) => {
      const next = { ...prev, [name]: value };
      // Changing the category can make the currently-picked message
      // template disappear from its own (category-filtered) dropdown --
      // drop the stale selection instead of silently keeping an ID that's
      // no longer shown as selected.
      if (name === 'category' && prev.messageTemplateId) {
        const stillAvailable = messageTemplates.some(
          (t) => t.id === prev.messageTemplateId && (t.category === value || t.category === 'General')
        );
        if (!stillAvailable) next.messageTemplateId = '';
      }
      return next;
    });
    if (name === 'messageTemplateId' || name === 'category') setPreview(null);
  }

  function addRecipient(initial) {
    setDirty(true);
    setRecipients((prev) => [...prev, initial || { type: 'employee', value: '' }]);
  }
  function updateRecipient(index, patch) {
    setDirty(true);
    setRecipients((prev) => prev.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }
  function removeRecipient(index) {
    setDirty(true);
    setRecipients((prev) => prev.filter((_, i) => i !== index));
  }

  function addReminder() {
    setDirty(true);
    setReminders((prev) => [...prev, { offset: 'on_day', customDateTime: '', enabled: true, channel: 'email' }]);
  }
  function updateReminder(index, patch) {
    setDirty(true);
    setReminders((prev) => prev.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }
  function removeReminder(index) {
    setDirty(true);
    setReminders((prev) => prev.filter((_, i) => i !== index));
  }

  function validate() {
    const next = {};
    if (!fields.name.trim()) next.name = 'Event name is required.';
    if (!fields.eventDate) next.eventDate = 'Event date is required.';
    if (fields.endDate && fields.endDate < fields.eventDate) next.endDate = 'End date cannot be before the event date.';
    if (fields.endDate === fields.eventDate && fields.eventTime && fields.endTime && fields.endTime < fields.eventTime) {
      next.endTime = 'End time cannot be before the event time on the same day.';
    }
    if (fields.meetingUrl.trim() && !/^https?:\/\/.+/i.test(fields.meetingUrl.trim())) {
      next.meetingUrl = 'Enter a valid http(s) URL.';
    }
    const seenEmployees = new Set();
    const seenEmails = new Set();
    recipients.forEach((r, i) => {
      if (r.type === 'all') return;
      if (!r.value.trim()) {
        next[`recipient-${i}`] = 'Required.';
        return;
      }
      if (r.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.value.trim())) {
        next[`recipient-${i}`] = 'Enter a valid email address.';
        return;
      }
      if (r.type === 'employee') {
        const key = r.value.trim();
        if (seenEmployees.has(key)) next[`recipient-${i}`] = 'This employee is already an attendee.';
        seenEmployees.add(key);
      }
      if (r.type === 'email') {
        const key = r.value.trim().toLowerCase();
        if (seenEmails.has(key)) next[`recipient-${i}`] = 'This email is already an attendee.';
        seenEmails.add(key);
      }
    });
    reminders.forEach((r, i) => {
      if (r.offset === 'custom' && !r.customDateTime) next[`reminder-${i}`] = 'Pick a date and time.';
      else if (SUB_HOUR_OFFSETS.has(r.offset) && (!fields.eventTime || fields.isAllDay)) {
        next[`reminder-${i}`] = 'Set an event time above for this offset to make sense.';
      }
    });
    if (fields.status === 'active' && recipients.length === 0) {
      next.status = 'Add at least one recipient before activating this event.';
    }
    if (!isEdit && fields.repeats) {
      if (fields.recurrenceEndType === 'after_count' && (!fields.recurrenceEndCount || fields.recurrenceEndCount < 1)) {
        next.recurrenceEndCount = 'Enter how many occurrences this should repeat for.';
      }
      if (fields.recurrenceEndType === 'until_date' && !fields.recurrenceEndDate) {
        next.recurrenceEndDate = 'Pick an end date.';
      }
      if (fields.recurrenceEndType === 'until_date' && fields.recurrenceEndDate && fields.recurrenceEndDate < fields.eventDate) {
        next.recurrenceEndDate = "End date can't be before the event date.";
      }
    }
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function handleSubmit(e, statusOverride) {
    e.preventDefault();
    if (!validate()) return;

    const status = statusOverride || fields.status;
    if (status === 'active' && recipients.length === 0) {
      setErrors((prev) => ({ ...prev, status: 'Add at least one recipient before activating this event.' }));
      return;
    }

    const input = {
      name: fields.name.trim(),
      category: fields.category,
      eventDate: fields.eventDate,
      eventTime: fields.isAllDay ? null : fields.eventTime || null,
      endDate: fields.endDate || null,
      endTime: fields.isAllDay ? null : fields.endTime || null,
      description: fields.description.trim() || null,
      organizer: fields.organizer.trim() || null,
      location: fields.location.trim() || null,
      priority: fields.priority,
      status,
      posterTemplateId: fields.posterTemplateId || null,
      messageTemplateId: fields.messageTemplateId || null,
      meetingUrl: fields.meetingUrl.trim() || null,
      isAllDay: fields.isAllDay,
      tags: fields.tags,
      ownerId: fields.ownerId || null,
      recurrence:
        !isEdit && fields.repeats
          ? {
              frequency: fields.recurrenceFrequency,
              interval: Number(fields.recurrenceInterval) || 1,
              endType: fields.recurrenceEndType,
              endCount: fields.recurrenceEndType === 'after_count' ? Number(fields.recurrenceEndCount) || 1 : null,
              endDate: fields.recurrenceEndType === 'until_date' ? fields.recurrenceEndDate : null,
            }
          : null,
      recipients: recipients.map((r) => ({ type: r.type, value: r.type === 'all' ? '' : r.value.trim() })),
      reminders: reminders.map((r) => ({
        id: r.id,
        offset: r.offset,
        customDateTime: r.offset === 'custom' ? r.customDateTime : undefined,
        enabled: r.enabled,
        channel: r.channel,
      })),
    };

    setSaving(true);
    const ok = await onSubmit(input);
    setSaving(false);
    if (ok) {
      setDirty(false);
      onClose();
    }
  }

  const employeeAttendeeIds = useMemo(() => new Set(recipients.filter((r) => r.type === 'employee').map((r) => r.value)), [recipients]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && requestClose()}
    >
      <form
        onSubmit={(e) => handleSubmit(e)}
        role="dialog"
        aria-modal="true"
        aria-labelledby="event-form-title"
        className="glass-panel box-border flex max-h-[90vh] w-full max-w-[1100px] flex-col overflow-hidden"
      >
        {/* Header -- fixed, never scrolls */}
        <div className="flex shrink-0 items-center justify-between border-b border-border px-6 py-4">
          <h2 id="event-form-title" className="text-lg font-semibold text-ink">
            {isEdit ? 'Edit event' : 'Add event'}
          </h2>
          <button type="button" onClick={requestClose} aria-label="Close" className="text-xl leading-none text-muted transition hover:text-ink">
            &times;
          </button>
        </div>

        {/* Main content -- the only scrollable region */}
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-6 overflow-y-auto overflow-x-hidden px-6 py-5 lg:grid-cols-[1fr_280px]">
          <div className="flex flex-col gap-6">
            <section className="flex flex-col gap-4">
              <SectionHeading>Basic information</SectionHeading>
              <div className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Field label="Event name" error={errors.name}>
                    <input
                      ref={nameInputRef}
                      type="text"
                      value={fields.name}
                      onChange={(e) => setField('name', e.target.value)}
                      placeholder="Diwali Celebration"
                      className={inputClasses(errors.name)}
                    />
                  </Field>
                </div>
                <div className="sm:col-span-2">
                  <Field label="Description">
                    <textarea
                      value={fields.description}
                      onChange={(e) => setField('description', e.target.value)}
                      rows={3}
                      placeholder="Full details about the event…"
                      className={inputClasses()}
                    />
                  </Field>
                </div>
                <Field label="Location">
                  <input type="text" value={fields.location} onChange={(e) => setField('location', e.target.value)} placeholder="Main hall" className={inputClasses()} />
                </Field>
                <Field label="Online meeting URL (optional)" error={errors.meetingUrl}>
                  <input
                    type="text"
                    value={fields.meetingUrl}
                    onChange={(e) => setField('meetingUrl', e.target.value)}
                    placeholder="https://meet.example.com/…"
                    className={inputClasses(errors.meetingUrl)}
                  />
                </Field>
              </div>
            </section>

            <section className="flex flex-col gap-4 border-t border-border pt-5">
              <SectionHeading>Schedule</SectionHeading>
              <div className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">
                <Field label="Event date" error={errors.eventDate}>
                  <input type="date" value={fields.eventDate} onChange={(e) => setField('eventDate', e.target.value)} className={inputClasses(errors.eventDate)} />
                </Field>
                <label className="flex items-center gap-2 self-end pb-2 text-sm font-medium text-ink">
                  <input type="checkbox" checked={fields.isAllDay} onChange={(e) => setField('isAllDay', e.target.checked)} />
                  All-day event
                </label>
                {!fields.isAllDay ? (
                  <Field label="Event time (optional)">
                    <input type="time" value={fields.eventTime} onChange={(e) => setField('eventTime', e.target.value)} className={inputClasses()} />
                  </Field>
                ) : null}

                <Field label="End date (optional)" error={errors.endDate}>
                  <input type="date" value={fields.endDate} onChange={(e) => setField('endDate', e.target.value)} className={inputClasses(errors.endDate)} />
                </Field>
                {!fields.isAllDay ? (
                  <Field label="End time (optional)" error={errors.endTime}>
                    <input type="time" value={fields.endTime} onChange={(e) => setField('endTime', e.target.value)} className={inputClasses(errors.endTime)} />
                  </Field>
                ) : null}

                <div className="sm:col-span-2">
                  {!isEdit ? (
                    <div className="flex flex-col gap-3 rounded-xl border border-border/60 bg-[rgba(255,255,255,0.03)] p-3">
                      <label className="flex items-center gap-2 text-sm font-medium text-ink">
                        <input type="checkbox" checked={fields.repeats} onChange={(e) => setField('repeats', e.target.checked)} />
                        This event repeats
                      </label>
                      {fields.repeats ? (
                        <div className="flex flex-wrap items-start gap-3">
                          <label className="flex flex-col gap-1">
                            <span className="text-xs font-semibold text-muted">Every</span>
                            <div className="flex items-center gap-2">
                              <input
                                type="number"
                                min="1"
                                value={fields.recurrenceInterval}
                                onChange={(e) => setField('recurrenceInterval', e.target.value)}
                                className="w-16 rounded-xl border border-border bg-[rgba(255,255,255,0.06)] px-2 py-2 text-sm text-ink outline-none"
                              />
                              <select
                                value={fields.recurrenceFrequency}
                                onChange={(e) => setField('recurrenceFrequency', e.target.value)}
                                className="rounded-xl border border-border bg-[rgba(255,255,255,0.06)] px-2 py-2 text-sm text-ink outline-none"
                              >
                                <option value="daily">day(s)</option>
                                <option value="weekly">week(s)</option>
                                <option value="monthly">month(s)</option>
                                <option value="yearly">year(s)</option>
                              </select>
                            </div>
                          </label>
                          <label className="flex flex-col gap-1">
                            <span className="text-xs font-semibold text-muted">Ends</span>
                            <select
                              value={fields.recurrenceEndType}
                              onChange={(e) => setField('recurrenceEndType', e.target.value)}
                              className="rounded-xl border border-border bg-[rgba(255,255,255,0.06)] px-2 py-2 text-sm text-ink outline-none"
                            >
                              <option value="after_count">After N occurrences</option>
                              <option value="until_date">On a date</option>
                              <option value="never">Never</option>
                            </select>
                          </label>
                          {fields.recurrenceEndType === 'after_count' ? (
                            <label className="flex flex-col gap-1">
                              <span className="text-xs font-semibold text-muted">Occurrences</span>
                              <input
                                type="number"
                                min="1"
                                value={fields.recurrenceEndCount}
                                onChange={(e) => setField('recurrenceEndCount', e.target.value)}
                                className={`w-20 ${inputClasses(errors.recurrenceEndCount)}`}
                              />
                            </label>
                          ) : null}
                          {fields.recurrenceEndType === 'until_date' ? (
                            <label className="flex flex-col gap-1">
                              <span className="text-xs font-semibold text-muted">End date</span>
                              <input
                                type="date"
                                value={fields.recurrenceEndDate}
                                onChange={(e) => setField('recurrenceEndDate', e.target.value)}
                                className={inputClasses(errors.recurrenceEndDate)}
                              />
                            </label>
                          ) : null}
                          {errors.recurrenceEndCount ? <p className="w-full text-xs text-danger">{errors.recurrenceEndCount}</p> : null}
                          {errors.recurrenceEndDate ? <p className="w-full text-xs text-danger">{errors.recurrenceEndDate}</p> : null}
                          <p className="w-full text-xs text-muted">
                            Generates up to 52 occurrences at once (a year of weekly events, for example). A "never"-ending or long series is
                            capped at that many -- it won't yet keep generating more beyond that on its own.
                          </p>
                        </div>
                      ) : null}
                    </div>
                  ) : event?.seriesId ? (
                    <div className="rounded-xl border border-border/60 bg-[rgba(255,255,255,0.03)] p-3 text-sm text-muted">
                      Part of a recurring series (occurrence #{(event.seriesIndex ?? 0) + 1}). Editing here only changes this occurrence.
                    </div>
                  ) : null}
                </div>
              </div>
            </section>

            <section className="flex flex-col gap-4 border-t border-border pt-5">
              <SectionHeading>Classification</SectionHeading>
              <div className="grid grid-cols-1 gap-x-5 gap-y-4 sm:grid-cols-2">
                <Field label="Category">
                  <select value={fields.category} onChange={(e) => setField('category', e.target.value)} className={inputClasses()}>
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Priority">
                  <select value={fields.priority} onChange={(e) => setField('priority', e.target.value)} className={inputClasses()}>
                    {PRIORITIES.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </Field>
                {isEdit ? (
                  <Field label="Status" error={errors.status}>
                    <select value={fields.status} onChange={(e) => setField('status', e.target.value)} className={inputClasses(errors.status)}>
                      {STATUSES.map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </Field>
                ) : null}
                <Field label="Owner (optional)">
                  <EmployeeSearchSelect
                    employees={employees}
                    value={fields.ownerId}
                    onChange={(id) => setField('ownerId', id)}
                    placeholder="Who's responsible for this event?"
                    inputClassName={inputClasses()}
                  />
                </Field>
                <Field label="Organizer (display text)">
                  <input type="text" value={fields.organizer} onChange={(e) => setField('organizer', e.target.value)} placeholder="HR Team" className={inputClasses()} />
                </Field>
                <Field label="Poster template (optional)">
                  <select value={fields.posterTemplateId} onChange={(e) => setField('posterTemplateId', e.target.value)} className={inputClasses()}>
                    <option value="">None</option>
                    {posterTemplates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                        {t.isDefault ? ' (default)' : ''}
                      </option>
                    ))}
                  </select>
                </Field>
                <div className="sm:col-span-2">
                  <Field label="Tags">
                    <TagInput tags={fields.tags} onChange={(tags) => setField('tags', tags)} suggestions={allTags} />
                  </Field>
                </div>
              </div>
            </section>

            <section className="flex flex-col gap-2 border-t border-border pt-5">
              <SectionHeading>Reminders</SectionHeading>
              <div className="flex flex-col gap-2">
                <div className="sm:col-span-2">
                  <Field label="Message template (optional)">
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={fields.messageTemplateId}
                        onChange={(e) => setField('messageTemplateId', e.target.value)}
                        className={`${inputClasses()} flex-1`}
                      >
                        <option value="">None (use the default reminder format)</option>
                        {availableMessageTemplates.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={handlePreviewMessage}
                        disabled={!fields.messageTemplateId || previewLoading}
                        className="shrink-0 rounded-xl border border-border bg-[rgba(255,255,255,0.06)] px-3 py-2 text-xs font-semibold text-ink transition hover:bg-[rgba(255,255,255,0.1)] disabled:opacity-50"
                      >
                        {previewLoading ? 'Rendering…' : 'Preview message'}
                      </button>
                    </div>
                  </Field>
                  {preview ? (
                    <div className="mt-2 rounded-xl border border-border/60 bg-[rgba(255,255,255,0.03)] p-3 text-sm">
                      <p className="font-semibold text-ink">{preview.subject}</p>
                      <p className="mt-1 whitespace-pre-wrap text-muted">{preview.body}</p>
                    </div>
                  ) : null}
                </div>

                <div className="flex items-center justify-between pt-2">
                  <span className="text-xs font-semibold text-muted">Reminder schedule</span>
                  <button type="button" onClick={addReminder} className="text-xs font-medium text-ink underline underline-offset-2 hover:no-underline">
                    + Add reminder
                  </button>
                </div>
                {reminders.length === 0 ? (
                  <p className="text-xs text-muted">No reminders added yet.</p>
                ) : (
                  <p className="text-xs text-muted">
                    {reminders.filter((r) => r.enabled).length} of {reminders.length} enabled, across{' '}
                    {new Set(reminders.map((r) => r.channel)).size} channel(s).
                  </p>
                )}
                {reminders.map((r, i) => (
                  <div key={i} className="flex flex-wrap items-start gap-2 rounded-xl border border-border/60 bg-[rgba(255,255,255,0.03)] p-2">
                    <select
                      value={r.offset}
                      onChange={(e) => updateReminder(i, { offset: e.target.value })}
                      className="w-48 shrink-0 rounded-xl border border-border bg-[rgba(255,255,255,0.06)] px-2 py-2 text-xs text-ink outline-none"
                    >
                      {REMINDER_OFFSETS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                    {r.status && r.status !== 'scheduled' ? (
                      <span
                        title="Already delivered -- changing this will reschedule it; leaving it alone keeps its history."
                        className={`shrink-0 self-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                          r.status === 'sent' ? 'bg-[rgba(52,211,153,0.15)] text-[#34d399]' : 'bg-[rgba(224,82,82,0.15)] text-danger'
                        }`}
                      >
                        {r.status}
                      </span>
                    ) : null}
                    <div className="min-w-0 flex-1">
                      {r.offset === 'custom' ? (
                        <input
                          type="datetime-local"
                          value={r.customDateTime}
                          onChange={(e) => updateReminder(i, { customDateTime: e.target.value })}
                          className={inputClasses(errors[`reminder-${i}`])}
                        />
                      ) : null}
                      {errors[`reminder-${i}`] ? <p className="mt-1 text-xs text-danger">{errors[`reminder-${i}`]}</p> : null}
                    </div>
                    <select
                      value={r.channel}
                      onChange={(e) => updateReminder(i, { channel: e.target.value })}
                      className="w-28 shrink-0 rounded-xl border border-border bg-[rgba(255,255,255,0.06)] px-2 py-2 text-xs text-ink outline-none"
                    >
                      <option value="email">Email</option>
                      <option value="in_app">In-app</option>
                    </select>
                    <label className="flex shrink-0 items-center gap-1.5 px-2 py-2 text-xs text-muted">
                      <input type="checkbox" checked={r.enabled} onChange={(e) => updateReminder(i, { enabled: e.target.checked })} />
                      Enabled
                    </label>
                    <button type="button" onClick={() => removeReminder(i)} aria-label="Remove reminder" className="shrink-0 rounded-lg px-2 py-2 text-muted transition hover:text-danger">
                      &times;
                    </button>
                  </div>
                ))}
              </div>
            </section>

            <section className="flex flex-col gap-2 border-t border-border pt-5">
              <SectionHeading>Attendees</SectionHeading>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-muted">Recipients</span>
                <button type="button" onClick={() => addRecipient()} className="text-xs font-medium text-ink underline underline-offset-2 hover:no-underline">
                  + Add recipient
                </button>
              </div>
              {recipients.length === 0 ? <p className="text-xs text-muted">No recipients added yet.</p> : null}
              <div className="flex flex-col gap-2">
                {recipients.map((r, i) => (
                  <div key={i} className="flex flex-wrap items-start gap-2 rounded-full border border-border/60 bg-[rgba(255,255,255,0.03)] py-1 pl-1 pr-2">
                    <select
                      value={r.type}
                      onChange={(e) => updateRecipient(i, { type: e.target.value, value: '' })}
                      className="w-36 shrink-0 rounded-full border border-border bg-[rgba(255,255,255,0.06)] px-3 py-1.5 text-xs text-ink outline-none"
                    >
                      <option value="employee">Employee</option>
                      <option value="department">Department</option>
                      <option value="email">Email</option>
                      <option value="all">All employees</option>
                    </select>
                    <div className="min-w-0 flex-1">
                      {r.type === 'employee' ? (
                        <EmployeeSearchSelect
                          employees={employees.filter((emp) => emp.id === r.value || !employeeAttendeeIds.has(emp.id))}
                          value={r.value}
                          onChange={(id) => updateRecipient(i, { value: id })}
                          placeholder="Search employees…"
                          inputClassName={`${inputClasses(errors[`recipient-${i}`])} rounded-full py-1.5`}
                        />
                      ) : r.type === 'department' ? (
                        <select
                          value={r.value}
                          onChange={(e) => updateRecipient(i, { value: e.target.value })}
                          className={`${inputClasses(errors[`recipient-${i}`])} rounded-full py-1.5`}
                        >
                          <option value="">Select a department…</option>
                          {departments.map((dept) => (
                            <option key={dept} value={dept}>
                              {dept}
                            </option>
                          ))}
                        </select>
                      ) : r.type === 'all' ? (
                        <p className="flex h-full items-center px-2 text-xs text-muted">Every employee with an email on file.</p>
                      ) : (
                        <input
                          type="email"
                          value={r.value}
                          onChange={(e) => updateRecipient(i, { value: e.target.value })}
                          placeholder="someone@example.com"
                          className={`${inputClasses(errors[`recipient-${i}`])} rounded-full py-1.5`}
                        />
                      )}
                      {errors[`recipient-${i}`] ? <p className="mt-1 px-2 text-xs text-danger">{errors[`recipient-${i}`]}</p> : null}
                    </div>
                    <button
                      type="button"
                      onClick={() => removeRecipient(i)}
                      aria-label="Remove recipient"
                      className="shrink-0 rounded-full px-2 py-1 text-muted transition hover:text-danger"
                    >
                      &times;
                    </button>
                  </div>
                ))}
              </div>
            </section>

            {isEdit ? (
              <section className="flex flex-col gap-2 border-t border-border pt-5">
                <SectionHeading>Attachments</SectionHeading>
                <AttachmentsPanel eventId={event.id} />
              </section>
            ) : null}

            {isEdit ? (
              <section className="flex flex-col gap-2 border-t border-border pt-5">
                <SectionHeading>Preparation</SectionHeading>
                <PreparationTasksPanel eventId={event.id} employees={employees} />
              </section>
            ) : null}
          </div>

          {/* Summary panel -- sticky on large screens, inline (not hidden) below the form on smaller ones. */}
          <aside className="flex h-fit flex-col gap-3 rounded-xl border border-border/60 bg-[rgba(255,255,255,0.03)] p-4 lg:sticky lg:top-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Summary</p>
            <p className="text-sm font-semibold text-ink">{fields.name || 'Untitled event'}</p>
            <dl className="flex flex-col gap-1.5 text-xs text-muted">
              <SummaryRow label="When">
                {fields.eventDate || 'No date set'}
                {!fields.isAllDay && fields.eventTime ? ` at ${fields.eventTime}` : fields.isAllDay ? ' (all day)' : ''}
              </SummaryRow>
              <SummaryRow label="Category">{fields.category}</SummaryRow>
              <SummaryRow label="Status">{STATUSES.find((s) => s.value === fields.status)?.label}</SummaryRow>
              {fields.location ? <SummaryRow label="Location">{fields.location}</SummaryRow> : null}
              {fields.ownerId ? <SummaryRow label="Owner">{employees.find((e) => e.id === fields.ownerId)?.fullName || '—'}</SummaryRow> : null}
              <SummaryRow label="Attendees">{recipients.length}</SummaryRow>
              <SummaryRow label="Reminders">{reminders.length}</SummaryRow>
            </dl>
            {fields.tags.length > 0 ? (
              <div className="flex flex-wrap gap-1">
                {fields.tags.map((tag) => (
                  <span key={tag} className="rounded-full bg-[rgba(99,102,241,0.18)] px-2 py-0.5 text-[10px] font-medium text-indigo-300">
                    {tag}
                  </span>
                ))}
              </div>
            ) : null}
          </aside>
        </div>

        {/* Footer -- fixed, never scrolls */}
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-3 border-t border-border px-6 py-4">
          {/* The "Status" field (where this error normally renders) is hidden while creating an
              event -- without this, clicking "Create event" with no recipients failed silently. */}
          {!isEdit && errors.status ? <p className="mr-auto text-xs text-danger">{errors.status}</p> : null}
          <button type="button" onClick={requestClose} className="rounded-xl border border-border px-4 py-2 text-sm font-medium text-ink transition hover:bg-[rgba(255,255,255,0.08)]">
            Cancel
          </button>
          {!isEdit ? (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={(e) => handleSubmit(e, 'draft')}
                className="flex items-center gap-2 rounded-xl border border-border px-4 py-2 text-sm font-semibold text-ink transition hover:bg-[rgba(255,255,255,0.08)] disabled:opacity-60"
              >
                {saving ? <Spinner size={14} /> : null}
                Save as draft
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={(e) => handleSubmit(e, 'active')}
                className="rainbow-btn flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
              >
                {saving ? <Spinner size={14} /> : null}
                Create event
              </button>
            </>
          ) : (
            <button
              type="submit"
              disabled={saving}
              className="rainbow-btn flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            >
              {saving ? <Spinner size={14} /> : null}
              {saving ? 'Saving…' : 'Save event'}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

function inputClasses(error) {
  return `w-full rounded-xl border bg-[rgba(255,255,255,0.06)] px-3 py-2 text-sm text-ink outline-none transition focus-visible:ring-2 focus-visible:ring-indigo-400 ${
    error ? 'border-danger' : 'border-border'
  }`;
}

function Field({ label, error, children }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs font-semibold text-muted">{label}</span>
      {children}
      {error ? <span className="text-xs text-danger">{error}</span> : null}
    </label>
  );
}

function SectionHeading({ children }) {
  return <h3 className="text-sm font-semibold text-ink">{children}</h3>;
}

function SummaryRow({ label, children }) {
  return (
    <div className="flex items-start justify-between gap-2">
      <dt className="shrink-0 font-medium text-muted">{label}</dt>
      <dd className="text-right text-ink">{children}</dd>
    </div>
  );
}
