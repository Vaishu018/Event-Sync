import { useMemo } from 'react';
import { categoryColor } from '../lib/calendarUtils.js';

const SIZE = 160;
const STROKE = 22;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * Same donut-chart structure as DepartmentChart.jsx, over events/category instead of
 * employees/department. Colored per-category using the same palette the Calendar already
 * uses (categoryColor) instead of a generic sequential palette, so "Meeting" is the same
 * color here as it is on the Calendar, and categories stay visually distinct from each other.
 */
export default function EventCategoryChart({ events }) {
  const slices = useMemo(() => {
    const counts = new Map();
    for (const e of events) {
      counts.set(e.category, (counts.get(e.category) || 0) + 1);
    }
    const total = events.length || 1;
    let offset = 0;
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([label, count]) => {
        const fraction = count / total;
        const dash = fraction * CIRCUMFERENCE;
        const slice = { label, count, color: categoryColor(label).text, dash, offset };
        offset += dash;
        return slice;
      });
  }, [events]);

  return (
    <div className="glass-card glass-card--interactive flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
      <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} className="shrink-0 -rotate-90">
        <circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={STROKE} />
        {slices.map((s) => (
          <circle
            key={s.label}
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            fill="none"
            stroke={s.color}
            strokeWidth={STROKE}
            strokeDasharray={`${s.dash} ${CIRCUMFERENCE - s.dash}`}
            strokeDashoffset={-s.offset}
            strokeLinecap="butt"
          />
        ))}
      </svg>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <h3 className="text-base font-semibold text-ink">Events by category</h3>
        {slices.length === 0 ? (
          <p className="text-sm text-muted">No events yet.</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {slices.map((s) => (
              <li key={s.label} className="flex items-center gap-2 text-sm">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: s.color }} aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate text-muted">{s.label}</span>
                <span className="shrink-0 font-medium text-ink">{s.count}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
