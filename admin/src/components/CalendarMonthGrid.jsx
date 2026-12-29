import { useState } from 'react';
import { categoryColor, getMonthGridDays, isSameDay, toDateKey } from '../lib/calendarUtils.js';

const WEEKDAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MAX_VISIBLE_PER_DAY = 3;
const STATUS_DOT = {
  draft: 'bg-slate-400',
  active: 'bg-sky-400',
  completed: 'bg-emerald-400',
  cancelled: 'bg-rose-400',
};

export default function CalendarMonthGrid({ anchorDate, eventsByDate, onSelectEvent, onDrillIntoDay, onSlotClick, onMoveEvent, selectedDate }) {
  const days = getMonthGridDays(anchorDate);
  const today = new Date();
  const [dragOverKey, setDragOverKey] = useState(null);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border/60">
      <div className="grid grid-cols-7 border-b border-border/60 bg-[rgba(255,255,255,0.03)]">
        {WEEKDAY_HEADERS.map((w) => (
          <div key={w} className="px-2 py-2 text-center text-xs font-semibold uppercase tracking-wide text-muted">
            {w}
          </div>
        ))}
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-7 grid-rows-6 overflow-y-auto">
        {days.map((day) => {
          const key = toDateKey(day);
          const dayEvents = eventsByDate.get(key) || [];
          const inMonth = day.getMonth() === anchorDate.getMonth();
          const isToday = isSameDay(day, today);
          const isSelected = selectedDate ? isSameDay(day, selectedDate) : false;
          return (
            <div
              key={key}
              onClick={(e) => {
                if (e.target === e.currentTarget) onSlotClick(day);
              }}
              onDragOver={(e) => {
                if (!onMoveEvent) return;
                e.preventDefault();
                setDragOverKey(key);
              }}
              onDragLeave={() => setDragOverKey((k) => (k === key ? null : k))}
              onDrop={(e) => {
                if (!onMoveEvent) return;
                e.preventDefault();
                setDragOverKey(null);
                const eventId = e.dataTransfer.getData('text/event-id');
                if (eventId) onMoveEvent(eventId, key);
              }}
              className={`flex min-h-[90px] cursor-pointer flex-col gap-1 border-b border-r border-border/40 p-1.5 transition-colors hover:bg-[rgba(255,255,255,0.05)] ${
                inMonth ? '' : 'bg-[rgba(0,0,0,0.12)]'
              } ${isSelected ? 'ring-1 ring-inset ring-indigo-400/70' : ''} ${dragOverKey === key ? 'bg-[rgba(99,102,241,0.12)]' : ''}`}
            >
              <button
                type="button"
                onClick={() => onDrillIntoDay(day)}
                className={`w-fit rounded-full px-1.5 text-xs transition ${
                  isToday ? 'rainbow-btn font-semibold text-white' : inMonth ? 'text-ink hover:underline' : 'text-muted/50 hover:underline'
                }`}
              >
                {day.getDate()}
              </button>
              <div className="flex flex-col gap-0.5">
                {dayEvents.slice(0, MAX_VISIBLE_PER_DAY).map((event) => {
                  const color = categoryColor(event.category);
                  return (
                    <button
                      key={event.id}
                      type="button"
                      draggable={!event.isVirtualBirthday && Boolean(onMoveEvent)}
                      onDragStart={(e) => e.dataTransfer.setData('text/event-id', event.id)}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectEvent(event);
                      }}
                      title={event.name}
                      style={{ backgroundColor: color.bg, color: color.text }}
                      className={`flex items-center gap-1 truncate rounded px-1.5 py-0.5 text-left text-[11px] font-medium ${
                        event.status === 'cancelled' ? 'line-through opacity-70' : ''
                      }`}
                    >
                      {!event.isVirtualBirthday ? <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${STATUS_DOT[event.status] || 'bg-slate-400'}`} /> : null}
                      <span className="truncate">
                        {event.eventTime ? `${event.eventTime} ` : ''}
                        {event.name}
                      </span>
                    </button>
                  );
                })}
                {dayEvents.length > MAX_VISIBLE_PER_DAY ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDrillIntoDay(day);
                    }}
                    className="px-1.5 text-left text-[10px] text-muted hover:text-ink hover:underline"
                  >
                    +{dayEvents.length - MAX_VISIBLE_PER_DAY} more
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
