import { useRef, useState } from 'react';
import {
  categoryColor,
  formatHourLabel,
  GRID_END_HOUR,
  GRID_HOUR_HEIGHT,
  GRID_START_HOUR,
  isSameDay,
  minutesFromGridY,
  minutesToTimeString,
  roundToQuarterHour,
  timeToMinutes,
  toDateKey,
  weekdayLabel,
} from '../lib/calendarUtils.js';

const MIN_BLOCK_HEIGHT = 28; // px -- keeps a zero/short-duration reminder-style event visible and clickable
const MIN_DURATION_MINUTES = 15;
const STATUS_DOT = {
  draft: 'bg-slate-300',
  active: 'bg-sky-300',
  completed: 'bg-emerald-300',
  cancelled: 'bg-rose-300',
};

function layoutDay(dayEvents) {
  const timed = dayEvents
    .filter((e) => e.eventTime && !e.isAllDay)
    .slice()
    .sort((a, b) => a.eventTime.localeCompare(b.eventTime));
  const windowStart = GRID_START_HOUR * 60;
  const windowEnd = GRID_END_HOUR * 60;

  return timed.map((event, index) => {
    const startMinutes = Math.min(Math.max(timeToMinutes(event.eventTime), windowStart), windowEnd);
    const endMinutes =
      event.endTime && event.endDate === event.eventDate ? Math.min(Math.max(timeToMinutes(event.endTime), windowStart), windowEnd) : null;
    const top = ((startMinutes - windowStart) / 60) * GRID_HOUR_HEIGHT;
    const height = endMinutes && endMinutes > startMinutes ? ((endMinutes - startMinutes) / 60) * GRID_HOUR_HEIGHT : MIN_BLOCK_HEIGHT;
    return { event, top, height: Math.max(height, MIN_BLOCK_HEIGHT), column: index, columnCount: timed.length };
  });
}

/**
 * Day/Week time-grid. Dragging an event's body moves it (day + start time);
 * dragging the handle at its bottom edge resizes it (end time only). Both
 * use the Pointer Events API (not HTML5 drag-and-drop) so the same code
 * handles mouse and touch, and so the live preview can track the pointer
 * continuously instead of only firing at drop. The actual save (and any
 * conflict check) happens in the parent via onEventChange -- this component
 * only computes the new day/time and shows a live preview while dragging.
 */
export default function CalendarTimeGrid({ days, eventsByDate, onSelectEvent, onSlotClick, onEventChange }) {
  const hours = Array.from({ length: GRID_END_HOUR - GRID_START_HOUR }, (_, i) => GRID_START_HOUR + i);
  const today = new Date();
  const gridRef = useRef(null);
  const [drag, setDrag] = useState(null); // { eventId, mode: 'move'|'resize', originTop, originHeight, originDayKey, pointerId, previewTop, previewHeight, previewDayKey }

  const allDayByDay = days.map((day) => (eventsByDate.get(toDateKey(day)) || []).filter((e) => e.isAllDay || !e.eventTime));
  const hasAnyAllDay = allDayByDay.some((list) => list.length > 0);

  function dayKeyAtPoint(clientX, clientY) {
    const el = document.elementFromPoint(clientX, clientY)?.closest('[data-day-col]');
    return el?.getAttribute('data-day-col') || null;
  }

  function startDrag(e, event, block, mode) {
    if (event.isVirtualBirthday || !onEventChange) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({
      eventId: event.id,
      mode,
      pointerId: e.pointerId,
      startClientY: e.clientY,
      originTop: block.top,
      originHeight: block.height,
      originDayKey: toDateKey(days.find((d) => (eventsByDate.get(toDateKey(d)) || []).some((ev) => ev.id === event.id)) || days[0]),
      previewTop: block.top,
      previewHeight: block.height,
      previewDayKey: null,
    });
  }

  function handlePointerMove(e) {
    if (!drag) return;
    const deltaY = e.clientY - drag.startClientY;
    if (drag.mode === 'move') {
      const rawTop = drag.originTop + deltaY;
      const maxTop = (GRID_END_HOUR - GRID_START_HOUR) * GRID_HOUR_HEIGHT - drag.originHeight;
      const clampedTop = Math.min(Math.max(rawTop, 0), Math.max(maxTop, 0));
      const hoverDayKey = days.length > 1 ? dayKeyAtPoint(e.clientX, e.clientY) : drag.originDayKey;
      setDrag((d) => ({ ...d, previewTop: clampedTop, previewDayKey: hoverDayKey }));
    } else {
      const maxHeight = (GRID_END_HOUR - GRID_START_HOUR) * GRID_HOUR_HEIGHT - drag.originTop;
      const rawHeight = drag.originHeight + deltaY;
      const clampedHeight = Math.min(Math.max(rawHeight, MIN_BLOCK_HEIGHT), Math.max(maxHeight, MIN_BLOCK_HEIGHT));
      setDrag((d) => ({ ...d, previewHeight: clampedHeight }));
    }
  }

  function handlePointerUp() {
    if (!drag) return;
    const { eventId, mode, originTop, originHeight, originDayKey, previewTop, previewHeight, previewDayKey } = drag;
    setDrag(null);

    if (mode === 'move') {
      const moved = Math.abs(previewTop - originTop) > 2 || (previewDayKey && previewDayKey !== originDayKey);
      if (!moved) return;
      const startMinutes = roundToQuarterHour(minutesFromGridY(previewTop));
      onEventChange({
        eventId,
        mode: 'move',
        newDate: previewDayKey || originDayKey,
        newStartTime: minutesToTimeString(startMinutes),
      });
    } else {
      if (Math.abs(previewHeight - originHeight) < 4) return;
      const startMinutes = roundToQuarterHour(minutesFromGridY(originTop));
      const endMinutes = roundToQuarterHour(minutesFromGridY(originTop + previewHeight));
      onEventChange({
        eventId,
        mode: 'resize',
        newDate: originDayKey,
        newStartTime: minutesToTimeString(startMinutes),
        newEndTime: minutesToTimeString(Math.max(endMinutes, startMinutes + MIN_DURATION_MINUTES)),
      });
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border/60">
      <div className="grid border-b border-border/60 bg-[rgba(255,255,255,0.03)]" style={{ gridTemplateColumns: `64px repeat(${days.length}, 1fr)` }}>
        <div />
        {days.map((day) => (
          <div key={toDateKey(day)} className="flex flex-col items-center px-2 py-2">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-muted">{weekdayLabel(day)}</span>
            <span
              className={`mt-0.5 flex h-6 w-6 items-center justify-center rounded-full text-sm ${
                isSameDay(day, today) ? 'rainbow-btn font-semibold text-white' : 'text-ink'
              }`}
            >
              {day.getDate()}
            </span>
          </div>
        ))}
      </div>

      {hasAnyAllDay ? (
        <div className="grid border-b border-border/60" style={{ gridTemplateColumns: `64px repeat(${days.length}, 1fr)` }}>
          <div className="px-2 py-1 text-[10px] font-semibold uppercase text-muted">All day</div>
          {allDayByDay.map((list, i) => (
            <div key={toDateKey(days[i])} className="flex flex-col gap-0.5 border-l border-border/40 p-1">
              {list.map((event) => {
                const color = categoryColor(event.category);
                return (
                  <button
                    key={event.id}
                    type="button"
                    onClick={() => onSelectEvent(event)}
                    style={{ backgroundColor: color.bg, color: color.text }}
                    className="truncate rounded px-1.5 py-0.5 text-left text-[11px] font-medium"
                  >
                    {event.name}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      ) : null}

      <div
        ref={gridRef}
        className="grid min-h-0 flex-1 overflow-y-auto"
        style={{ gridTemplateColumns: `64px repeat(${days.length}, 1fr)` }}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => setDrag(null)}
      >
        <div className="relative" style={{ height: hours.length * GRID_HOUR_HEIGHT }}>
          {hours.map((hour) => (
            <div key={hour} className="absolute right-2 -translate-y-1/2 text-[10px] text-muted" style={{ top: (hour - GRID_START_HOUR) * GRID_HOUR_HEIGHT }}>
              {formatHourLabel(hour)}
            </div>
          ))}
        </div>
        {days.map((day) => {
          const dayKey = toDateKey(day);
          const blocks = layoutDay(eventsByDate.get(dayKey) || []);
          const isToday = isSameDay(day, today);
          return (
            <div
              key={dayKey}
              data-day-col={dayKey}
              onClick={(e) => {
                if (e.target !== e.currentTarget || !onSlotClick) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const minutes = roundToQuarterHour(minutesFromGridY(e.clientY - rect.top));
                onSlotClick(day, minutesToTimeString(minutes));
              }}
              className={`relative cursor-pointer border-l border-border/40 ${
                drag?.previewDayKey === dayKey ? 'bg-[rgba(99,102,241,0.08)]' : isToday ? 'bg-[rgba(250,204,21,0.06)]' : ''
              }`}
              style={{ height: hours.length * GRID_HOUR_HEIGHT }}
            >
              {hours.map((hour) => (
                <div key={hour} className="pointer-events-none absolute left-0 right-0 border-t border-border/20" style={{ top: (hour - GRID_START_HOUR) * GRID_HOUR_HEIGHT }} />
              ))}
              {blocks.map((block) => {
                const { event, top, height, column, columnCount } = block;
                const isDragging = drag?.eventId === event.id;
                const renderTop = isDragging && drag.mode === 'move' ? drag.previewTop : top;
                const renderHeight = isDragging && drag.mode === 'resize' ? drag.previewHeight : height;
                const color = categoryColor(event.category);
                const widthPct = 100 / columnCount;
                // While actively dragging to another day, the block is only drawn in its original
                // column (so it doesn't appear duplicated); the hovered day is highlighted instead.
                if (isDragging && drag.mode === 'move' && drag.previewDayKey && drag.previewDayKey !== dayKey) return null;
                return (
                  <div
                    key={event.id}
                    onPointerDown={(e) => startDrag(e, event, block, 'move')}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!isDragging) onSelectEvent(event);
                    }}
                    title={`${event.name}${event.eventTime ? ` · ${event.eventTime}` : ''}`}
                    style={{
                      top: renderTop,
                      height: renderHeight,
                      left: `${column * widthPct}%`,
                      width: `calc(${widthPct}% - 2px)`,
                      backgroundColor: color.bg,
                      color: color.text,
                      borderColor: color.border,
                      touchAction: 'none',
                      opacity: isDragging ? 0.85 : 1,
                    }}
                    className={`absolute cursor-grab overflow-hidden rounded-md border px-1.5 py-0.5 text-left text-[11px] font-medium leading-tight active:cursor-grabbing ${
                      event.status === 'cancelled' ? 'line-through opacity-70' : ''
                    }`}
                  >
                    <span className="flex items-center gap-1 truncate">
                      {!event.isVirtualBirthday ? <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${STATUS_DOT[event.status] || 'bg-slate-300'}`} /> : null}
                      <span className="truncate">{event.name}</span>
                    </span>
                    {event.eventTime ? <span className="block truncate text-[10px] opacity-80">{event.eventTime}</span> : null}
                    {!event.isVirtualBirthday && onEventChange ? (
                      <div
                        onPointerDown={(e) => startDrag(e, event, block, 'resize')}
                        style={{ touchAction: 'none' }}
                        className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize"
                      />
                    ) : null}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
