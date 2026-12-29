import { formatMonthYear, getMonthGridDays, isSameDay, toDateKey, weekdayLabel } from '../lib/calendarUtils.js';

const WEEKDAY_HEADERS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

export default function MiniMonthPicker({ month, selectedDate, onSelectDate, onChangeMonth }) {
  const days = getMonthGridDays(month);
  const today = new Date();

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-border/60 bg-[rgba(255,255,255,0.03)] p-3">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => onChangeMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
          aria-label="Previous month"
          className="rounded-lg px-2 py-1 text-muted transition hover:bg-[rgba(255,255,255,0.08)] hover:text-ink"
        >
          &lsaquo;
        </button>
        <p className="text-xs font-semibold text-ink">{formatMonthYear(month)}</p>
        <button
          type="button"
          onClick={() => onChangeMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
          aria-label="Next month"
          className="rounded-lg px-2 py-1 text-muted transition hover:bg-[rgba(255,255,255,0.08)] hover:text-ink"
        >
          &rsaquo;
        </button>
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] font-semibold uppercase text-muted">
        {WEEKDAY_HEADERS.map((w) => (
          <span key={w}>{w}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-0.5">
        {days.map((day) => {
          const inMonth = day.getMonth() === month.getMonth();
          const isToday = isSameDay(day, today);
          const isSelected = selectedDate && isSameDay(day, selectedDate);
          return (
            <button
              key={toDateKey(day)}
              type="button"
              onClick={() => onSelectDate(day)}
              title={weekdayLabel(day)}
              className={`aspect-square rounded-lg text-xs transition ${
                isSelected
                  ? 'rainbow-btn font-semibold text-white'
                  : isToday
                    ? 'border border-indigo-400 text-ink'
                    : inMonth
                      ? 'text-ink hover:bg-[rgba(255,255,255,0.08)]'
                      : 'text-muted/50 hover:bg-[rgba(255,255,255,0.05)]'
              }`}
            >
              {day.getDate()}
            </button>
          );
        })}
      </div>
    </div>
  );
}
