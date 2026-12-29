import { useState } from 'react';
import EmployeeSearchSelect from './EmployeeSearchSelect.jsx';

const CATEGORIES = ['Birthday', 'Anniversary', 'Meeting', 'Company Event', 'Festival', 'Holiday', 'Custom Event'];
const STATUSES = ['draft', 'active', 'completed', 'cancelled'];
const PRIORITIES = ['low', 'normal', 'high', 'urgent'];

export const emptyCalendarFilters = {
  search: '',
  category: '',
  status: '',
  priority: '',
  ownerId: '',
  attendeeId: '',
  reminders: '', // '' | 'with' | 'without'
};

export function isCalendarFilterActive(filters) {
  return Object.entries(filters).some(([key, value]) => key !== 'search' && value) || Boolean(filters.search.trim());
}

const selectClasses = 'rounded-xl border border-border bg-[rgba(255,255,255,0.06)] px-2.5 py-2 text-sm text-ink outline-none';

export default function CalendarFilterBar({ filters, onChange, employees }) {
  const [open, setOpen] = useState(false);
  const activeCount = Object.entries(filters).filter(([key, value]) => key !== 'search' && value).length;

  function set(patch) {
    onChange({ ...filters, ...patch });
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={filters.search}
          onChange={(e) => set({ search: e.target.value })}
          placeholder="Search title, description, organizer, attendee…"
          className="min-w-[200px] flex-1 rounded-xl border border-border bg-[rgba(255,255,255,0.06)] px-3 py-2 text-sm text-ink outline-none sm:max-w-xs"
        />
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-medium transition ${
            open || activeCount > 0 ? 'border-indigo-400 text-ink' : 'border-border text-muted hover:text-ink'
          }`}
        >
          Filters {activeCount > 0 ? <span className="rounded-full bg-[rgba(99,102,241,0.3)] px-1.5 text-xs text-indigo-200">{activeCount}</span> : null}
        </button>
        {isCalendarFilterActive(filters) ? (
          <button type="button" onClick={() => onChange(emptyCalendarFilters)} className="text-xs font-medium text-ink underline underline-offset-2 hover:no-underline">
            Clear filters
          </button>
        ) : null}
      </div>

      {open ? (
        <div className="flex flex-wrap gap-2 rounded-xl border border-border/60 bg-[rgba(255,255,255,0.03)] p-3">
          <select value={filters.category} onChange={(e) => set({ category: e.target.value })} className={selectClasses}>
            <option value="">All categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select value={filters.status} onChange={(e) => set({ status: e.target.value })} className={selectClasses}>
            <option value="">All statuses</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <select value={filters.priority} onChange={(e) => set({ priority: e.target.value })} className={selectClasses}>
            <option value="">All priorities</option>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <select value={filters.reminders} onChange={(e) => set({ reminders: e.target.value })} className={selectClasses}>
            <option value="">Reminders: any</option>
            <option value="with">With reminders</option>
            <option value="without">Without reminders</option>
          </select>
          <div className="w-44">
            <EmployeeSearchSelect
              employees={employees}
              value={filters.ownerId}
              onChange={(id) => set({ ownerId: id })}
              placeholder="Owner…"
              inputClassName={selectClasses + ' w-full'}
            />
          </div>
          <div className="w-44">
            <EmployeeSearchSelect
              employees={employees}
              value={filters.attendeeId}
              onChange={(id) => set({ attendeeId: id })}
              placeholder="Attendee…"
              inputClassName={selectClasses + ' w-full'}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
