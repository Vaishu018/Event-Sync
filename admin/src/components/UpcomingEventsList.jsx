import { GRADIENTS } from '../lib/gradients.js';

/** Same structure as BirthdayHighlightList.jsx, over upcoming Events instead of birthdays. */
export default function UpcomingEventsList({ events }) {
  const sorted = events
    .filter((e) => e.status !== 'cancelled')
    .slice()
    .sort((a, b) => a.eventDate.localeCompare(b.eventDate) || (a.eventTime || '').localeCompare(b.eventTime || ''));

  return (
    <div className="glass-card glass-card--interactive p-5">
      <h3 className="mb-3 flex items-center gap-2 text-base font-semibold text-ink">
        <span className="h-2.5 w-2.5 rounded-full" style={{ background: GRADIENTS.events.css }} aria-hidden="true" />
        Upcoming events (7 days)
      </h3>
      {sorted.length === 0 ? (
        <p className="text-sm text-muted">Nothing scheduled in the next 7 days.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {sorted.slice(0, 6).map((event) => (
            <li key={event.id} className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink">{event.name}</p>
                <p className="truncate text-xs text-muted">{event.category}</p>
              </div>
              <span
                className="icon-glow shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold text-white"
                style={{ background: GRADIENTS.events.css, '--glow-color': GRADIENTS.events.glow }}
              >
                {event.eventDate}
                {event.eventTime ? ` · ${event.eventTime}` : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
