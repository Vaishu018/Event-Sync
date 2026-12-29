import { useEffect, useMemo, useState } from 'react';
import Avatar from './Avatar.jsx';
import BirthdayHighlightList from './BirthdayHighlightList.jsx';
import BirthdayMonthChart from './BirthdayMonthChart.jsx';
import DepartmentChart from './DepartmentChart.jsx';
import EventCategoryChart from './EventCategoryChart.jsx';
import Spinner from './Spinner.jsx';
import StatCard from './StatCard.jsx';
import UpcomingEventsList from './UpcomingEventsList.jsx';
import * as api from '../lib/api.js';
import { formatBirthdayDisplay } from '../lib/birthday.js';
import { addDays, toDateKey } from '../lib/calendarUtils.js';
import { GRADIENTS } from '../lib/gradients.js';

const REMINDER_STATUS_LABEL = { sent: 'Sent', failed: 'Failed', scheduled: 'Scheduled', processing: 'Processing' };
const REMINDER_STATUS_COLOR = { sent: 'text-emerald-400', failed: 'text-danger', scheduled: 'text-sky-400', processing: 'text-amber-400' };

/**
 * Supplementary widgets (events/notifications/series/reminders) that the original
 * employee-only dashboard never had. Self-fetched here, same self-contained pattern as
 * Calendar/Notifications/RecurringSeries -- reuses existing endpoints only (GET /api/events
 * unpaginated, GET /api/notifications), no backend changes. Kept separate from the `loading`
 * prop (which only gates employee stats) so a slow extra fetch never blocks the original
 * dashboard content from rendering.
 */
function useDashboardExtras() {
  const [allEvents, setAllEvents] = useState([]);
  const [upcomingEvents, setUpcomingEvents] = useState([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const today = new Date();
      const todayKey = toDateKey(today);
      const weekAheadKey = toDateKey(addDays(today, 7));
      try {
        const [all, upcoming, notifications] = await Promise.all([
          api.listEvents({}),
          api.listEvents({ dateFrom: todayKey, dateTo: weekAheadKey }),
          api.listNotifications({ unreadOnly: true }),
        ]);
        if (cancelled) return;
        setAllEvents(all.events);
        setUpcomingEvents(upcoming.events);
        setUnreadNotifications(notifications.length);
      } catch {
        // Non-critical widgets -- the main employee/birthday dashboard still works without them.
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  return { allEvents, upcomingEvents, unreadNotifications, loading };
}

export default function Dashboard({ stats, birthdayLists, employees, loading }) {
  const extras = useDashboardExtras();

  const todayEventsCount = useMemo(() => {
    const todayKey = toDateKey(new Date());
    return extras.allEvents.filter((e) => e.eventDate === todayKey && e.status !== 'cancelled').length;
  }, [extras.allEvents]);

  const seriesCount = useMemo(() => new Set(extras.allEvents.filter((e) => e.seriesId).map((e) => e.seriesId)).size, [extras.allEvents]);

  const reminderCounts = useMemo(() => {
    const counts = { sent: 0, failed: 0, scheduled: 0, processing: 0 };
    for (const event of extras.allEvents) {
      for (const reminder of event.reminders) {
        if (counts[reminder.status] !== undefined) counts[reminder.status]++;
      }
    }
    return counts;
  }, [extras.allEvents]);
  const totalReminders = reminderCounts.sent + reminderCounts.failed + reminderCounts.scheduled + reminderCounts.processing;

  if (loading) {
    return (
      <div className="glass-card flex items-center justify-center gap-3 p-10 text-muted">
        <Spinner />
        <span>Loading dashboard&hellip;</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total employees" value={stats.totalEmployees} icon="👥" gradient={GRADIENTS.total} />
        <StatCard label="Birthdays today" value={stats.todayCount} icon="🎂" gradient={GRADIENTS.today} />
        <StatCard label="Upcoming (7 days)" value={stats.upcomingCount} icon="📅" gradient={GRADIENTS.upcoming} />
        <StatCard label="Recently added" value={stats.recentlyAdded.length} icon="🆕" gradient={GRADIENTS.recent} />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Events this week" value={extras.upcomingEvents.length} icon="🗓️" gradient={GRADIENTS.events} />
        <StatCard label="Today's events" value={todayEventsCount} icon="📌" gradient={GRADIENTS.todayEvents} />
        <StatCard label="Unread notifications" value={extras.unreadNotifications} icon="🔔" gradient={GRADIENTS.notifications} />
        <StatCard label="Active recurring series" value={seriesCount} icon="🔁" gradient={GRADIENTS.series} />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <BirthdayHighlightList
          title="Celebrating today"
          employees={birthdayLists.today}
          emptyMessage="No birthdays today."
          gradient={GRADIENTS.today}
        />
        <BirthdayHighlightList
          title="Coming up this week"
          employees={birthdayLists.upcoming}
          emptyMessage="Nothing in the next 7 days."
          gradient={GRADIENTS.upcoming}
        />

        <div className="glass-card glass-card--interactive p-5">
          <h3 className="mb-3 flex items-center gap-2 text-base font-semibold text-ink">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: GRADIENTS.recent.css }} aria-hidden="true" />
            Recently added
          </h3>
          {stats.recentlyAdded.length === 0 ? (
            <p className="text-sm text-muted">No employees added yet.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {stats.recentlyAdded.map((employee) => (
                <li key={employee.id} className="flex items-center gap-3">
                  <Avatar name={employee.fullName} photoUrl={employee.photoUrl} size={36} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">{employee.fullName}</p>
                    <p className="truncate text-xs text-muted">{employee.department || 'No department'}</p>
                  </div>
                  <span className="shrink-0 text-xs text-muted">{formatBirthdayDisplay(employee.birthdate)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <UpcomingEventsList events={extras.upcomingEvents} />

        <div className="glass-card p-5">
          <h3 className="mb-3 flex items-center gap-2 text-base font-semibold text-ink">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: GRADIENTS.series.css }} aria-hidden="true" />
            Reminder delivery health
          </h3>
          {totalReminders === 0 ? (
            <p className="text-sm text-muted">No reminders scheduled yet.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {Object.entries(reminderCounts).map(([status, count]) => (
                <li key={status} className="flex items-center justify-between text-sm">
                  <span className="text-muted">{REMINDER_STATUS_LABEL[status]}</span>
                  <span className={`font-semibold tabular-nums ${REMINDER_STATUS_COLOR[status]}`}>{count}</span>
                </li>
              ))}
              <li className="flex items-center justify-between border-t border-border/60 pt-2 text-sm">
                <span className="text-muted">Total</span>
                <span className="font-semibold tabular-nums text-ink">{totalReminders}</span>
              </li>
            </ul>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <DepartmentChart employees={employees} />
        <BirthdayMonthChart employees={employees} />
      </div>

      <EventCategoryChart events={extras.allEvents} />
    </div>
  );
}
